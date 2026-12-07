import { PaymentMethod, PayrollLine, PayrollStatus } from '../../core/api/api.models';
import { addMonths, monthOf } from './attendance-rules';

export const PAYROLL_STATUS: Record<PayrollStatus, { label: string; color: string; icon: string; hint: string }> = {
  Draft: { label: 'Draft', color: '#64748b', icon: 'mi mi-edit', hint: 'Check the numbers, adjust, then ask the SuperAdmin to approve' },
  Approved: { label: 'Approved', color: '#2563eb', icon: 'mi mi-verified', hint: 'Attendance and salaries for this month are locked. Ready to pay' },
  Paid: { label: 'Paid', color: '#059669', icon: 'mi mi-check_circle', hint: 'Salaries paid and recorded as expenses' },
  Cancelled: { label: 'Cancelled', color: '#b91c1c', icon: 'mi mi-cancel', hint: 'Dropped. A new payroll can be made for this month' },
};

/** The ways a salary or an advance can be paid (same list as the API). */
export const SALARY_METHODS: { label: string; value: PaymentMethod }[] = [
  { label: 'Cash', value: 'Cash' },
  { label: 'bKash', value: 'Bkash' },
  { label: 'Nagad', value: 'Nagad' },
  { label: 'Rocket', value: 'Rocket' },
  { label: 'Upay', value: 'Upay' },
  { label: 'Bank transfer', value: 'OnlineGateway' },
];

export function methodLabel(m: PaymentMethod): string {
  return SALARY_METHODS.find((x) => x.value === m)?.label ?? m;
}

/** The month a new payroll is usually for: the one before today's business month. */
export function lastFinishedMonth(businessDate: string): string {
  return addMonths(monthOf(businessDate), -1);
}

/** A fresh key for one pay attempt; reused on a retry so the API never pays twice. */
export function newPayKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Everything taken off a line. */
export function lineDeductions(l: PayrollLine): number {
  return round2(l.absenceDeduction + l.otherDeduction + l.advanceDeduction);
}

/** Everything added on top of the earned salary. */
export function lineAdditions(l: PayrollLine): number {
  return round2(l.overtimePay + l.bonus);
}

/** Plain-language explanation of the absence/late deduction, as printed on the payslip. */
export function deductionExplained(l: PayrollLine, daysPerMonth: number, latesPerAbsentDay: number): string {
  if (l.absenceDeduction <= 0) return 'No days deducted';
  const late = l.latePenaltyDays > 0 ? ` (incl. ${fmtDays(l.latePenaltyDays)} for ${l.late} late days, ${latesPerAbsentDay} lates = 1 day)` : '';
  if (l.payType === 'Daily') return `${fmtDays(l.latePenaltyDays)} day rate for ${l.late} late days`;
  return `${fmtDays(l.deductedDays)} × gross ÷ ${daysPerMonth}${late}`;
}

function fmtDays(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)} day${n === 1 ? '' : 's'}`;
}

/** Days shown as worked for the attendance column. */
export function workedDays(l: PayrollLine): number {
  return l.present + l.late + l.halfDay / 2;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
