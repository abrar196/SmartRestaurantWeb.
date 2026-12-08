import { Bill, DeliveryInfoRequest, PaymentMethod } from '../../../core/api/api.models';
import { DiscountRequest, PaymentForm, WALLET_METHODS } from '../models/pos-payment.models';

/**
 * Checks done on the screen so the cashier sees the mistake at once. They copy the server's rules
 * (DeliveryInfoRequest, TakePaymentRequest, PaymentService); the server checks everything again.
 */

/** BdPatterns.MobilePhone: 01[3-9] + 8 digits, optionally with +88 / 88 in front. */
export const BD_MOBILE = /^(?:\+?88)?01[3-9]\d{8}$/;

export function isBdMobile(phone: string): boolean {
  return BD_MOBILE.test(phone.replace(/[\s-]/g, ''));
}

export function deliveryProblem(d: DeliveryInfoRequest): string | null {
  if (!d.contactName.trim() || !d.contactPhone.trim() || !d.deliveryAddress.trim()) return 'Enter the customer name, phone and address for delivery.';
  if (!isBdMobile(d.contactPhone)) return 'Enter a valid Bangladesh mobile number (example: 017XXXXXXXX).';
  return null;
}

export function paymentProblem(form: PaymentForm, bill: Pick<Bill, 'balanceDue' | 'status'> | null, appOrder: boolean): string | null {
  if (!bill) return 'The bill is not ready yet.';
  if (bill.status === 'Paid' || bill.status === 'Void') return 'This bill cannot take more payments.';
  if (!form.amount || form.amount <= 0) return 'Enter the amount.';
  if (form.amount > bill.balanceDue + 1e-9) return `The amount is more than the balance due (৳${bill.balanceDue.toFixed(2)}).`;
  if (form.method === 'Cash' && form.tendered !== null && form.tendered < form.amount) return 'Cash received is less than the amount.';
  if (WALLET_METHODS.includes(form.method) && !form.referenceNumber.trim()) return 'Enter the transaction ID (TrxID).';
  if (form.method === 'Card') {
    if (!form.bankName.trim()) return "Enter the card's bank name.";
    if (!/^\d{4}$/.test(form.cardLast4.trim())) return 'Enter the last 4 digits of the card.';
  }
  if (form.method === 'DeliveryApp' && !appOrder) return '"Delivery app" is only for Foodpanda / Pathao orders.';
  return null;
}

/** Change to hand back for cash. */
export function changeDue(form: Pick<PaymentForm, 'method' | 'amount' | 'tendered'>): number {
  if (form.method !== 'Cash' || !form.tendered || !form.amount) return 0;
  return Math.max(0, Math.round((form.tendered - form.amount) * 100) / 100);
}

/** Quick cash buttons: the exact amount, then the next round notes above it. */
export function cashSuggestions(amount: number): number[] {
  if (amount <= 0) return [];
  const out = new Set<number>([Math.ceil(amount)]);
  for (const step of [50, 100, 500, 1000]) out.add(Math.ceil(amount / step) * step);
  return [...out].sort((a, b) => a - b).slice(0, 4);
}

export function discountProblem(d: DiscountRequest, subtotal: number): string | null {
  const hasPercent = d.percent !== null && d.percent > 0;
  const hasAmount = d.amount !== null && d.amount > 0;
  if (hasPercent === hasAmount) return 'Enter either a percent or an amount.';
  if (hasPercent && d.percent! > 100) return 'A discount cannot be more than 100%.';
  if (hasAmount && d.amount! > subtotal) return 'A discount cannot be more than the subtotal.';
  if (!d.reason.trim()) return 'Enter the reason (it goes on the audit log).';
  return null;
}

export function isWallet(method: PaymentMethod): boolean {
  return WALLET_METHODS.includes(method);
}
