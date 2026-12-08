import { RetryKey } from '../../core/http/retry-key';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, tap } from 'rxjs';
import { EXPENSE_CATEGORIES, Expense, ExpenseCategory, PaymentMethod } from '../../core/api/api.models';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppNumber, AppSelect, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';

export const CATEGORY_META: Record<ExpenseCategory, { icon: string; color: string; hint: string }> = {
  Utilities: { icon: 'mi mi-bolt', color: '#f59e0b', hint: 'Gas, electricity, water, internet' },
  Transport: { icon: 'mi mi-directions_car', color: '#3b82f6', hint: 'Rickshaw, CNG, delivery fuel' },
  Cleaning: { icon: 'mi mi-auto_awesome', color: '#14b8a6', hint: 'Detergent, cleaning staff' },
  Maintenance: { icon: 'mi mi-build', color: '#64748b', hint: 'Repairs, AC service' },
  Packaging: { icon: 'mi mi-inventory_2', color: '#a16207', hint: 'Boxes, bags, foil' },
  Marketing: { icon: 'mi mi-campaign', color: '#ec4899', hint: 'Facebook boost, banners' },
  Salary: { icon: 'mi mi-group', color: '#8b5cf6', hint: 'Wages, advances' },
  Rent: { icon: 'mi mi-apartment', color: '#0ea5e9', hint: 'Monthly rent' },
  Licence: { icon: 'mi mi-verified', color: '#059669', hint: 'Trade licence, permits' },
  Other: { icon: 'mi mi-more_horiz', color: '#94a3b8', hint: 'Anything else' },
};

type Range = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

/** Expense log: quick entry, petty cash from the till, by-category totals, void with reason. */
@Component({
  selector: 'app-expenses-page',
  imports: [FormsModule, AppButton, AppDialog, AppNumber, AppInput, AppSelect, MatSlideToggle, MatTooltip, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './expenses-page.html',
  styleUrl: './expenses-page.scss',
})
export class ExpensesPage {
  /** Retrying the same expense after a timeout cannot save it twice. */
  private readonly expenseKey = new RetryKey();
  private readonly api = inject(FinanceApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly canVoid = this.auth.hasPermission(Permission.ExpenseVoid);
  readonly categories = EXPENSE_CATEGORIES;
  readonly meta = CATEGORY_META;
  readonly methodOptions: { label: string; value: PaymentMethod }[] = [
    { label: 'Cash', value: 'Cash' },
    { label: 'bKash', value: 'Bkash' },
    { label: 'Nagad', value: 'Nagad' },
    { label: 'Rocket', value: 'Rocket' },
    { label: 'Upay', value: 'Upay' },
    { label: 'Card', value: 'Card' },
    { label: 'Bank / online', value: 'OnlineGateway' },
  ];

  // ----- Filters -----
  readonly range = signal<Range>('today');
  readonly from = signal(this.clock.businessDate());
  readonly to = signal(this.clock.businessDate());
  readonly categoryFilter = signal<ExpenseCategory | null>(null);
  readonly includeVoided = signal(false);

  readonly expenses = signal<Expense[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly lastAddedId = signal<number | null>(null);

  readonly poller = createPoller(() => this.load(), 30_000);

  readonly active = computed(() => this.expenses().filter((e) => !e.isVoided));
  readonly total = computed(() => this.active().reduce((s, e) => s + e.amount, 0));
  readonly fromDrawer = computed(() => this.active().filter((e) => e.paidFromCashDrawer).reduce((s, e) => s + e.amount, 0));
  readonly byCategory = computed(() => {
    const m = new Map<ExpenseCategory, number>();
    for (const e of this.active()) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    const total = this.total() || 1;
    return [...m.entries()].map(([category, amount]) => ({ category, amount, pct: (amount / total) * 100 })).sort((a, b) => b.amount - a.amount);
  });
  readonly sorted = computed(() =>
    [...this.expenses()].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt)),
  );
  readonly multiDay = computed(() => this.from() !== this.to());

  constructor() {
    effect(() => {
      this.from();
      this.to();
      this.categoryFilter();
      this.includeVoided();
      untracked(() => {
        this.loaded.set(false);
        this.poller.refresh();
      });
    });
  }

  private load(): Observable<unknown> {
    const key = `${this.from()}|${this.to()}|${this.categoryFilter()}|${this.includeVoided()}`;
    return this.api.listExpenses(this.from(), this.to(), { category: this.categoryFilter(), includeVoided: this.includeVoided() }).pipe(
      tap((list) => {
        if (key !== `${this.from()}|${this.to()}|${this.categoryFilter()}|${this.includeVoided()}`) return;
        this.expenses.set(list);
        this.loaded.set(true);
      }),
    );
  }

  setRange(r: Range): void {
    const today = this.clock.businessDate();
    this.range.set(r);
    if (r === 'today') { this.from.set(today); this.to.set(today); }
    if (r === 'yesterday') { const y = addDays(today, -1); this.from.set(y); this.to.set(y); }
    if (r === 'week') { this.from.set(addDays(today, -6)); this.to.set(today); }
    if (r === 'month') { this.from.set(`${today.slice(0, 8)}01`); this.to.set(today); }
  }

  setCustom(which: 'from' | 'to', v: string): void {
    if (!v) return;
    this.range.set('custom');
    (which === 'from' ? this.from : this.to).set(v);
    if (this.from() > this.to()) (which === 'from' ? this.to : this.from).set(v);
  }

  dayHeading(date: string): string {
    const today = this.clock.businessDate();
    if (date === today) return 'Today';
    if (date === addDays(today, -1)) return 'Yesterday';
    return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  methodLabel(m: PaymentMethod): string {
    return this.methodOptions.find((o) => o.value === m)?.label ?? m;
  }

  // ----- Quick entry -----
  form = this.blank();

  private blank() {
    return {
      category: 'Utilities' as ExpenseCategory,
      description: '',
      amount: null as number | null,
      expenseDate: this.clock.businessDate(),
      paymentMethod: 'Cash' as PaymentMethod,
      paidFromCashDrawer: true,
      referenceNumber: '',
    };
  }

  onMethodChange(m: PaymentMethod): void {
    this.form.paymentMethod = m;
    if (m !== 'Cash') this.form.paidFromCashDrawer = false;
  }

  formError(): string | null {
    const f = this.form;
    if (f.description.trim().length < 2) return 'Describe it (at least 2 letters)';
    if (!f.amount || f.amount <= 0) return 'Enter the amount';
    if (f.expenseDate > this.clock.businessDate()) return 'Date cannot be in the future';
    return null;
  }

  add(): void {
    if (this.formError() || this.busy()) return;
    const f = this.form;
    this.busy.set(true);
    const request = {
      category: f.category,
      description: f.description.trim(),
      amount: f.amount!,
      expenseDate: f.expenseDate,
      paymentMethod: f.paymentMethod,
      paidFromCashDrawer: f.paymentMethod === 'Cash' && f.paidFromCashDrawer,
      referenceNumber: f.referenceNumber.trim() || null,
    };
    this.api
      .createExpense({ ...request, idempotencyKey: this.expenseKey.for(request) })
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (e) => {
          this.expenseKey.done();
          this.lastAddedId.set(e.expenseId);
          this.toast.add({ severity: 'success', summary: 'Expense recorded', detail: `${e.description} · ${e.amount.toLocaleString('en-IN')} BDT`, life: 3000 });
          // Keep category, method and date for fast repeated entry.
          this.form = { ...this.blank(), category: f.category, paymentMethod: f.paymentMethod, paidFromCashDrawer: f.paidFromCashDrawer, expenseDate: f.expenseDate };
          if (e.expenseDate < this.from() || e.expenseDate > this.to()) this.setRange('today');
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 }),
      });
  }

  // ----- Void -----
  readonly voiding = signal<Expense | null>(null);
  voidReason = '';

  askVoid(e: Expense): void {
    this.voidReason = '';
    this.voiding.set(e);
  }

  confirmVoid(): void {
    const e = this.voiding();
    if (!e || this.voidReason.trim().length < 3 || this.busy()) return;
    this.busy.set(true);
    this.api
      .voidExpense(e.expenseId, this.voidReason.trim())
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: () => {
          this.voiding.set(null);
          this.toast.add({ severity: 'success', summary: 'Expense voided', detail: e.description, life: 3000 });
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not voided', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
