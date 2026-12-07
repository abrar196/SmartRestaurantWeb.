import { changePercent, grossOf, salaryFormError, salaryFormFrom, toSalaryRequest } from './salary-rules';

const base = salaryFormFrom(null, '2026-12-07');

describe('salary rules', () => {
  it('adds allowances for a monthly salary but not for a daily wage', () => {
    const f = { ...base, basicAmount: 10000, houseRent: 4000, medical: 750, conveyance: 500, otherAllowance: 250.555 };
    expect(grossOf(f)).toBe(15500.56);
    expect(grossOf({ ...f, payType: 'Daily' })).toBe(10000);
  });

  it('finds the first problem', () => {
    expect(salaryFormError(base)).toBe('Enter the basic salary');
    expect(salaryFormError({ ...base, payType: 'Daily' })).toBe('Enter the rate per day');
    expect(salaryFormError({ ...base, basicAmount: 1000, houseRent: -1 })).toBe('Allowances cannot be negative');
    expect(salaryFormError({ ...base, payType: 'Daily', basicAmount: 600, medical: 100 })).toBe('A daily wage has no monthly allowances');
    expect(salaryFormError({ ...base, basicAmount: 1000, effectiveFrom: '' })).toBe('Choose the date it starts');
    expect(salaryFormError({ ...base, basicAmount: 1000 })).toBeNull();
  });

  it('builds the request: empty becomes 0, daily drops allowances, no overtime becomes null', () => {
    const r = toSalaryRequest({ ...base, payType: 'Daily', basicAmount: 600, houseRent: 50, overtimeRatePerHour: 0, note: '  ' });
    expect(r).toEqual({
      payType: 'Daily', basicAmount: 600, houseRent: 0, medical: 0, conveyance: 0, otherAllowance: 0,
      overtimeRatePerHour: null, effectiveFrom: '2026-12-07', note: null,
    });
  });

  it('pre-fills from the current salary and computes the change', () => {
    const f = salaryFormFrom(
      { employeeSalaryId: 1, employeeId: 2, payType: 'Monthly', basicAmount: 10000, houseRent: 0, medical: 500, conveyance: 0, otherAllowance: 0,
        gross: 10500, overtimeRatePerHour: 80, effectiveFrom: '2026-01-01', note: null, setByName: 'Owner', updatedAt: '' },
      '2027-01-01',
    );
    expect(f.basicAmount).toBe(10000);
    expect(f.houseRent).toBeNull();
    expect(f.medical).toBe(500);
    expect(f.effectiveFrom).toBe('2027-01-01');
    expect(changePercent(10500, 11550)).toBe(10);
    expect(changePercent(null, 5000)).toBeNull();
  });
});
