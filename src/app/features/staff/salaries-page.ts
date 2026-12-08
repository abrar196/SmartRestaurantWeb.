import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, tap } from 'rxjs';
import { EmployeeSalaryHistory, PayType, SalaryListRow } from '../../core/api/api.models';
import { StaffApiService } from '../../core/api/staff-api.service';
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
import { AppButton, AppDialog, AppInput, AppNumber, AppSkeleton, ToastService } from '../../shared/ui';
import { isSuperAdmin } from '../admin/admin-rules';
import { SalaryForm, changePercent, grossOf, salaryFormError, salaryFormFrom, toSalaryRequest } from './salary-rules';

type Filter = 'all' | 'missing' | 'upcoming';

/**
 * Salaries (payroll.view: Admin and SuperAdmin). A list of staff with today's salary and any upcoming change; a side panel with the
 * breakdown and history. Only the SuperAdmin sees "Change salary" (salary.manage, which no other role can hold).
 */
@Component({
  selector: 'app-salaries-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppNumber, AppSkeleton, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './salaries-page.html',
  styleUrls: ['../admin/admin-shared.scss', './salaries-page.scss'],
})
export class SalariesPage {
  private readonly api = inject(StaffApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  /** Mirrors the API: the permission is reserved for the SuperAdmin, and the service checks the role too. */
  readonly canSet = this.auth.hasPermission(Permission.SalaryManage) && isSuperAdmin(this.auth.user()?.roleName);

  readonly rows = signal<SalaryListRow[] | null>(null);
  readonly search = signal('');
  readonly filter = signal<Filter>('all');
  readonly poller = createPoller(() => this.load(), 60_000);

  private load(): Observable<unknown> {
    return this.api.salaries().pipe(tap((r) => this.rows.set(r)));
  }

  readonly active = computed(() => (this.rows() ?? []).filter((r) => r.isActive));
  readonly totals = computed(() => {
    const a = this.active();
    const monthly = a.filter((r) => r.current?.payType === 'Monthly');
    const daily = a.filter((r) => r.current?.payType === 'Daily');
    return {
      monthlyGross: monthly.reduce((s, r) => s + (r.current?.gross ?? 0), 0),
      monthlyCount: monthly.length,
      dailyCount: daily.length,
      dailyRate: daily.reduce((s, r) => s + (r.current?.gross ?? 0), 0),
      missing: a.filter((r) => !r.current).length,
      upcoming: a.filter((r) => r.upcoming).length,
    };
  });

  readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return (this.rows() ?? []).filter(
      (r) =>
        (!q || r.fullName.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q) || r.roleName.toLowerCase().includes(q)) &&
        (f === 'all' || (f === 'missing' ? r.isActive && !r.current : !!r.upcoming)),
    );
  });

  // ----- side panel -----
  readonly openRow = signal<SalaryListRow | null>(null);
  readonly history = signal<EmployeeSalaryHistory | null>(null);
  readonly historyFailed = signal(false);

  open(row: SalaryListRow): void {
    this.openRow.set(row);
    this.history.set(null);
    this.historyFailed.set(false);
    this.form.set(null);
    this.api.salaryHistory(row.employeeId).subscribe({
      next: (h) => this.openRow()?.employeeId === row.employeeId && this.history.set(h),
      error: () => this.historyFailed.set(true),
    });
  }

  close(): void {
    this.openRow.set(null);
    this.form.set(null);
  }

  // ----- change salary (SuperAdmin) -----
  readonly form = signal<SalaryForm | null>(null);
  readonly saving = signal(false);

  startChange(): void {
    const h = this.history();
    if (!this.canSet || !h) return;
    // A first salary usually starts today; a raise usually starts on the 1st of next month.
    const today = this.clock.businessDate();
    const nextFirst = addDays(`${today.slice(0, 8)}01`, 32).slice(0, 8) + '01';
    this.form.set(salaryFormFrom(h.upcoming ?? h.current, h.current ? nextFirst : today));
  }

  setPayType(t: PayType): void {
    this.form.update((f) => (f ? { ...f, payType: t } : f));
  }

  /** Template edits mutate the form object in place; this re-emits it so the computed values refresh. */
  touch(): void {
    this.form.update((f) => (f ? { ...f } : f));
  }

  readonly gross = computed(() => (this.form() ? grossOf(this.form()!) : 0));
  readonly formError = computed(() => (this.form() ? salaryFormError(this.form()!) : null));
  readonly change = computed(() => {
    const f = this.form();
    const cur = this.history()?.current;
    return f && cur && cur.payType === f.payType ? changePercent(cur.gross, this.gross()) : null;
  });
  readonly replacesExisting = computed(() => {
    const f = this.form();
    return !!f && !!this.history()?.history.some((s) => s.effectiveFrom === f.effectiveFrom);
  });

  save(): void {
    const f = this.form();
    const row = this.openRow();
    if (!f || !row || this.formError() || this.saving()) return;
    this.saving.set(true);
    this.api
      .setSalary(row.employeeId, toSalaryRequest(f))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (s) => {
          this.toast.add({ severity: 'success', summary: 'Salary saved', detail: `${row.fullName} · from ${s.effectiveFrom}`, life: 3500 });
          this.form.set(null);
          this.open(row);
          this.poller.refresh();
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 }),
      });
  }

  isFuture(date: string): boolean {
    return date > this.clock.businessDate();
  }
}
