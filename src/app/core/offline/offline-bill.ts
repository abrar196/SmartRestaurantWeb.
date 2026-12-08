import { OfflinePack } from '../api/api.models';

/**
 * The bill formula, the same as the API's BillCalculator (RestaurantManagement.Services/Common/Money.cs), for the offline receipt:
 *   Taxable = Subtotal;  ServiceCharge = Taxable x rate;  VAT = (Taxable + ServiceCharge) x rate;
 *   Total = Taxable + ServiceCharge + VAT, rounded to the nearest taka when the outlet says so (the rounding is its own line).
 * Money is rounded to 2 decimals, half away from zero. Worked in poisha (integers) so floating point cannot shift a value.
 * The server recomputes every synced sale; this only has to match it for the customer's receipt.
 */
export interface OfflineTotals {
  subtotal: number;
  serviceChargeRate: number;
  serviceCharge: number;
  vatRate: number;
  vat: number;
  rounding: number;
  total: number;
}

const toPoisha = (taka: number) => roundHalfAway(taka * 100);
const toTaka = (poisha: number) => poisha / 100;

function roundHalfAway(v: number): number {
  // the tiny epsilon absorbs binary noise such as 78.74999999 for an exact 78.75
  return Math.sign(v) * Math.round(Math.abs(v) + 1e-7);
}

/** Money.Percent: Round(amount x rate / 100), on poisha. */
function percent(amountPoisha: number, rate: number): number {
  return roundHalfAway((amountPoisha * rate) / 100);
}

export function offlineTotals(
  lines: readonly { quantity: number; unitPrice: number }[],
  pack: Pick<OfflinePack, 'vatRate' | 'serviceChargeRate' | 'applyServiceChargeToTakeaway' | 'roundBillToNearestTaka'>,
  orderType: 'Takeaway' | 'DineIn',
): OfflineTotals {
  const vatRate = pack.vatRate ?? 0;
  const scRate = orderType === 'DineIn' || pack.applyServiceChargeToTakeaway ? (pack.serviceChargeRate ?? 0) : 0;

  const subtotal = lines.reduce((sum, l) => sum + toPoisha(l.unitPrice) * l.quantity, 0);
  const serviceCharge = percent(subtotal, scRate);
  const vat = percent(subtotal + serviceCharge, vatRate);
  const raw = subtotal + serviceCharge + vat;
  const rounding = pack.roundBillToNearestTaka ? roundHalfAway(raw / 100) * 100 - raw : 0;

  return {
    subtotal: toTaka(subtotal),
    serviceChargeRate: scRate,
    serviceCharge: toTaka(serviceCharge),
    vatRate,
    vat: toTaka(vat),
    rounding: toTaka(rounding),
    total: toTaka(raw + rounding),
  };
}
