import { Component, computed, inject, input, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { MyAttendance, Payslip } from '../../core/api/api.models';
import { StaffApiService } from '../../core/api/staff-api.service';
import { toApiError } from '../../core/http/api-error';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { AppButton, AppDialog, AppSkeleton, ToastService } from '../../shared/ui';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { timeLabel } from '../admin/admin-rules';
import { STATUS_META, minutesLabel, monthLabel } from './attendance-rules';
import { PayslipView } from './payslip-view';

/** Dashboard card (attendance.self): check in / check out for today, and this month's totals. */
@Component({
  selector: 'app-my-attendance-card',
  host: { '[class.compact]': 'compact()' },
  imports: [AppButton, AppDialog, AppSkeleton, DhakaPipe, TakaPipe, PayslipView],
  template: `
    @if (compact()) {
      <!-- Compact chip for the dashboard header: today's state, shift and the one action. -->
      <div class="chip-att" [class.loading]="!data()">
        <i class="mi mi-badge"></i>
        @if (data(); as d) {
          @let rec = d.todayRecord;
          <span class="chip-text">
            @if (rec?.checkInAt) {
              <strong>In {{ rec!.checkInAt | dhaka: 'h:mm a' }}</strong>
              @if (rec!.checkOutAt) { <small>Out {{ rec!.checkOutAt | dhaka: 'h:mm a' }}</small> }
              @else if (rec!.lateMinutes > 0) { <small class="late">{{ minutes(rec!.lateMinutes) }} late</small> }
              @else { <small>Shift {{ timeLabel(d.shiftStartTime) }}</small> }
            } @else {
              <strong>Not checked in</strong>
              <small>Shift {{ timeLabel(d.shiftStartTime) }}</small>
            }
          </span>
          @if (!rec?.checkInAt) {
            <app-button label="Check in" icon="mi mi-login" size="small" [loading]="busy()" (clicked)="checkIn()" />
          } @else if (!rec?.checkOutAt) {
            <app-button label="Check out" icon="mi mi-logout" size="small" severity="secondary" [outlined]="true" [loading]="busy()" (clicked)="checkOut()" />
          }
        } @else if (failed()) {
          <small class="muted">Attendance unavailable</small>
        } @else {
          <app-skeleton width="9rem" height="1.6rem" />
        }
      </div>
    } @else {
    <section class="card panel mine">
      <div class="head">
        <h2><i class="mi mi-badge"></i> My attendance</h2>
        @if (data(); as d) { <small class="muted">Shift {{ timeLabel(d.shiftStartTime) }}</small> }
      </div>
      @if (data(); as d) {
        @let rec = d.todayRecord;
        <div class="today">
          <div class="state">
            @if (rec) {
              <span class="badge" [style.--c]="meta[rec.status].color"><i [class]="meta[rec.status].icon"></i> {{ meta[rec.status].label }}</span>
              @if (rec.checkInAt) { <span>In {{ rec.checkInAt | dhaka: 'h:mm a' }}</span> }
              @if (rec.checkOutAt) { <span>Out {{ rec.checkOutAt | dhaka: 'h:mm a' }}</span> }
              @if (rec.lateMinutes > 0) { <span class="late">{{ minutes(rec.lateMinutes) }} late</span> }
            } @else {
              <span class="muted">Not checked in today</span>
            }
          </div>
          @if (!rec?.checkInAt) {
            <app-button label="Check in" icon="mi mi-login" [loading]="busy()" (clicked)="checkIn()" />
          } @else if (!rec?.checkOutAt) {
            <app-button label="Check out" icon="mi mi-logout" severity="secondary" [outlined]="true" [loading]="busy()" (clicked)="checkOut()" />
          } @else {
            <small class="muted">{{ minutes(rec!.workedMinutes) }} worked</small>
          }
        </div>
        <div class="month">
          <span><b>{{ d.summary.present + d.summary.late }}</b> present</span>
          <span><b>{{ d.summary.late }}</b> late</span>
          <span><b>{{ d.summary.halfDay }}</b> half day</span>
          <span><b>{{ d.summary.absent }}</b> absent</span>
          <span><b>{{ d.summary.leave }}</b> leave</span>
          <small class="muted">this month</small>
        </div>
        @if (payslips().length) {
          <div class="slips">
            <span class="muted">Payslips</span>
            @for (p of payslips().slice(0, 3); track p.payrollRunId) {
              <button type="button" class="slip-link" (click)="openSlip.set(p)">{{ monthLabel(p.month) }} · <b>{{ p.line.netPay | taka }}</b></button>
            }
          </div>
        }
      } @else if (failed()) {
        <p class="muted">Could not load your attendance.</p>
      } @else {
        <app-skeleton height="4.5rem" />
      }
    </section>
    }

    <app-dialog header="My payslip" width="420px" [visible]="openSlip() !== null" (visibleChange)="!$event && openSlip.set(null)">
      @if (openSlip(); as s) { <app-payslip-view [slip]="s" /> }
      <ng-template #footer>
        <app-button label="Close" [text]="true" (clicked)="openSlip.set(null)" />
        <app-button label="Print" icon="mi mi-print" (clicked)="print()" />
      </ng-template>
    </app-dialog>
  `,
  styles: `
    :host { display: block; margin-bottom: 1.1rem; }
    :host(.compact) { margin-bottom: 0; }
    .chip-att { display: inline-flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.4rem 0.35rem 0.8rem; border: 1px solid var(--app-surface-200); border-radius: 999px; background: var(--app-surface-0); box-shadow: var(--app-card-shadow); }
    .chip-att > i { color: var(--app-primary-color); }
    .chip-text { display: flex; flex-direction: column; line-height: 1.15; }
    .chip-text strong { font-size: 0.82rem; white-space: nowrap; }
    .chip-text small { font-size: 0.7rem; color: var(--app-text-muted-color); white-space: nowrap; }
    .chip-text small.late { padding: 0; background: none; color: #b45309; }
    .mine { padding: 1rem 1.2rem; }
    h2 { margin: 0; font-size: 1rem; }
    .head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
    h2 { display: flex; align-items: center; gap: 0.4rem; }
    .muted { color: var(--app-text-muted-color, #64748b); }
    .today { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.7rem; margin: 0.6rem 0; }
    .state { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; font-size: 0.9rem; }
    .badge { --c: #64748b; display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.2rem 0.6rem; border-radius: 999px; font-weight: 700; font-size: 0.82rem; color: #fff; background: var(--c); }
    .late { padding: 0.1rem 0.45rem; border-radius: 6px; font-size: 0.76rem; font-weight: 700; color: #b45309; background: #fef3c7; }
    .slips { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.8rem; margin-top: 0.6rem; font-size: 0.85rem; }
    .slip-link { border: 0; background: none; padding: 0; font: inherit; color: #2563eb; cursor: pointer; }
    .month { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 1rem; padding-top: 0.6rem; border-top: 1px solid var(--app-surface-100); font-size: 0.85rem; }
  `,
})
export class MyAttendanceCard {
  /** Header chip (state, shift, check in/out) instead of the full card. */
  readonly compact = input(false);
  private readonly api = inject(StaffApiService);
  private readonly toast = inject(ToastService);

  readonly meta = STATUS_META;
  readonly minutes = minutesLabel;
  readonly timeLabel = timeLabel;

  readonly data = signal<MyAttendance | null>(null);
  readonly failed = signal(false);
  readonly busy = signal(false);
  readonly checkedIn = computed(() => !!this.data()?.todayRecord?.checkInAt);
  readonly monthLabel = monthLabel;
  readonly payslips = signal<Payslip[]>([]);
  readonly openSlip = signal<Payslip | null>(null);

  constructor() {
    this.reload();
    // Own payslips from approved payrolls; nothing to show is not an error.
    this.api.myPayslips().subscribe({ next: (p) => this.payslips.set(p), error: () => this.payslips.set([]) });
  }

  print(): void {
    window.print();
  }

  private reload(): void {
    this.api.mine().subscribe({
      next: (d) => {
        this.data.set(d);
        this.failed.set(false);
      },
      error: () => this.failed.set(true),
    });
  }

  checkIn(): void {
    this.run(this.api.checkIn(), (r) => (r.status === 'Late' ? `Checked in · ${minutesLabel(r.lateMinutes)} late` : 'Checked in · on time'));
  }

  checkOut(): void {
    this.run(this.api.checkOut(), (r) => `Checked out · ${minutesLabel(r.workedMinutes)} worked`);
  }

  private run(call: ReturnType<StaffApiService['checkIn']>, message: (r: NonNullable<MyAttendance['todayRecord']>) => string): void {
    if (this.busy()) return;
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        this.toast.add({ severity: r.status === 'Late' && !r.checkOutAt ? 'warn' : 'success', summary: message(r), life: 3500 });
        this.reload();
      },
      error: (err) => {
        this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 });
        this.reload();
      },
    });
  }
}
