import { DeliveryAppsApiService } from '../../../core/api/delivery-apps-api.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CreateOrderRequest, GuestPendingOrder, GuestSession, MenuItem, Order } from '../../../core/api/api.models';
import { PosApiService } from '../../../core/api/pos-api.service';
import { PosStore, appPrice, sessionLabel } from './pos.store';
import { ToastService } from '../../../shared/ui';

const item = (id: number, price = 100, orderable = true): MenuItem => ({
  menuItemId: id,
  menuCategoryId: 1,
  kitchenStationId: 1,
  itemCode: `I${id}`,
  name: `Item ${id}`,
  nameBn: null,
  description: null,
  price,
  prepMinutes: 10,
  imageUrl: null,
  isOrderableNow: orderable,
  unavailableReason: orderable ? null : 'Sold out',
});

const session = (id: number, tableNumbers: string[] = ['T1']): GuestSession => ({
  guestSessionId: id,
  reservationId: null,
  guestCount: 2,
  status: 'Active',
  seatedAt: '2026-12-04T10:00:00Z',
  closedAt: null,
  specialRequest: null,
  tables: tableNumbers.map((n, i) => ({ restaurantTableId: i + 1, tableNumber: n, assignedAt: '', releasedAt: null })),
  waiters: [],
  orderCount: 0,
  openBillId: null,
});

const order = (id: number, status: Order['status'] = 'Draft'): Order => ({
  restaurantOrderId: id,
  orderNumber: `ORD-${id}`,
  guestSessionId: 1,
  orderType: 'DineIn',
  source: 'Waiter',
  status,
  specialInstruction: null,
  createdAt: '',
  submittedAt: null,
  subtotal: 0,
  delivery: null,
  lines: [],
});

describe('PosStore', () => {
  let store: PosStore;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      getFloor: vi.fn(() => of({ outletId: 1, sections: [] })),
      getMenu: vi.fn(() => of({ outletId: 1, generatedAt: '', categories: [] })),
      listSessions: vi.fn(() => of({ items: [session(1), session(2, [])], page: 1, pageSize: 100, totalCount: 2, totalPages: 1 })),
      listOrdersForSession: vi.fn(() => of([])),
      createOrder: vi.fn(() => of(order(10))),
      submitOrder: vi.fn(() => of(order(10, 'Submitted'))),
      openSession: vi.fn(),
      listGuestPending: vi.fn(() => of([] as GuestPendingOrder[])),
    };
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        PosStore,
        { provide: PosApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: DeliveryAppsApiService, useValue: { status: () => of({ enabled: false, platforms: [] }) } },
      ],
    });
    store = TestBed.inject(PosStore);
    store.load();
  });

  it('separates table sessions from takeaway sessions', () => {
    expect(store.tablelessSessions().map((s) => s.guestSessionId)).toEqual([2]);
  });

  it('defaults to dine-in for a table and takeaway for a table-less session', () => {
    store.selectSession(1);
    expect(store.orderType()).toBe('DineIn');
    store.selectSession(2);
    expect(store.orderType()).toBe('Takeaway');
  });

  it('merges repeated taps on the same plain item and totals the cart', () => {
    store.selectSession(1);
    store.addToCart(item(1, 120));
    store.addToCart(item(1, 120));
    store.addToCart(item(2, 50));
    expect(store.cart().length).toBe(2);
    expect(store.cartCount()).toBe(3);
    expect(store.cartTotal()).toBe(290);
  });

  it('ignores items that cannot be ordered now', () => {
    store.selectSession(1);
    store.addToCart(item(3, 100, false));
    expect(store.cart().length).toBe(0);
  });

  it('removes a line when its quantity reaches zero', () => {
    store.selectSession(1);
    store.addToCart(item(1));
    store.updateCartLine(store.cart()[0].uid, { quantity: 0 });
    expect(store.cart().length).toBe(0);
  });

  it('creates the order, sends it with the chosen priority and clears the cart', () => {
    store.selectSession(1);
    store.addToCart(item(1));
    store.cart.update((l) => [{ ...l[0], allergy: 'peanuts' }]);
    store.priority.set('Rush');
    store.sendOrder();

    const req = api['createOrder'].mock.calls[0][0] as CreateOrderRequest;
    expect(req.guestSessionId).toBe(1);
    expect(req.orderType).toBe('DineIn');
    expect(req.idempotencyKey).toMatch(/[0-9a-f-]{36}/);
    expect(req.lines[0].modifiers).toEqual([{ modifierText: 'peanuts', isAllergy: true }]);
    expect(api['submitOrder']).toHaveBeenCalledWith(10, 'Rush');
    expect(store.cart().length).toBe(0);
    expect(store.priority()).toBe('Normal');
  });

  it('reuses the idempotency key when create fails, so a retry cannot duplicate the order', () => {
    api['createOrder'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    store.selectSession(1);
    store.addToCart(item(1));
    store.sendOrder();
    store.sendOrder();
    const [first, second] = api['createOrder'].mock.calls.map((c) => (c[0] as CreateOrderRequest).idempotencyKey);
    expect(second).toBe(first);
  });

  it('uses a new key after the cart is changed', () => {
    api['createOrder'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    store.selectSession(1);
    store.addToCart(item(1));
    store.sendOrder();
    store.addToCart(item(2));
    store.sendOrder();
    const [first, second] = api['createOrder'].mock.calls.map((c) => (c[0] as CreateOrderRequest).idempotencyKey);
    expect(second).not.toBe(first);
  });

  it('clears the cart and explains when the order was saved but sending failed', () => {
    api['submitOrder'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'out_of_stock', message: 'Not enough stock.' } })),
    );
    store.selectSession(1);
    store.addToCart(item(1));
    store.sendOrder();
    expect(store.cart().length).toBe(0);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: expect.stringContaining('ORD-10 was saved but not sent') }));
  });

  const pending = (orderId: number, sessionId: number): GuestPendingOrder => ({
    restaurantOrderId: orderId,
    orderNumber: `ORD-${orderId}`,
    guestSessionId: sessionId,
    tableNumbers: ['T1'],
    itemCount: 2,
    total: 700,
    createdAt: '',
  });

  it('counts guest QR orders waiting per session for the table badge', () => {
    api['listGuestPending'].mockReturnValueOnce(of([pending(20, 1), pending(21, 1), pending(22, 2)]));
    store.load();
    expect(store.guestPendingBySession().get(1)).toBe(2);
    expect(store.guestPendingBySession().get(2)).toBe(1);
    expect(store.guestPendingBySession().get(3)).toBeUndefined();
  });

  it('announces only guest orders that are new since the last refresh', () => {
    api['listGuestPending'].mockReturnValueOnce(of([pending(20, 1)]));
    store.load();                                   // first load: no announcement
    expect(toast.add).not.toHaveBeenCalled();

    api['listGuestPending'].mockReturnValueOnce(of([pending(20, 1), pending(21, 1)]));
    store.refresh();
    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'New order from a guest phone', detail: expect.stringContaining('Table T1') }));
  });

  it('keeps working when the guest order list cannot be loaded', () => {
    api['listGuestPending'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    store.load();
    expect(store.loadError()).toBeNull();
    expect(store.guestPending()).toEqual([]);
  });

  it('requires name, phone and address for delivery', () => {
    store.selectSession(2);
    store.orderType.set('Delivery');
    store.addToCart(item(1));
    store.sendOrder();
    expect(api['createOrder']).not.toHaveBeenCalled();
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });
  describe('delivery-app orders', () => {
    const app = { deliveryAppOrderId: 7, platformName: 'Foodpanda', platformOrderCode: 'x7k2', customerName: null, priceMarkupPercent: 10, roundPricesToWholeTaka: false, pickedUpAt: null };

    it('prices items like the server: markup to poisha, or to the whole taka', () => {
      expect(appPrice(350, app)).toBe(385);
      expect(appPrice(285, app)).toBe(313.5);
      expect(appPrice(285, { ...app, roundPricesToWholeTaka: true })).toBe(314);
      expect(appPrice(99.99, { ...app, priceMarkupPercent: 12.5 })).toBe(112.49);
    });

    it('labels the ticket with the app and its order number', () => {
      expect(sessionLabel({ ...session(5, []), deliveryApp: app })).toBe('Foodpanda #x7k2');
      expect(sessionLabel(session(6, []))).toBe('Takeaway #6');
    });

    it('adds items at the app price and marks the order as from a delivery app', () => {
      api['listSessions'].mockReturnValue(of({ items: [{ ...session(3, []), deliveryApp: app }], page: 1, pageSize: 100, totalCount: 1, totalPages: 1 }));
      store.load();
      store.selectSession(3);
      expect(store.source()).toBe('DeliveryApp');
      store.addToCart(item(1, 350));
      expect(store.cart()[0].unitPrice).toBe(385);
    });
  });
});
