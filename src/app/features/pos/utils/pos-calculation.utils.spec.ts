import { ModifierGroup } from '../../../core/api/api.models';
import {
  appPrice,
  cartCount,
  cartSubtotal,
  defaultSelection,
  estimateBill,
  selectionProblem,
  toggleOption,
  unitPrice,
  visibleGroups,
} from './pos-calculation.utils';

const size: ModifierGroup = {
  menuModifierGroupId: 1, name: 'Size', nameBn: null, minSelect: 1, maxSelect: 1, sortOrder: 0, isActive: true,
  options: [
    { menuModifierOptionId: 11, name: 'Large', nameBn: null, extraPrice: 80, isDefault: false, sortOrder: 1, isActive: true },
    { menuModifierOptionId: 10, name: 'Regular', nameBn: null, extraPrice: 0, isDefault: true, sortOrder: 0, isActive: true },
    { menuModifierOptionId: 12, name: 'Family', nameBn: null, extraPrice: 200, isDefault: false, sortOrder: 2, isActive: false },
  ],
};
const addons: ModifierGroup = {
  menuModifierGroupId: 2, name: 'Add-ons', nameBn: null, minSelect: 0, maxSelect: 2, sortOrder: 1, isActive: true,
  options: [
    { menuModifierOptionId: 20, name: 'Egg', nameBn: null, extraPrice: 30, isDefault: false, sortOrder: 0, isActive: true },
    { menuModifierOptionId: 21, name: 'Cheese', nameBn: null, extraPrice: 50, isDefault: false, sortOrder: 1, isActive: true },
    { menuModifierOptionId: 22, name: 'Chicken', nameBn: null, extraPrice: 90, isDefault: false, sortOrder: 2, isActive: true },
  ],
};
const pack = { vatRate: 15, serviceChargeRate: 10, applyServiceChargeToTakeaway: false, roundBillToNearestTaka: false };

describe('pos calculations', () => {
  it('sums the cart in poisha, so 0.1 + 0.2 stays exact', () => {
    const lines = [{ unitPrice: 0.1, quantity: 1 }, { unitPrice: 0.2, quantity: 1 }, { unitPrice: 99.99, quantity: 3 }];
    expect(cartSubtotal(lines)).toBe(300.27);
    expect(cartCount(lines)).toBe(5);
  });

  it('adds options to the dish price, marking up each part on an app order', () => {
    expect(unitPrice(300, [{ extraPrice: 80 }, { extraPrice: 30 }], null)).toBe(410);
    const app = { priceMarkupPercent: 10, roundPricesToWholeTaka: true };
    // 285 -> 313.5 -> 314, 45 -> 49.5 -> 50 (rounded separately, like the server)
    expect(unitPrice(285, [{ extraPrice: 45 }], app)).toBe(364);
    expect(appPrice(99.99, { priceMarkupPercent: 12.5, roundPricesToWholeTaka: false })).toBe(112.49);
  });

  it('estimates VAT and service charge with the server formula', () => {
    const lines = [{ unitPrice: 500, quantity: 2 }];
    const dineIn = estimateBill(lines, pack, 'DineIn')!;
    expect(dineIn.serviceCharge).toBe(100);
    expect(dineIn.vat).toBe(165); // (1000 + 100) x 15%
    expect(dineIn.total).toBe(1265);

    const takeaway = estimateBill(lines, pack, 'Takeaway')!;
    expect(takeaway.serviceCharge).toBe(0);
    expect(estimateBill(lines, pack, 'Delivery')!.serviceCharge).toBe(0);
    expect(estimateBill(lines, { ...pack, applyServiceChargeToTakeaway: true }, 'Delivery')!.serviceCharge).toBe(100);
  });

  it('shows no estimate when the outlet rates are not known on this device', () => {
    expect(estimateBill([{ unitPrice: 1, quantity: 1 }], null, 'DineIn')).toBeNull();
    expect(estimateBill([{ unitPrice: 1, quantity: 1 }], { ...pack, vatRate: null }, 'DineIn')).toBeNull();
  });

  it('hides inactive options and sorts by display order', () => {
    const [g] = visibleGroups([size]);
    expect(g.options.map((o) => o.name)).toEqual(['Regular', 'Large']);
    expect(visibleGroups(undefined)).toEqual([]);
  });

  it('pre-selects the default of required groups only', () => {
    expect(defaultSelection([size, addons])).toEqual([10]);
  });

  it('swaps a single choice and caps a multiple choice at its maximum', () => {
    expect(toggleOption(size, [10], 11)).toEqual([11]);
    expect(toggleOption(size, [11], 11)).toEqual([11]); // required: cannot be emptied
    expect(toggleOption(addons, [10, 20], 21)).toEqual([10, 20, 21]);
    expect(toggleOption(addons, [10, 20, 21], 22)).toEqual([10, 20, 21]); // max 2
    expect(toggleOption(addons, [10, 20, 21], 20)).toEqual([10, 21]);
  });

  it('explains what is missing or too much', () => {
    expect(selectionProblem([size, addons], [10, 20])).toBeNull();
    expect(selectionProblem([size], [])).toBe('Choose a Size.');
    expect(selectionProblem([size], [10, 11])).toBe('Choose only one Size.');
    expect(selectionProblem([addons], [20, 21, 22])).toBe('Choose at most 2 for Add-ons.');
  });
});
