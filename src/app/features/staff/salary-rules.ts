import { PayType, Salary, SetSalaryRequest } from '../../core/api/api.models';

/** The change-salary form. Amounts are null while empty. */
export interface SalaryForm {
  payType: PayType;
  basicAmount: number | null;
  houseRent: number | null;
  medical: number | null;
  conveyance: number | null;
  otherAllowance: number | null;
  overtimeRatePerHour: number | null;
  effectiveFrom: string;
  note: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Monthly: basic + allowances. Daily: the day rate. Same rule as the API. */
export function grossOf(f: Pick<SalaryForm, 'payType' | 'basicAmount' | 'houseRent' | 'medical' | 'conveyance' | 'otherAllowance'>): number {
  const basic = f.basicAmount ?? 0;
  if (f.payType === 'Daily') return round2(basic);
  return round2(basic + (f.houseRent ?? 0) + (f.medical ?? 0) + (f.conveyance ?? 0) + (f.otherAllowance ?? 0));
}

/** First problem with the form, or null. The API checks the same things again. */
export function salaryFormError(f: SalaryForm): string | null {
  if (!f.basicAmount || f.basicAmount <= 0) return f.payType === 'Daily' ? 'Enter the rate per day' : 'Enter the basic salary';
  const allowances = [f.houseRent, f.medical, f.conveyance, f.otherAllowance];
  if (allowances.some((a) => (a ?? 0) < 0)) return 'Allowances cannot be negative';
  if (f.payType === 'Daily' && allowances.some((a) => (a ?? 0) > 0)) return 'A daily wage has no monthly allowances';
  if ((f.overtimeRatePerHour ?? 0) < 0) return 'Overtime rate cannot be negative';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.effectiveFrom)) return 'Choose the date it starts';
  return null;
}

export function toSalaryRequest(f: SalaryForm): SetSalaryRequest {
  const daily = f.payType === 'Daily';
  return {
    payType: f.payType,
    basicAmount: f.basicAmount ?? 0,
    houseRent: daily ? 0 : (f.houseRent ?? 0),
    medical: daily ? 0 : (f.medical ?? 0),
    conveyance: daily ? 0 : (f.conveyance ?? 0),
    otherAllowance: daily ? 0 : (f.otherAllowance ?? 0),
    overtimeRatePerHour: f.overtimeRatePerHour && f.overtimeRatePerHour > 0 ? f.overtimeRatePerHour : null,
    effectiveFrom: f.effectiveFrom,
    note: f.note.trim() || null,
  };
}

/** A form pre-filled from the current salary (or empty), starting on the given date. */
export function salaryFormFrom(current: Salary | null, effectiveFrom: string): SalaryForm {
  return {
    payType: current?.payType ?? 'Monthly',
    basicAmount: current?.basicAmount ?? null,
    houseRent: current?.houseRent || null,
    medical: current?.medical || null,
    conveyance: current?.conveyance || null,
    otherAllowance: current?.otherAllowance || null,
    overtimeRatePerHour: current?.overtimeRatePerHour ?? null,
    effectiveFrom,
    note: '',
  };
}

/** Percent change from the old gross to the new one, rounded to one decimal; null when there is nothing to compare. */
export function changePercent(oldGross: number | null | undefined, newGross: number): number | null {
  if (!oldGross || oldGross <= 0) return null;
  return Math.round(((newGross - oldGross) / oldGross) * 1000) / 10;
}
