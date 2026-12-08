import { MenuItem } from '../../../core/api/api.models';
import { PosCartStore } from './pos-cart.store';

const dish = (id: number, price = 100, orderable = true): MenuItem => ({
  menuItemId: id, menuCategoryId: 1, kitchenStationId: 1, itemCode: `I${id}`, name: `Dish ${id}`, nameBn: null, description: null,
  price, prepMinutes: 10, imageUrl: null, isOrderableNow: orderable, unavailableReason: orderable ? null : 'Sold out',
});

describe('PosCartStore', () => {
  let cart: PosCartStore;
  beforeEach(() => (cart = new PosCartStore()));

  it('adds, merges and totals', () => {
    expect(cart.add(dish(1, 120), undefined, null)).toBeNull();
    cart.add(dish(1, 120), undefined, null);
    cart.add(dish(2, 50), undefined, null);
    expect(cart.lines().length).toBe(2);
    expect(cart.count()).toBe(3);
    expect(cart.subtotal()).toBe(290);
  });

  it('says why a dish cannot be added', () => {
    expect(cart.add(dish(3, 100, false), undefined, null)).toBe('Sold out');
    expect(cart.isEmpty()).toBe(true);
  });

  it('caps the quantity and removes a line at zero', () => {
    cart.add(dish(1), undefined, null);
    const uid = cart.lines()[0].uid;
    cart.update(uid, { quantity: 500 });
    expect(cart.lines()[0].quantity).toBe(100);
    cart.update(uid, { quantity: 0 });
    expect(cart.isEmpty()).toBe(true);
  });

  it('keeps the order key until the cart changes', () => {
    cart.add(dish(1), undefined, null);
    const first = cart.orderKey();
    expect(cart.orderKey()).toBe(first);
    cart.add(dish(2), undefined, null);
    expect(cart.orderKey()).not.toBe(first);
  });
});
