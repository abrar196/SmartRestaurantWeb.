import { offlineTotals } from './offline-bill';

const pack = { vatRate: 15, serviceChargeRate: 10, applyServiceChargeToTakeaway: false, roundBillToNearestTaka: true };

// Expected values worked out with the API's BillCalculator (decimal, half away from zero).
describe('offlineTotals (same formula as the API BillCalculator)', () => {
  it('dine-in: service charge, VAT on subtotal + service charge, rounded to the taka', () => {
    const t = offlineTotals([{ quantity: 2, unitPrice: 350 }], pack, 'DineIn');
    expect(t).toEqual({ subtotal: 700, serviceChargeRate: 10, serviceCharge: 70, vatRate: 15, vat: 115.5, rounding: 0.5, total: 886 });
  });

  it('takeaway: no service charge unless the outlet turns it on', () => {
    expect(offlineTotals([{ quantity: 2, unitPrice: 350 }], pack, 'Takeaway').total).toBe(805);
    const withSc = offlineTotals([{ quantity: 2, unitPrice: 350 }], { ...pack, applyServiceChargeToTakeaway: true }, 'Takeaway');
    expect(withSc.serviceCharge).toBe(70);
  });

  it('keeps poisha exact with odd prices and decimal rates', () => {
    const t = offlineTotals([{ quantity: 3, unitPrice: 333.33 }], { ...pack, vatRate: 7.5 }, 'Takeaway');
    expect(t.subtotal).toBe(999.99);
    expect(t.vat).toBe(75);          // 74.99925 -> 75.00
    expect(t.rounding).toBe(0.01);   // 1074.99 -> 1075
    expect(t.total).toBe(1075);
  });

  it('rounds a half poisha away from zero and skips taka rounding when the outlet says so', () => {
    const t = offlineTotals([{ quantity: 1, unitPrice: 10.1 }], { ...pack, vatRate: 5, roundBillToNearestTaka: false }, 'Takeaway');
    expect(t.vat).toBe(0.51);        // 0.505 -> 0.51
    expect(t.rounding).toBe(0);
    expect(t.total).toBe(10.61);
  });
});
