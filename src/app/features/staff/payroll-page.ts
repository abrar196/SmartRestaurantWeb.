import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, forkJoin, tap } from 'rxjs';
import { PaymentMethod, PayrollLine, PayrollRun, PayrollRunSummary, Payslip, SalaryAdvance, SalaryListRow } from '../../core/api/api.models';
import { StaffApiService } from '../../core/api/staff-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppNumber, AppSelect, AppSkeleton, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { isSuperAdmin } from '../admin/admin-rules';
import { monthLabel } from './attendance-rules';
import { PAYROLL_STATUS, SALARY_METHODS, lastFinishedMonth, lineAdditions, lineDeductions, methodLabel, newPayKey, workedDays } from './payroll-rules';
import { PayslipView } from './payslip-view';

type Tab = 'payroll' | 'advances';

interface LineForm {
  line: PayrollLine;
  bonus: number | null;
  otherDeduction: number | null;
  otherDeductionReason: string;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  note: string;
}

/**
 * Payroll (payroll.view). An Admin prepares a month (payroll.manage); only the SuperAdmin approves and pays.
 * Advances tab: give and void salary advances (payroll.manage). The API checks every rule again.
 */
@Component({
  selector: 'app-payroll-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppNumber, AppSelect, AppSkeleton, MatSlideToggle, CountUp, LiveIndicator, DhakaPipe, TakaPipe, PayslipView],
  templateUrl: './payroll-page.html',
  styleUrls: ['../admin/admin-shared.scss', './payroll-page.scss'],
})
export class PayrollPage {
  private readonly api = inject(StaffApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly canManage = this.auth.hasPermission(Permission.PayrollManage);
  /** Approve and pay: reserved permission plus the SuperAdmin role, as the API requires. */
  readonly canApprove = this.auth.hasPermission(Permission.PayrollApprove) && isSuperAdmin(this.auth.user()?.roleName);

  readonly statusMeta = PAYROLL_STATUS;
  readonly methods = SALARY_METHODS;
  readonly methodLabel = methodLabel;
  readonly monthLabel = monthLabel;
  readonly deductions = lineDeductions;
  readonly additions = lineAdditions;
  readonly worked = workedDays;

  readonly tab = signal<Tab>('payroll');

  // ---------------- runs ----------------
  readonly runs = signal<PayrollRunSummary[] | null>(null);
  readonly selectedId = signal<number | null>(null);
  readonly run = signal<PayrollRun | null>(null);
  readonly busy = signal(false);
  readonly newMonth = signal(lastFinishedMonth(this.clock.businessDate()));

  readonly poller = createPoller(() => this.load(), 60_000);

  private load(): Observable<unknown> {
    const id = this.selectedId();
    const calls: Observable<unknown>[] = [this.api.payrolls().pipe(tap((r) => this.runs.set(r)))];
    if (id) calls.push(this.api.payroll(id).pipe(tap((r) => this.selectedId() === id && this.run.set(r))));
    if (this.tab() === 'advances') calls.push(this.loadAdvances());
    return forkJoin(calls);
  }

  readonly maxNewMonth = computed(() => lastFinishedMonth(this.clock.businessDate()));
  readonly monthTaken = computed(() => (this.runs() ?? []).some((r) => r.month === this.newMonth() && r.status !== 'Cancelled'));

  select(id: number): void {
    if (this.selectedId() === id) return;
    this.selectedId.set(id);
    this.run.set(null);
    this.api.payroll(id).subscribe({
      next: (r) => this.selectedId() === id && this.run.set(r),
      error: (err) => this.fail('Could not open the payroll', err),
    });
  }

  create(): void {
    const month = this.newMonth();
    if (!month || month > this.maxNewMonth() || this.monthTaken() || this.busy()) return;
    this.act(this.api.createPayroll(month), `Payroll for ${monthLabel(month)} prepared`);
  }

  recalculate(): void {
    const r = this.run();
    if (r) this.act(this.api.recalculatePayroll(r.payrollRunId), 'Recalculated with the latest attendance and salaries');
  }

  approve(): void {
    const r = this.run();
    if (r) this.act(this.api.approvePayroll(r.payrollRunId), `${monthLabel(r.month)} approved · attendance and salaries are now locked`);
  }

  // ----- pay -----
  readonly paying = signal(false);
  cashFromDrawer = false;
  /** Kept for the dialog's lifetime: a retry after a network error reuses it and cannot pay twice. */
  private payKey = '';

  readonly payByMethod = computed(() => {
    const m = new Map<PaymentMethod, { count: number; amount: number }>();
    for (const l of this.run()?.lines ?? []) {
      if (l.netPay <= 0) continue;
      const g = m.get(l.paymentMethod) ?? { count: 0, amount: 0 };
      m.set(l.paymentMethod, { count: g.count + 1, amount: g.amount + l.netPay });
    }
    return [...m.entries()].map(([method, g]) => ({ method, ...g }));
  });

  openPay(): void {
    this.payKey = newPayKey();
    this.cashFromDrawer = false;
    this.paying.set(true);
  }

  confirmPay(): void {
    const r = this.run();
    if (!r) return;
    this.act(this.api.payPayroll(r.payrollRunId, this.payKey, this.cashFromDrawer), `${monthLabel(r.month)} paid · salary expenses recorded`, () => this.paying.set(false));
  }

  // ----- cancel -----
  readonly cancelling = signal(false);
  cancelReason = '';

  canCancel(r: PayrollRun): boolean {
    return (r.status === 'Draft' && this.canManage) || (r.status === 'Approved' && this.canApprove);
  }

  confirmCancel(): void {
    const r = this.run();
    if (!r || this.cancelReason.trim().length < 3) return;
    this.act(this.api.cancelPayroll(r.payrollRunId, this.cancelReason.trim()), `${monthLabel(r.month)} cancelled`, () => this.cancelling.set(false));
  }

  // ----- line adjustments -----
  readonly editing = signal<LineForm | null>(null);

  openLine(l: PayrollLine): void {
    this.editing.set({
      line: l,
      bonus: l.bonus || null,
      otherDeduction: l.otherDeduction || null,
      otherDeductionReason: l.otherDeductionReason ?? '',
      paymentMethod: l.paymentMethod,
      paymentReference: l.paymentReference ?? '',
      note: l.note ?? '',
    });
  }

  readonly canEditLines = computed(() => this.run()?.status === 'Draft' && this.canManage);

  lineError(f: LineForm): string | null {
    if ((f.bonus ?? 0) < 0 || (f.otherDeduction ?? 0) < 0) return 'Amounts cannot be negative';
    if ((f.otherDeduction ?? 0) > 0 && !f.otherDeductionReason.trim()) return 'Say why the deduction is made (it is printed on the payslip)';
    return null;
  }

  saveLine(): void {
    const f = this.editing();
    const r = this.run();
    if (!f || !r || this.lineError(f)) return;
    this.act(
      this.api.updatePayrollLine(r.payrollRunId, f.line.payrollLineId, {
        bonus: f.bonus ?? 0,
        otherDeduction: f.otherDeduction ?? 0,
        otherDeductionReason: f.otherDeductionReason.trim() || null,
        paymentMethod: f.paymentMethod,
        paymentReference: f.paymentReference.trim() || null,
        note: f.note.trim() || null,
      }),
      `${f.line.fullName} updated`,
      () => this.editing.set(null),
    );
  }

  // ----- payslip -----
  readonly payslip = signal<Payslip | null>(null);

  openPayslip(l: PayrollLine): void {
    const r = this.run();
    if (!r) return;
    this.api.payslip(r.payrollRunId, l.employeeId).subscribe({
      next: (s) => this.payslip.set(s),
      error: (err) => this.fail('Could not open the payslip', err),
    });
  }

  print(): void {
    window.print();
  }

  // ---------------- advances ----------------
  readonly advances = signal<SalaryAdvance[] | null>(null);
  readonly outstandingOnly = signal(true);
  readonly staff = signal<SalaryListRow[]>([]);
  advanceForm = this.blankAdvance();
  readonly advanceBusy = signal(false);

  private blankAdvance() {
    return { employeeId: null as number | null, amount: null as number | null, reason: '', paymentMethod: 'Cash' as PaymentMethod, paidFromCashDrawer: true };
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    if (t === 'advances') {
      this.loadAdvances().subscribe();
      if (!this.staff().length) this.api.salaries().subscribe((rows) => this.staff.set(rows.filter((r) => r.isActive)));
    }
  }

  private loadAdvances(): Observable<unknown> {
    return this.api.advances({ outstandingOnly: this.outstandingOnly() }).pipe(tap((a) => this.advances.set(a)));
  }

  toggleOutstanding(v: boolean): void {
    this.outstandingOnly.set(v);
    this.advances.set(null);
    this.loadAdvances().subscribe();
  }

  readonly outstandingTotal = computed(() =>
    (this.advances() ?? []).filter((a) => !a.isVoided && !a.recoveredInPayrollRunId).reduce((s, a) => s + a.amount, 0),
  );

  advanceError(): string | null {
    const f = this.advanceForm;
    if (!f.employeeId) return 'Choose who gets the advance';
    if (!f.amount || f.amount <= 0) return 'Enter the amount';
    if (f.reason.trim().length < 2) return 'Give a reason';
    return null;
  }

  onAdvanceMethod(m: PaymentMethod): void {
    this.advanceForm.paymentMethod = m;
    if (m !== 'Cash') this.advanceForm.paidFromCashDrawer = false;
  }

  giveAdvance(): void {
    if (this.advanceError() || this.advanceBusy()) return;
    const f = this.advanceForm;
    this.advanceBusy.set(true);
    this.api
      .giveAdvance({
        employeeId: f.employeeId!,
        amount: f.amount!,
        reason: f.reason.trim(),
        paymentMethod: f.paymentMethod,
        paidFromCashDrawer: f.paymentMethod === 'Cash' && f.paidFromCashDrawer,
      })
      .pipe(finalize(() => this.advanceBusy.set(false)))
      .subscribe({
        next: (a) => {
          this.toast.add({ severity: 'success', summary: 'Advance given', detail: `${a.employeeName} · ${a.amount.toLocaleString('en-IN')} BDT`, life: 3500 });
          this.advanceForm = this.blankAdvance();
          this.loadAdvances().subscribe();
        },
        error: (err) => this.fail('Advance not saved', err),
      });
  }

  readonly voidingAdvance = signal<SalaryAdvance | null>(null);
  voidReason = '';

  askVoid(a: SalaryAdvance): void {
    this.voidReason = '';
    this.voidingAdvance.set(a);
  }

  confirmVoid(): void {
    const a = this.voidingAdvance();
    if (!a || this.voidReason.trim().length < 3 || this.advanceBusy()) return;
    this.advanceBusy.set(true);
    this.api
      .voidAdvance(a.salaryAdvanceId, this.voidReason.trim())
      .pipe(finalize(() => this.advanceBusy.set(false)))
      .subscribe({
        next: () => {
          this.voidingAdvance.set(null);
          this.toast.add({ severity: 'success', summary: 'Advance voided', detail: a.employeeName, life: 3000 });
          this.loadAdvances().subscribe();
        },
        error: (err) => this.fail('Not voided', err),
      });
  }

  // ---------------- shared ----------------
  private act(call: Observable<PayrollRun>, success: string, done?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        this.selectedId.set(r.payrollRunId);
        this.run.set(r);
        this.toast.add({ severity: 'success', summary: success, life: 3500 });
        done?.();
        this.api.payrolls().subscribe((list) => this.runs.set(list));
      },
      error: (err) => {
        this.fail('Not done', err);
        this.poller.refresh();
      },
    });
  }

  private fail(summary: string, err: unknown): void {
    this.toast.add({ severity: 'error', summary, detail: toApiError(err).message, life: 7000 });
  }
}
