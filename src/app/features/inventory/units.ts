import { IngredientUnit } from '../../core/api/api.models';

const SHORT: Record<IngredientUnit, string> = {
  Kilogram: 'kg', Gram: 'g', Litre: 'L', Millilitre: 'ml', Piece: 'pc', Dozen: 'dozen', Hali: 'hali', Packet: 'pkt', Bunch: 'bunch',
};

/** Unit names for pickers; Hali is a Bangladesh count of 4. */
export const UNIT_LABEL: Record<IngredientUnit, string> = {
  Kilogram: 'Kilogram (kg)', Gram: 'Gram (g)', Litre: 'Litre (L)', Millilitre: 'Millilitre (ml)', Piece: 'Piece',
  Dozen: 'Dozen (12)', Hali: 'Hali (4 pcs)', Packet: 'Packet', Bunch: 'Bunch (আঁটি)',
};

export function unitShort(u: IngredientUnit): string {
  return SHORT[u] ?? u;
}

/** Whole-count units take whole numbers in the UI; weights and volumes take 3 decimals. */
export function unitDecimals(u: IngredientUnit): number {
  return u === 'Kilogram' || u === 'Litre' ? 3 : u === 'Gram' || u === 'Millilitre' ? 1 : 2;
}

/** 12.5 kg, 3 hali, 0.25 L — no trailing zeros. */
export function formatQty(q: number, u: IngredientUnit): string {
  const n = Math.round(q * 1000) / 1000;
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ${unitShort(u)}`;
}

/** Fill level for a bar: 100% = twice the reorder level (or on-hand if no reorder level). */
export function stockFill(onHand: number, reorder: number): number {
  if (onHand <= 0) return 0;
  if (reorder <= 0) return 100;
  return Math.min(100, (onHand / (reorder * 2)) * 100);
}
