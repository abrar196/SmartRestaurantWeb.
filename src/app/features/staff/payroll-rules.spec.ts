import { PayrollLine } from '../../core/api/api.models';
import { deductionExplained, lastFinishedMonth, lineAdditions, lineDeductions, methodLabel, newPayKey, workedDays } from './payroll-rules';

const line = (over: Partial<PayrollLine> = {}): PayrollLine => ({
  payrollLineId: 1, employeeId: 1, employeeCode: 'E1', fullName: 'A', roleName: 'Waiter', payType: 'Monthly',
  basicAmount: 20000, houseRent: 8000, medical: 2000, conveyance: 0, otherAllowance: 0, salaryGross: 30000, overtimeRatePerHour: null,
  daysInPeriod: 30, present: 20, late: 4, halfDay: 2, absent: 2, leave: 1, weeklyOff: 1, holiday: 0, unmarked: 0, notEmployedDays: 0,
  deductedDays: 4, paidDays: 26, latePenaltyDays: 1, overtimeMinutes: 0,
  earnedGross: 30000, absenceDeduction: 4000, overtimePay: 150.5, bonus: 500, otherDeduction: 100, otherDeductionReason: 'glass',
  advanceDeduction: 2000.25, netPay: 24550.25, paymentMethod: 'Cash', paymentReference: null, note: null, ...over,
});

describe('payroll rules', () => {
  it('suggests last month for a new payroll, across the year end', () => {
    expect(lastFinishedMonth('2026-12-07')).toBe('2026-11');
    expect(lastFinishedMonth('2027-01-03')).toBe('2026-12');
  });

  it('adds up deductions and additions', () => {
    expect(lineDeductions(line())).toBe(6100.25);
    expect(lineAdditions(line())).toBe(650.5);
    expect(workedDays(line())).toBe(25);
  });

  it('explains the deduction in words', () => {
    expect(deductionExplained(line(), 30, 3)).toBe('4 days × gross ÷ 30 (incl. 1 day for 4 late days, 3 lates = 1 day)');
    expect(deductionExplained(line({ absenceDeduction: 0 }), 30, 3)).toBe('No days deducted');
    expect(deductionExplained(line({ deductedDays: 2.5, latePenaltyDays: 0 }), 26, 3)).toBe('2.5 days × gross ÷ 26');
  });

  it('labels methods and makes unique pay keys', () => {
    expect(methodLabel('OnlineGateway')).toBe('Bank transfer');
    expect(methodLabel('Bkash')).toBe('bKash');
    const a = newPayKey();
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(newPayKey()).not.toBe(a);
  });
});
