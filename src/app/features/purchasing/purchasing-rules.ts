import { IngredientUnit, PaymentMethod, PurchaseOrder } from '../../core/api/api.models';
import { addDays } from '../../core/time/business-time';

/** Same families as the API's UnitConverter: only these conversions are accepted. */
const FAMILY: Partial<Record<IngredientUnit, IngredientUnit[]>> = {
  Kilogram: ['Kilogram', 'Gram'],
  Gram: ['Gram', 'Kilogram'],
  Litre: ['Litre', 'Millilitre'],
  Millilitre: ['Millilitre', 'Litre'],
  Piece: ['Piece', 'Dozen', 'Hali'],
  Dozen: ['Dozen', 'Piece', 'Hali'],
  Hali: ['Hali', 'Piece', 'Dozen'],
};

/** Units a buyer may type for an ingredient kept in `stockUnit`. */
export function purchaseUnits(stockUnit: IngredientUnit): IngredientUnit[] {
  return FAMILY[stockUnit] ?? [stockUnit];
}

/** Methods the API accepts for paying a supplier, and which of them need a TrxID. */
export const SUPPLIER_PAY_METHODS: PaymentMethod[] = ['Cash', 'Bkash', 'Nagad', 'Rocket', 'Upay', 'Card', 'OnlineGateway'];
export function needsTrxId(m: PaymentMethod): boolean {
  return m === 'Bkash' || m === 'Nagad' || m === 'Rocket' || m === 'Upay' || m === 'OnlineGateway';
}

export function lineTotal(quantity: number | null, unitCost: number | null): number {
  return Math.round((quantity ?? 0) * (unitCost ?? 0) * 100) / 100;
}

/** Share of ordered quantity received, 0–100, across all lines. */
export function receivedPercent(po: PurchaseOrder): number {
  const ordered = po.lines.reduce((s, l) => s + l.quantity, 0);
  if (!ordered) return 0;
  return Math.min(100, Math.round((po.lines.reduce((s, l) => s + l.receivedQuantity, 0) / ordered) * 100));
}

/**
 * Payment due date = received date (Dhaka business day) + supplier credit days. Null when nothing is owed
 * or the goods have not arrived yet.
 */
export function paymentDueDate(receivedBusinessDate: string | null, creditDays: number, amountDue: number): string | null {
  if (!receivedBusinessDate || amountDue <= 0) return null;
  return addDays(receivedBusinessDate, creditDays);
}
