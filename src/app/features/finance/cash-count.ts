/** Bangladesh notes and coins in circulation, largest first. */
export const BDT_DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export type CashCount = Record<number, number>;

/** Round to paisa the same way the API stores money (2 decimals). */
export function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

export function countTotal(count: CashCount): number {
  return BDT_DENOMINATIONS.reduce((s, d) => s + d * Math.max(0, Math.floor(count[d] ?? 0)), 0);
}

/** Same formula as DailyCloseService: opening + cash sales − cash refunds − cash expenses − cash paid to suppliers from the till. */
export function expectedCash(opening: number, cashSales: number, cashRefunds: number, cashExpenses: number, cashSupplierPayments = 0): number {
  return roundMoney(opening + cashSales - cashRefunds - cashExpenses - cashSupplierPayments);
}

export type VarianceKind = 'balanced' | 'short' | 'over';

export function varianceOf(counted: number, expected: number): { amount: number; kind: VarianceKind } {
  const amount = roundMoney(counted - expected);
  return { amount, kind: amount === 0 ? 'balanced' : amount < 0 ? 'short' : 'over' };
}
