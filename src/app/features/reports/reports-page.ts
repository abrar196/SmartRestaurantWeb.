import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, of } from 'rxjs';
import {
  CashierReport, ExpenseCategory, FoodCostReport, OrderType, PaymentMethod, PaymentMethodReport, ProfitLoss, SalesReport, StockValuation, VatReport,
} from '../../core/api/api.models';
import { ReportsApiService } from '../../core/api/reports-api.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { BarChart, BarDatum } from '../../shared/components/bar-chart';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { RangePreset, downloadCsv, eachDay, percentChange, presetRange, previousRange, rangeDays, toCsv } from './report-utils';
import { AppButton, ToastService } from '../../shared/ui';
import { MatTooltip } from '@angular/material/tooltip';

type Tab = 'sales' | 'pl' | 'vat' | 'payments' | 'stock';

const METHOD_LABEL: Partial<Record<PaymentMethod, string>> = { Bkash: 'bKash', OnlineGateway: 'Online gateway', RoomCharge: 'Room charge', DeliveryApp: 'Delivery app' };
const ORDER_TYPE_LABEL: Record<OrderType, string> = { DineIn: 'Dine-in', Takeaway: 'Takeaway', Delivery: 'Delivery', RoomService: 'Room service' };

interface SalesData {
  sales: SalesReport;
  previous: SalesReport | null;
  vat: VatReport | null;
}

/** Reports: sales, profit & loss, VAT, payments & cashiers, stock value. Every table exports to CSV. */
@Component({
  selector: 'app-reports-page',
  imports: [FormsModule, AppButton, MatTooltip, BarChart, DhakaPipe, TakaPipe],
  templateUrl: './reports-page.html',
  styleUrls: ['./reports-page.scss', './reports-tabs.scss'],
})
export class ReportsPage {
  private readonly api = inject(ReportsApiService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly presets: { id: Exclude<RangePreset, 'custom'>; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: '7d', label: '7 days' },
    { id: '30d', label: '30 days' },
    { id: 'month', label: 'This month' },
    { id: 'lastMonth', label: 'Last month' },
  ];

  readonly tab = signal<Tab>('sales');
  readonly preset = signal<RangePreset>('7d');
  readonly from = signal(presetRange('7d', this.clock.businessDate()).from);
  readonly to = signal(this.clock.businessDate());
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly showTable = signal(false);

  readonly salesData = signal<SalesData | null>(null);
  readonly pl = signal<{ pl: ProfitLoss; food: FoodCostReport | null } | null>(null);
  readonly vat = signal<VatReport | null>(null);
  readonly payments = signal<{ methods: PaymentMethodReport; cashiers: CashierReport | null } | null>(null);
  readonly stock = signal<StockValuation | null>(null);
  /** Which tab+range each result belongs to, so a tab is only fetched again when needed. */
  private readonly loadedFor = new Map<Tab, string>();

  readonly days = computed(() => rangeDays(this.from(), this.to()));
  readonly rangeLabel = computed(() => {
    const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return this.from() === this.to() ? f(this.from()) : `${f(this.from())} – ${f(this.to())}`;
  });

  constructor() {
    this.applyLink(inject(ActivatedRoute).snapshot.queryParamMap);
    effect(() => {
      const key = `${this.from()}|${this.to()}`;
      const tab = this.tab();
      untracked(() => {
        if (this.loadedFor.get(tab) !== (tab === 'stock' ? 'snapshot' : key)) this.load(tab);
      });
    });
  }

  /** Opens on a tab and range from a link, e.g. a dashboard card: ?tab=pl&from=2026-12-01&to=2026-12-07. */
  private applyLink(q: ParamMap): void {
    const tab = q.get('tab');
    if (tab === 'sales' || tab === 'pl' || tab === 'vat' || tab === 'payments' || tab === 'stock') this.tab.set(tab);
    const from = q.get('from') ?? '';
    const to = q.get('to') ?? '';
    const date = /^\d{4}-\d{2}-\d{2}$/;
    if (!date.test(from) || !date.test(to) || from > to || to > this.clock.businessDate()) return;
    const match = this.presets.find((p) => {
      const r = presetRange(p.id, this.clock.businessDate());
      return r.from === from && r.to === to;
    });
    this.preset.set(match?.id ?? 'custom');
    this.from.set(from);
    this.to.set(to);
  }

  // ----- Range -----
  setPreset(p: Exclude<RangePreset, 'custom'>): void {
    const r = presetRange(p, this.clock.businessDate());
    this.preset.set(p);
    this.from.set(r.from);
    this.to.set(r.to);
  }

  setCustom(which: 'from' | 'to', v: string): void {
    if (!v) return;
    this.preset.set('custom');
    (which === 'from' ? this.from : this.to).set(v);
    if (this.from() > this.to()) (which === 'from' ? this.to : this.from).set(v);
  }

  reload(): void {
    this.loadedFor.delete(this.tab());
    this.load(this.tab());
  }

  private load(tab: Tab): void {
    const from = this.from();
    const to = this.to();
    if (tab !== 'stock' && rangeDays(from, to) > 367) {
      this.error.set('Choose a range of at most 366 days.');
      return;
    }
    const key = tab === 'stock' ? 'snapshot' : `${from}|${to}`;
    this.error.set(null);
    this.loading.set(true);
    const opt = <T>(o: Observable<T>) => o.pipe(catchError(() => of(null)));
    let call: Observable<unknown>;
    switch (tab) {
      case 'sales': {
        const prev = previousRange(from, to);
        call = forkJoin({ sales: this.api.sales(from, to), previous: opt(this.api.sales(prev.from, prev.to)), vat: opt(this.api.vat(from, to)) });
        break;
      }
      case 'pl':
        call = forkJoin({ pl: this.api.profitLoss(from, to), food: opt(this.api.foodCost(from, to)) });
        break;
      case 'vat':
        call = this.api.vat(from, to);
        break;
      case 'payments':
        call = forkJoin({ methods: this.api.paymentMethods(from, to), cashiers: opt(this.api.cashiers(from, to)) });
        break;
      default:
        call = this.api.stockValuation();
    }
    call.pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (r) => {
        // Ignore a late answer for a range the user has already left.
        if (tab !== 'stock' && (from !== this.from() || to !== this.to())) return;
        this.loadedFor.set(tab, key);
        if (tab === 'sales') this.salesData.set(r as SalesData);
        if (tab === 'pl') this.pl.set(r as { pl: ProfitLoss; food: FoodCostReport | null });
        if (tab === 'vat') this.vat.set(r as VatReport);
        if (tab === 'payments') this.payments.set(r as { methods: PaymentMethodReport; cashiers: CashierReport | null });
        if (tab === 'stock') this.stock.set(r as StockValuation);
      },
      error: (err) => {
        const e = toApiError(err);
        this.error.set(e.message);
        this.toast.add({ severity: 'error', summary: 'Report failed', detail: e.message, life: 6000 });
      },
    });
  }

  // ----- Sales -----
  readonly salesKpis = computed(() => {
    const d = this.salesData();
    if (!d) return [];
    const p = d.previous;
    const k = (label: string, value: number, prev: number | undefined, format: 'taka' | 'int', hint?: string) => ({
      label, value, format, hint, delta: p && prev !== undefined ? percentChange(value, prev) : null,
    });
    return [
      k('Sales (incl. VAT)', d.sales.grandTotal, p?.grandTotal, 'taka'),
      k('Bills', d.sales.billCount, p?.billCount, 'int'),
      k('Guests', d.sales.guestCount, p?.guestCount, 'int'),
      k('Average bill', d.sales.averageBill, p?.averageBill, 'taka'),
    ];
  });

  readonly dailyBars = computed<BarDatum[]>(() => {
    const v = this.salesData()?.vat;
    if (!v) return [];
    const byDate = new Map(v.byDay.map((d) => [d.businessDate, d]));
    return eachDay(this.from(), this.to()).map((date) => {
      const row = byDate.get(date);
      return {
        key: date,
        label: new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
        value: row?.grandTotal ?? 0,
        detail: `${row?.billCount ?? 0} bill${row?.billCount === 1 ? '' : 's'}`,
      };
    });
  });

  readonly bestDay = computed(() => this.dailyBars().reduce<BarDatum | null>((b, d) => (!b || d.value > b.value ? d : b), null));

  readonly paymentMix = computed(() => {
    const rows = this.salesData()?.sales.byPaymentMethod ?? [];
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const max = Math.max(1, ...rows.map((r) => r.amount));
    return [...rows]
      .sort((a, b) => b.amount - a.amount)
      .map((r) => ({ label: this.methodLabel(r.method), count: r.paymentCount, amount: r.amount, pct: (r.amount / max) * 100, share: total ? (r.amount / total) * 100 : 0 }));
  });

  readonly orderTypes = computed(() => {
    const rows = this.salesData()?.sales.byOrderType ?? [];
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const max = Math.max(1, ...rows.map((r) => r.amount));
    return [...rows]
      .sort((a, b) => b.amount - a.amount)
      .map((r) => ({ label: ORDER_TYPE_LABEL[r.orderType] ?? r.orderType, count: r.orderCount, amount: r.amount, pct: (r.amount / max) * 100, share: total ? (r.amount / total) * 100 : 0 }));
  });

  margin(revenue: number, profit: number): number | null {
    return revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : null;
  }

  // ----- P&L -----
  readonly expenseBars = computed(() => {
    const rows = this.pl()?.pl.expensesByCategory ?? [];
    const max = Math.max(1, ...rows.map((r) => r.amount));
    return [...rows].sort((a, b) => b.amount - a.amount).map((r) => ({ ...r, pct: (r.amount / max) * 100 }));
  });

  // ----- Payments -----
  readonly methodRows = computed(() => {
    const rows = this.payments()?.methods.rows ?? [];
    const max = Math.max(1, ...rows.map((r) => r.net));
    return [...rows].sort((a, b) => b.net - a.net).map((r) => ({ ...r, label: this.methodLabel(r.method), pct: Math.max(0, (r.net / max) * 100) }));
  });

  // ----- Stock -----
  readonly stockCategories = computed(() => {
    const rows = this.stock()?.byCategory ?? [];
    const max = Math.max(1, ...rows.map((r) => r.value));
    return [...rows].sort((a, b) => b.value - a.value).map((r) => ({ ...r, pct: (r.value / max) * 100 }));
  });
  readonly stockItems = computed(() => [...(this.stock()?.items ?? [])].sort((a, b) => b.value - a.value));
  readonly belowReorder = computed(() => this.stockItems().filter((i) => i.belowReorderLevel).length);

  // ----- Helpers -----
  methodLabel(m: PaymentMethod): string {
    return METHOD_LABEL[m] ?? m;
  }

  categoryLabel(c: ExpenseCategory): string {
    return c;
  }

  abs(n: number): number {
    return Math.abs(n);
  }

  // ----- CSV -----
  private file(name: string): string {
    return `${name}_${this.from()}_${this.to()}.csv`;
  }

  exportDaily(): void {
    downloadCsv(this.file('daily-sales'), toCsv(['Business date', 'Sales incl. VAT (BDT)', 'Bills'], this.dailyBars().map((d) => [d.key, d.value, d.detail?.split(' ')[0] ?? 0])));
  }

  exportTopItems(): void {
    const items = this.salesData()?.sales.topItems ?? [];
    downloadCsv(
      this.file('top-items'),
      toCsv(['Item', 'Bangla name', 'Qty sold', 'Revenue (BDT)', 'Profit (BDT)', 'Margin %'], items.map((i) => [i.itemName, i.itemNameBn, i.quantitySold, i.revenue, i.profit, this.margin(i.revenue, i.profit)])),
    );
  }

  exportPl(): void {
    const d = this.pl()?.pl;
    if (!d) return;
    const rows: (string | number)[][] = [
      ['Net sales', d.netSales], ['Refunds', -d.refunds], ['Net revenue', d.netRevenue], ['Ingredient cost', -d.ingredientCost], ['Waste', -d.wasteCost],
      ['Cost of goods', -d.costOfGoods], ['Gross profit', d.grossProfit], ['Gross margin %', d.grossMarginPercent],
      ...d.expensesByCategory.map((e) => [`Expense: ${e.category}`, -e.amount]),
      ['Operating expenses', -d.operatingExpenses], ['Net profit', d.netProfit], ['Net margin %', d.netMarginPercent],
      ['VAT collected (not income)', d.vatCollected], ['Service charge collected (not income)', d.serviceChargeCollected],
    ];
    downloadCsv(this.file('profit-loss'), toCsv(['Line', 'Amount (BDT)'], rows));
  }

  exportVat(): void {
    const v = this.vat();
    if (!v) return;
    downloadCsv(
      this.file('vat-by-day'),
      toCsv(['Business date', 'Bills', 'Taxable (BDT)', 'Service charge (BDT)', 'VAT (BDT)', 'Grand total (BDT)'], v.byDay.map((d) => [d.businessDate, d.billCount, d.taxableAmount, d.serviceChargeTotal, d.vatTotal, d.grandTotal])),
    );
  }

  exportPayments(): void {
    downloadCsv(
      this.file('payment-methods'),
      toCsv(['Method', 'Payments', 'Collected (BDT)', 'Refunds', 'Refunded (BDT)', 'Net (BDT)'], this.methodRows().map((r) => [r.label, r.paymentCount, r.collected, r.refundCount, r.refunded, r.net])),
    );
  }

  exportCashiers(): void {
    const rows = this.payments()?.cashiers?.rows ?? [];
    downloadCsv(
      this.file('cashiers'),
      toCsv(['Cashier', 'Payments', 'Collected (BDT)', 'Cash (BDT)', 'Non-cash (BDT)', 'Refunds approved', 'Refunded (BDT)'],
        rows.map((r) => [r.cashierName, r.paymentCount, r.collected, r.cashCollected, r.nonCashCollected, r.refundsApprovedCount, r.refundsApprovedAmount])),
    );
  }

  exportStock(): void {
    downloadCsv(
      `stock-value_${this.clock.businessDate()}.csv`,
      toCsv(['Code', 'Ingredient', 'Category', 'Unit', 'On hand', 'Reserved', 'Unit cost (BDT)', 'Value (BDT)', 'Below reorder'],
        this.stockItems().map((i) => [i.ingredientCode, i.name, i.category, i.unit, i.quantityOnHand, i.quantityReserved, i.unitCost, i.value, i.belowReorderLevel ? 'yes' : ''])),
    );
  }

  print(): void {
    window.print();
  }
}
