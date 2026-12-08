import { Component, computed, input } from '@angular/core';
import { Payslip } from '../../core/api/api.models';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { STATUS_META, monthLabel } from './attendance-rules';
import { PAYROLL_STATUS, deductionExplained, methodLabel } from './payroll-rules';

/** One payslip, laid out to print on the receipt printer (the .print-area rules in styles.scss). */
@Component({
  selector: 'app-payslip-view',
  imports: [TakaPipe],
  template: `
    @let s = slip();
    @let l = s.line;
    <article class="slip print-area">
      <header>
        <b>{{ s.outletName }}</b>
        <span>Payslip · {{ month() }}</span>
        <small>{{ s.periodFrom }} to {{ s.periodTo }} · <span [style.color]="status().color">{{ status().label }}</span>@if (s.paidOn) { · paid {{ s.paidOn }} }</small>
      </header>

      <section class="who">
        <b>{{ l.fullName }}</b>
        <small>{{ l.employeeCode }} · {{ l.roleName }} · {{ l.payType === 'Daily' ? 'Daily wage ' : 'Monthly salary ' }}{{ l.salaryGross | taka }}{{ l.payType === 'Daily' ? '/day' : '' }}</small>
      </section>

      <section class="days">
        @for (d of days(); track d.label) {
          @if (d.value) { <span><b [style.color]="d.color">{{ d.value }}</b> {{ d.label }}</span> }
        }
      </section>

      <table>
        @if (l.payType === 'Monthly') {
          <tr><td>Basic</td><td>{{ l.basicAmount | taka }}</td></tr>
          @if (l.houseRent) { <tr><td>House rent</td><td>{{ l.houseRent | taka }}</td></tr> }
          @if (l.medical) { <tr><td>Medical</td><td>{{ l.medical | taka }}</td></tr> }
          @if (l.conveyance) { <tr><td>Conveyance</td><td>{{ l.conveyance | taka }}</td></tr> }
          @if (l.otherAllowance) { <tr><td>Other allowance</td><td>{{ l.otherAllowance | taka }}</td></tr> }
          @if (l.notEmployedDays) { <tr class="note"><td colspan="2">Joined during the month: {{ l.notEmployedDays }} days before the start date are not paid</td></tr> }
        } @else {
          <tr><td>{{ l.paidDays }} days × {{ l.salaryGross | taka }}</td><td></td></tr>
        }
        <tr class="sum"><td>Earned</td><td>{{ l.earnedGross | taka }}</td></tr>
        @if (l.overtimePay) { <tr><td>Overtime {{ overtimeHours() }} h</td><td>+ {{ l.overtimePay | taka }}</td></tr> }
        @if (l.bonus) { <tr><td>Bonus</td><td>+ {{ l.bonus | taka }}</td></tr> }
        @if (l.absenceDeduction) {
          <tr><td>Absence &amp; late<small>{{ explained() }}</small></td><td>− {{ l.absenceDeduction | taka }}</td></tr>
        }
        @if (l.otherDeduction) { <tr><td>Deduction<small>{{ l.otherDeductionReason }}</small></td><td>− {{ l.otherDeduction | taka }}</td></tr> }
        @if (l.advanceDeduction) { <tr><td>Advance recovered</td><td>− {{ l.advanceDeduction | taka }}</td></tr> }
        <tr class="net"><td>Net pay</td><td>{{ l.netPay | taka }}</td></tr>
      </table>

      <footer>
        <span>Paid by {{ method() }}@if (l.paymentReference) { · {{ l.paymentReference }} }</span>
        @if (l.note) { <span>{{ l.note }}</span> }
        <span class="sign">Received by ____________________</span>
      </footer>
    </article>
  `,
  styles: `
    .slip { display: flex; flex-direction: column; gap: 0.7rem; font-size: 0.88rem; }
    header { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.1rem; padding-bottom: 0.6rem; border-bottom: 1px dashed var(--app-surface-300, #cbd5e1); }
    header b { font-size: 1.05rem; }
    small { color: var(--app-text-muted-color, #64748b); }
    .who { display: flex; flex-direction: column; }
    .days { display: flex; flex-wrap: wrap; gap: 0.2rem 0.8rem; font-size: 0.82rem; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 0.25rem 0; vertical-align: top; }
    td:last-child { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    td small { display: block; font-size: 0.72rem; }
    tr.note td { font-size: 0.75rem; color: #b45309; }
    tr.sum td { border-top: 1px solid var(--app-surface-200, #e2e8f0); font-weight: 600; }
    tr.net td { border-top: 2px solid var(--app-text-color, #0f172a); padding-top: 0.45rem; font-size: 1.05rem; font-weight: 800; }
    footer { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.8rem; }
    .sign { margin-top: 1.4rem; }
    @media print { .slip { font-size: 11px; color: #000; } small, td small { color: #000; } }
  `,
})
export class PayslipView {
  readonly slip = input.required<Payslip>();

  readonly month = computed(() => monthLabel(this.slip().month));
  readonly status = computed(() => PAYROLL_STATUS[this.slip().status]);
  readonly method = computed(() => methodLabel(this.slip().line.paymentMethod));
  readonly overtimeHours = computed(() => (this.slip().line.overtimeMinutes / 60).toFixed(1));
  readonly explained = computed(() => deductionExplained(this.slip().line, this.slip().daysPerMonth, this.slip().latesPerAbsentDay));
  readonly days = computed(() => {
    const l = this.slip().line;
    return [
      { label: 'present', value: l.present, color: STATUS_META.Present.color },
      { label: 'late', value: l.late, color: STATUS_META.Late.color },
      { label: 'half day', value: l.halfDay, color: STATUS_META.HalfDay.color },
      { label: 'absent', value: l.absent, color: STATUS_META.Absent.color },
      { label: 'leave', value: l.leave, color: STATUS_META.Leave.color },
      { label: 'off', value: l.weeklyOff, color: STATUS_META.WeeklyOff.color },
      { label: 'holiday', value: l.holiday, color: STATUS_META.Holiday.color },
      { label: 'not marked', value: l.unmarked, color: '#f97316' },
    ];
  });
}
