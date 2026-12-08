import { RetryKey } from '../../core/http/retry-key';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, forkJoin, switchMap, tap } from 'rxjs';
import { Ingredient, IngredientUnit, PaymentMethod, PurchaseOrder, PurchaseOrderStatus, Supplier, SupplierLedger } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { PurchasingApiService } from '../../core/api/purchasing-api.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { BD_MOBILE, addDays, dhakaBusinessDate, parseUtc } from '../../core/time/business-time';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { formatQty, unitDecimals, unitShort } from '../inventory/units';
import { SUPPLIER_PAY_METHODS, lineTotal, needsTrxId, paymentDueDate, purchaseUnits, receivedPercent } from './purchasing-rules';
import { AppButton, AppDialog, AppInput, AppNumber, AppSelect, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';

type OrderFilter = 'open' | 'unpaid' | 'received' | 'cancelled' | 'all';

const STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  Draft: 'Draft', Ordered: 'Ordered', PartiallyReceived: 'Part received', Received: 'Received', Cancelled: 'Cancelled',
};
const METHOD_LABEL: Partial<Record<PaymentMethod, string>> = { Bkash: 'bKash', OnlineGateway: 'Bank / online' };

interface DraftLine {
  key: string;
  ingredientId: number | null;
  quantity: number | null;
  unit: IngredientUnit | null;
  unitCost: number | null;
}

/** Purchasing: purchase orders (draft → ordered → received → paid), kacha bazar cash buys, suppliers and their ledger. */
@Component({
  selector: 'app-purchasing-page',
  imports: [FormsModule, AppButton, AppDialog, AppNumber, AppInput, AppSelect, MatSlideToggle, MatTooltip, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './purchasing-page.html',
  styleUrls: ['./purchasing-page.scss', './purchasing-drawers.scss', './purchasing-dialogs.scss'],
})
export class PurchasingPage {
  /** Retrying the same delivery cannot add the stock twice. */
  private readonly receiveKey = new RetryKey();
  private readonly api = inject(PurchasingApiService);
  private readonly inventory = inject(InventoryApiService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly statusLabel = STATUS_LABEL;
  readonly qty = formatQty;
  readonly unit = unitShort;
  readonly pct = receivedPercent;
  readonly needsTrx = needsTrxId;
  readonly payMethods = SUPPLIER_PAY_METHODS.map((m) => ({ label: METHOD_LABEL[m] ?? m, value: m }));

  readonly tab = signal<'orders' | 'suppliers'>('orders');
  readonly orders = signal<PurchaseOrder[]>([]);
  readonly suppliers = signal<Supplier[]>([]);
  readonly ingredients = signal<Ingredient[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);

  readonly filter = signal<OrderFilter>('open');
  readonly supplierFilter = signal<number | null>(null);
  readonly supplierSearch = signal('');

  readonly poller = createPoller(() => this.load(), 60_000);

  private readonly supplierById = computed(() => new Map(this.suppliers().map((s) => [s.supplierId, s])));
  readonly activeSuppliers = computed(() => this.suppliers().filter((s) => s.isActive).sort((a, b) => a.name.localeCompare(b.name)));
  readonly activeIngredients = computed(() => this.ingredients().filter((i) => i.isActive).sort((a, b) => a.name.localeCompare(b.name)));
  private readonly ingredientById = computed(() => new Map(this.ingredients().map((i) => [i.ingredientId, i])));

  readonly kpi = computed(() => {
    const o = this.orders();
    const today = this.clock.businessDate();
    return {
      totalDue: this.suppliers().reduce((s, x) => s + x.amountDue, 0),
      overdue: o.filter((p) => (this.dueDate(p) ?? '9999') < today).length,
      awaiting: o.filter((p) => p.status === 'Ordered' || p.status === 'PartiallyReceived').length,
      drafts: o.filter((p) => p.status === 'Draft').length,
    };
  });

  readonly visibleOrders = computed(() => {
    const f = this.filter();
    const sup = this.supplierFilter();
    return this.orders()
      .filter((p) => !sup || p.supplierId === sup)
      .filter((p) => {
        switch (f) {
          case 'open': return p.status === 'Draft' || p.status === 'Ordered' || p.status === 'PartiallyReceived';
          case 'unpaid': return p.status !== 'Cancelled' && p.status !== 'Draft' && p.amountDue > 0;
          case 'received': return p.status === 'Received';
          case 'cancelled': return p.status === 'Cancelled';
          default: return true;
        }
      })
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate));
  });

  readonly visibleSuppliers = computed(() => {
    const q = this.supplierSearch().trim().toLowerCase();
    return this.suppliers()
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.phone ?? '').includes(q) || (s.contactPerson ?? '').toLowerCase().includes(q))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.amountDue - a.amountDue || a.name.localeCompare(b.name));
  });

  private load(): Observable<unknown> {
    const today = this.clock.businessDate();
    return forkJoin({
      recent: this.api.listOrders(addDays(today, -90), today),
      unpaid: this.api.listUnpaid(),
      suppliers: this.api.listSuppliers(),
      ingredients: this.inventory.listIngredients(),
    }).pipe(
      tap(({ recent, unpaid, suppliers, ingredients }) => {
        const byId = new Map<number, PurchaseOrder>();
        for (const p of [...unpaid, ...recent]) byId.set(p.purchaseOrderId, p);
        this.orders.set([...byId.values()]);
        this.suppliers.set(suppliers);
        this.ingredients.set(ingredients);
        this.loaded.set(true);
        // Keep an open drawer in step with fresh data.
        const open = this.selected();
        if (open) this.selected.set(byId.get(open.purchaseOrderId) ?? open);
      }),
    );
  }

  // ----- Order helpers -----
  dueDate(p: PurchaseOrder): string | null {
    if (p.status === 'Cancelled' || p.status === 'Draft') return null;
    const received = p.receivedDate ? dhakaBusinessDate(parseUtc(p.receivedDate)) : null;
    return paymentDueDate(received, this.supplierById().get(p.supplierId)?.creditDays ?? 0, p.amountDue);
  }

  isOverdue(p: PurchaseOrder): boolean {
    const d = this.dueDate(p);
    return !!d && d < this.clock.businessDate();
  }

  deliveryDate(p: PurchaseOrder): string | null {
    return p.expectedDeliveryDate ? p.expectedDeliveryDate.slice(0, 10) : null;
  }

  isLateDelivery(p: PurchaseOrder): boolean {
    const d = this.deliveryDate(p);
    return (p.status === 'Ordered' || p.status === 'PartiallyReceived') && !!d && d < this.clock.businessDate();
  }

  steps(p: PurchaseOrder): { label: string; done: boolean; current: boolean }[] {
    const order: PurchaseOrderStatus[] = ['Draft', 'Ordered', 'PartiallyReceived', 'Received'];
    const at = order.indexOf(p.status);
    const paid = p.status !== 'Draft' && p.amountDue <= 0 && p.totalAmount > 0;
    return [
      { label: 'Draft', done: at > 0, current: at === 0 },
      { label: 'Ordered', done: at > 1, current: at === 1 },
      { label: 'Received', done: at === 3, current: at === 2 },
      { label: 'Paid', done: paid, current: !paid && at === 3 },
    ];
  }

  // ----- Order drawer -----
  readonly selected = signal<PurchaseOrder | null>(null);

  openOrder(p: PurchaseOrder): void {
    this.selected.set(p);
  }

  markOrdered(p: PurchaseOrder): void {
    this.run(this.api.markOrdered(p.purchaseOrderId), `${p.poNumber} sent to ${p.supplierName}.`);
  }

  cancelOrder(p: PurchaseOrder): void {
    if (!confirm(`Cancel ${p.poNumber}?`)) return;
    this.run(this.api.cancel(p.purchaseOrderId), `${p.poNumber} cancelled.`);
  }

  closePartial(p: PurchaseOrder): void {
    if (!confirm(`Stop waiting for the rest of ${p.poNumber}? It will be marked received with what arrived.`)) return;
    this.run(this.api.closePartial(p.purchaseOrderId), `${p.poNumber} closed with what arrived.`);
  }

  // ----- New order -----
  readonly newOpen = signal(false);
  form = this.blankOrder();

  private blankOrder() {
    return {
      cashMarket: false,
      fromDrawer: true,
      supplierId: this.supplierFilter() as number | null,
      expectedDate: '',
      invoice: '',
      notes: '',
      lines: [this.blankLine()] as DraftLine[],
    };
  }

  private blankLine(): DraftLine {
    return { key: crypto.randomUUID(), ingredientId: null, quantity: null, unit: null, unitCost: null };
  }

  newOrder(cashMarket = false, supplierId: number | null = null): void {
    this.form = this.blankOrder();
    this.form.cashMarket = cashMarket;
    if (supplierId) this.form.supplierId = supplierId;
    this.newOpen.set(true);
  }

  addLine(): void {
    this.form.lines = [...this.form.lines, this.blankLine()];
  }

  removeLine(key: string): void {
    this.form.lines = this.form.lines.filter((l) => l.key !== key);
    if (!this.form.lines.length) this.addLine();
  }

  onIngredient(l: DraftLine): void {
    const ing = l.ingredientId ? this.ingredientById().get(l.ingredientId) : undefined;
    l.unit = ing?.unit ?? null;
    if (ing && l.unitCost === null && ing.unitCost > 0) l.unitCost = ing.unitCost;
  }

  onUnit(l: DraftLine): void {
    // Price is per chosen unit; only prefill when buying in the stock unit.
    const ing = l.ingredientId ? this.ingredientById().get(l.ingredientId) : undefined;
    if (ing && l.unit !== ing.unit) l.unitCost = null;
  }

  unitOptions(l: DraftLine): { label: string; value: IngredientUnit }[] {
    const ing = l.ingredientId ? this.ingredientById().get(l.ingredientId) : undefined;
    return ing ? purchaseUnits(ing.unit).map((u) => ({ label: unitShort(u), value: u })) : [];
  }

  lineDecimals(l: DraftLine): number {
    return l.unit ? unitDecimals(l.unit) : 3;
  }

  lineTotal(l: DraftLine): number {
    return lineTotal(l.quantity, l.unitCost);
  }

  /** Stock unit hint, e.g. "= 24 pc in stock" when buying 2 dozen eggs. */
  conversionHint(l: DraftLine): string | null {
    const ing = l.ingredientId ? this.ingredientById().get(l.ingredientId) : undefined;
    if (!ing || !l.unit || l.unit === ing.unit || !l.quantity) return null;
    const f: Partial<Record<IngredientUnit, number>> = { Kilogram: 1000, Gram: 1, Litre: 1000, Millilitre: 1, Piece: 1, Dozen: 12, Hali: 4 };
    const n = (l.quantity * (f[l.unit] ?? 1)) / (f[ing.unit] ?? 1);
    return `= ${formatQty(n, ing.unit)} in stock`;
  }

  orderTotal(): number {
    return this.form.lines.reduce((s, l) => s + this.lineTotal(l), 0);
  }

  takenIngredients(except: DraftLine): Set<number> {
    return new Set(this.form.lines.filter((l) => l !== except && l.ingredientId).map((l) => l.ingredientId!));
  }

  ingredientOptions(l: DraftLine): Ingredient[] {
    const taken = this.takenIngredients(l);
    return this.activeIngredients().filter((i) => !taken.has(i.ingredientId));
  }

  orderError(): string | null {
    const f = this.form;
    if (!f.cashMarket && !f.supplierId) return 'Choose a supplier';
    const filled = f.lines.filter((l) => l.ingredientId);
    if (!filled.length) return 'Add at least one ingredient';
    if (filled.some((l) => !l.quantity || l.quantity <= 0)) return 'Every line needs a quantity';
    if (filled.some((l) => l.unitCost === null || l.unitCost < 0)) return 'Every line needs a price';
    return null;
  }

  saveOrder(): void {
    if (this.orderError() || this.busy()) return;
    const f = this.form;
    const lines = f.lines
      .filter((l) => l.ingredientId)
      .map((l) => {
        const ing = this.ingredientById().get(l.ingredientId!)!;
        return { ingredientId: l.ingredientId!, quantity: l.quantity!, unitCost: l.unitCost!, unit: l.unit && l.unit !== ing.unit ? l.unit : null };
      });
    const body = (supplierId: number) => ({
      supplierId,
      expectedDeliveryDate: f.expectedDate ? `${f.expectedDate}T00:00:00` : null,
      isCashMarketPurchase: f.cashMarket,
      paidFromCashDrawer: f.cashMarket && f.fromDrawer,
      supplierInvoiceNumber: f.invoice.trim() || null,
      notes: f.notes.trim() || null,
      lines,
    });
    const call = f.cashMarket
      ? (f.supplierId ? this.api.createCashMarket(body(f.supplierId)) : this.api.ensureKachaBazar().pipe(switchMap((id) => this.api.createCashMarket(body(id)))))
      : this.api.create(body(f.supplierId!));
    this.run(call, f.cashMarket ? 'Market purchase saved: stock added and paid.' : 'Draft purchase order created.', (po) => {
      this.newOpen.set(false);
      this.tab.set('orders');
      this.filter.set(f.cashMarket ? 'all' : 'open');
      this.selected.set(po as PurchaseOrder);
    });
  }

  // ----- Receive -----
  readonly receiving = signal<PurchaseOrder | null>(null);
  receiveLines: { line: PurchaseOrder['lines'][number]; now: number | null; cost: number | null }[] = [];
  receiveInvoice = '';

  openReceive(p: PurchaseOrder): void {
    this.receiveLines = p.lines
      .filter((l) => l.quantity > l.receivedQuantity)
      .map((l) => ({ line: l, now: Math.round((l.quantity - l.receivedQuantity) * 1000) / 1000, cost: null }));
    this.receiveInvoice = p.supplierInvoiceNumber ?? '';
    this.receiving.set(p);
  }

  receiveAllNone(all: boolean): void {
    for (const r of this.receiveLines) r.now = all ? Math.round((r.line.quantity - r.line.receivedQuantity) * 1000) / 1000 : null;
  }

  receiveError(): string | null {
    if (!this.receiveLines.some((r) => r.now && r.now > 0)) return 'Enter what arrived';
    const over = this.receiveLines.find((r) => (r.now ?? 0) > r.line.quantity - r.line.receivedQuantity + 1e-9);
    return over ? `${over.line.ingredientName}: more than was ordered` : null;
  }

  receiveValue(): number {
    return this.receiveLines.reduce((s, r) => s + lineTotal(r.now, r.cost ?? r.line.unitCost), 0);
  }

  saveReceive(): void {
    const p = this.receiving();
    if (!p || this.receiveError()) return;
    const lines = this.receiveLines
      .filter((r) => r.now && r.now > 0)
      .map((r) => ({ purchaseOrderLineId: r.line.purchaseOrderLineId, receivedQuantity: r.now!, actualUnitCost: r.cost !== null && r.cost !== r.line.unitCost ? r.cost : null }));
    const invoice = this.receiveInvoice.trim() || null;
    const key = this.receiveKey.for([p.purchaseOrderId, invoice, lines]);
    this.run(this.api.receive(p.purchaseOrderId, invoice, lines, key), 'Goods received: stock and costs updated.', (po) => {
      this.receiveKey.done();
      this.receiving.set(null);
      this.selected.set(po as PurchaseOrder);
    });
  }

  // ----- Pay -----
  readonly paying = signal<PurchaseOrder | null>(null);
  pay = { amount: null as number | null, method: 'Cash' as PaymentMethod, ref: '', notes: '', fromDrawer: false };
  private payKey = '';
  private payKeyFor = '';

  openPay(p: PurchaseOrder): void {
    this.pay = { amount: p.amountDue, method: 'Cash', ref: '', notes: '', fromDrawer: false };
    this.payKey = '';
    this.paying.set(p);
  }

  payError(): string | null {
    const p = this.paying();
    if (!p) return null;
    if (!this.pay.amount || this.pay.amount <= 0) return 'Enter the amount';
    if (this.pay.amount > p.amountDue + 0.001) return `Only ${p.amountDue.toLocaleString('en-IN')} BDT is due`;
    if (needsTrxId(this.pay.method) && !this.pay.ref.trim()) return 'Enter the transaction ID (TrxID)';
    return null;
  }

  savePay(): void {
    const p = this.paying();
    if (!p || this.payError()) return;
    // Same key while amount and method stay the same, so a retry after a timeout is not paid twice.
    const fromDrawer = this.pay.method === 'Cash' && this.pay.fromDrawer;
    const fingerprint = `${p.purchaseOrderId}|${this.pay.amount}|${this.pay.method}|${fromDrawer}`;
    if (!this.payKey || this.payKeyFor !== fingerprint) {
      this.payKey = crypto.randomUUID();
      this.payKeyFor = fingerprint;
    }
    this.run(
      this.api.pay(p.purchaseOrderId, {
        amount: this.pay.amount!,
        method: this.pay.method,
        referenceNumber: this.pay.ref.trim() || null,
        idempotencyKey: this.payKey,
        notes: this.pay.notes.trim() || null,
        paidFromCashDrawer: fromDrawer,
      }),
      `Paid ${this.pay.amount!.toLocaleString('en-IN')} BDT to ${p.supplierName}.`,
      (po) => {
        this.paying.set(null);
        this.selected.set(po as PurchaseOrder);
      },
    );
  }

  // ----- Suppliers -----
  readonly supplierOpen = signal(false);
  supplierForm = this.blankSupplier();
  private supplierId = 0;

  private blankSupplier() {
    return { name: '', contactPerson: '', phone: '', address: '', leadTimeDays: 1, creditDays: 0, bin: '', halalCertificateNo: '', isActive: true };
  }

  newSupplier(): void {
    this.supplierId = 0;
    this.supplierForm = this.blankSupplier();
    this.supplierOpen.set(true);
  }

  editSupplier(s: Supplier): void {
    this.supplierId = s.supplierId;
    this.supplierForm = {
      name: s.name, contactPerson: s.contactPerson ?? '', phone: s.phone ?? '', address: s.address ?? '', leadTimeDays: s.leadTimeDays,
      creditDays: s.creditDays, bin: s.bin ?? '', halalCertificateNo: s.halalCertificateNo ?? '', isActive: s.isActive,
    };
    this.supplierOpen.set(true);
  }

  isEditingSupplier(): boolean {
    return this.supplierId > 0;
  }

  supplierPhoneValid(): boolean {
    const p = this.supplierForm.phone.replace(/[\s-]/g, '');
    return !p || BD_MOBILE.test(p);
  }

  saveSupplier(): void {
    const f = this.supplierForm;
    if (!f.name.trim() || !this.supplierPhoneValid()) return;
    const body = {
      name: f.name.trim(),
      contactPerson: f.contactPerson.trim() || null,
      phone: f.phone.replace(/[\s-]/g, '') || null,
      address: f.address.trim() || null,
      leadTimeDays: f.leadTimeDays ?? 0,
      creditDays: f.creditDays ?? 0,
      bin: f.bin.trim() || null,
      halalCertificateNo: f.halalCertificateNo.trim() || null,
      isActive: f.isActive,
    };
    const id = this.supplierId;
    this.run(id ? this.api.updateSupplier(id, body) : this.api.createSupplier(body), id ? 'Supplier saved.' : `${body.name} added.`, (s) => {
      this.supplierOpen.set(false);
      if (this.ledgerFor()?.supplierId === id) this.ledgerFor.set(s as Supplier);
    });
  }

  // ----- Ledger -----
  readonly ledgerFor = signal<Supplier | null>(null);
  readonly ledger = signal<SupplierLedger | null>(null);
  ledgerFrom = '';
  ledgerTo = '';

  openLedger(s: Supplier): void {
    this.ledgerFor.set(s);
    this.ledgerTo = this.clock.businessDate();
    this.ledgerFrom = addDays(this.ledgerTo, -89);
    this.loadLedger();
  }

  loadLedger(): void {
    const s = this.ledgerFor();
    if (!s || !this.ledgerFrom || !this.ledgerTo || this.ledgerFrom > this.ledgerTo) return;
    this.ledger.set(null);
    this.api.ledger(s.supplierId, this.ledgerFrom, this.ledgerTo).subscribe({
      next: (l) => {
        if (this.ledgerFor()?.supplierId === s.supplierId) this.ledger.set(l);
      },
      error: (err) => this.toast.add({ severity: 'error', summary: 'Could not load ledger', detail: toApiError(err).message, life: 5000 }),
    });
  }

  showSupplierOrders(s: Supplier): void {
    this.ledgerFor.set(null);
    this.supplierFilter.set(s.supplierId);
    this.filter.set('all');
    this.tab.set('orders');
  }

  methodLabel(m: string | null): string {
    return m ? (METHOD_LABEL[m as PaymentMethod] ?? m) : '';
  }

  // ----- Helpers -----
  private run<T>(call: Observable<T>, ok: string, after?: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (v) => {
          this.toast.add({ severity: 'success', summary: 'Done', detail: ok, life: 3500 });
          after?.(v);
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Could not complete', detail: toApiError(err).message, life: 7000 }),
      });
  }
}
