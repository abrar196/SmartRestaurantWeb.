import { PurchaseOrder } from '../../core/api/api.models';
import { lineTotal, needsTrxId, paymentDueDate, purchaseUnits, receivedPercent } from './purchasing-rules';

describe('purchasing rules', () => {
  it('offers only units the API can convert', () => {
    expect(purchaseUnits('Piece')).toEqual(['Piece', 'Dozen', 'Hali']);
    expect(purchaseUnits('Kilogram')).toEqual(['Kilogram', 'Gram']);
    expect(purchaseUnits('Bunch')).toEqual(['Bunch']);
  });

  it('requires a TrxID for wallets and online only', () => {
    expect(needsTrxId('Bkash')).toBe(true);
    expect(needsTrxId('Cash')).toBe(false);
    expect(needsTrxId('Card')).toBe(false);
  });

  it('computes line totals to the paisa', () => {
    expect(lineTotal(2.5, 85.5)).toBe(213.75);
    expect(lineTotal(null, 10)).toBe(0);
  });

  it('measures how much has arrived', () => {
    const po = { lines: [{ quantity: 10, receivedQuantity: 5 }, { quantity: 10, receivedQuantity: 10 }] } as PurchaseOrder;
    expect(receivedPercent(po)).toBe(75);
  });

  it('works out when payment is due', () => {
    expect(paymentDueDate('2026-12-01', 7, 500)).toBe('2026-12-08');
    expect(paymentDueDate('2026-12-01', 7, 0)).toBeNull();
    expect(paymentDueDate(null, 7, 500)).toBeNull();
  });
});
