import { DeliveryAppsApiService } from '../../../core/api/delivery-apps-api.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { EMPTY, of, throwError } from 'rxjs';
import { CreateOrderRequest, GuestPendingOrder, GuestSession, MenuItem, ModifierGroup, Order } from '../../../core/api/api.models';
import { PosApiService } from '../../../core/api/pos-api.service';
import { LiveHubService } from '../../../core/live/live-hub.service';
import { OfflineService } from '../../../core/offline/offline.service';
import { PosCartStore } from './pos-cart.store';
import { PosOrderStore } from './pos-order.store';
import { appPrice } from '../utils/pos-calculation.utils';
import { sessionLabel } from '../utils/session.utils';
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

describe('PosOrderStore', () => {
  let store: PosOrderStore;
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
        PosOrderStore,
        PosCartStore,
        { provide: PosApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: DeliveryAppsApiService, useValue: { status: () => of({ enabled: false, platforms: [] }) } },
        { provide: LiveHubService, useValue: { on: () => EMPTY } },
        { provide: OfflineService, useValue: { pack: () => null } },
      ],
    });
    store = TestBed.inject(PosOrderStore);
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

  describe('menu first', () => {
    /** The server's list of open tickets after the change (the store reloads it after every save). */
    const withSessions = (...items: GuestSession[]) =>
      api['listSessions'].mockReturnValue(of({ items, page: 1, pageSize: 100, totalCount: items.length, totalPages: 1 }));

    it('lets dishes be added before any table or ticket is chosen', () => {
      expect(store.selectedSession()).toBeNull();
      expect(store.addToCart(item(1))).toBe(true);
      expect(store.addToCart(item(1))).toBe(true);
      expect(store.countInCart(1)).toBe(2);
    });

    it('asks for a table before sending a dine-in order, and shows the tables', () => {
      store.orderType.set('DineIn');
      store.addToCart(item(1));
      expect(store.needsTable()).toBe(true);
      expect(store.canSend()).toBe(false);
      store.sendOrder();
      expect(api['createOrder']).not.toHaveBeenCalled();
      expect(store.view()).toBe('tables');
    });

    it('opens a takeaway ticket when a new takeaway order is sent', () => {
      api['openSession'].mockReturnValueOnce(of(session(7, [])));
      withSessions(session(1), session(2, []), session(7, []));
      store.orderType.set('Takeaway');
      store.addToCart(item(1));
      expect(store.canSend()).toBe(true);
      store.sendOrder();
      expect(api['openSession']).toHaveBeenCalledWith({ guestCount: 1, tableIds: [] });
      const req = api['createOrder'].mock.calls[0][0] as CreateOrderRequest;
      expect(req.guestSessionId).toBe(7);
      expect(req.orderType).toBe('Takeaway');
      expect(store.selectedSessionId()).toBe(7);
      expect(store.cart().length).toBe(0);
    });

    it('keeps the tapped items when a table is then picked or seated', () => {
      store.addToCart(item(1));
      store.selectSession(1);
      expect(store.cart().length).toBe(1);
      expect(store.view()).toBe('menu');

      api['openSession'].mockReturnValueOnce(of(session(8, ['T8'])));
      withSessions(session(1), session(2, []), session(8, ['T8']));
      store.newOrder();
      store.openSession([8], 2);
      expect(store.selectedSessionId()).toBe(8);
      expect(store.cart().length).toBe(1);
    });

    it('starts a new order without a ticket', () => {
      store.selectSession(2);
      store.newOrder();
      expect(store.selectedSession()).toBeNull();
      expect(store.orders()).toEqual([]);
    });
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

  describe('menu options', () => {
    const sized = (): MenuItem => {
      const groups: ModifierGroup[] = [
        {
          menuModifierGroupId: 1, name: 'Size', nameBn: null, minSelect: 1, maxSelect: 1, sortOrder: 0, isActive: true,
          options: [
            { menuModifierOptionId: 10, name: 'Regular', nameBn: null, extraPrice: 0, isDefault: true, sortOrder: 0, isActive: true },
            { menuModifierOptionId: 11, name: 'Large', nameBn: null, extraPrice: 80, isDefault: false, sortOrder: 1, isActive: true },
          ],
        },
        {
          menuModifierGroupId: 2, name: 'Add-ons', nameBn: null, minSelect: 0, maxSelect: 2, sortOrder: 1, isActive: true,
          options: [
            { menuModifierOptionId: 20, name: 'Egg', nameBn: null, extraPrice: 30, isDefault: false, sortOrder: 0, isActive: true },
            { menuModifierOptionId: 21, name: 'Cheese', nameBn: null, extraPrice: 50, isDefault: false, sortOrder: 1, isActive: true },
          ],
        },
      ];
      return { ...item(5, 300), modifierGroups: groups };
    };

    it('asks for a choice only on dishes that have options', () => {
      expect(store.needsChoice(sized())).toBe(true);
      expect(store.needsChoice(item(1))).toBe(false);
    });

    it('uses the default size when added without a choice', () => {
      store.selectSession(1);
      store.addToCart(sized());
      expect(store.cart()[0].options.map((o) => o.name)).toEqual(['Regular']);
      expect(store.cart()[0].unitPrice).toBe(300);
    });

    it('prices the options and keeps different choices on separate lines', () => {
      store.selectSession(1);
      store.addToCart(sized(), [11, 21, 20]);
      store.addToCart(sized(), [20, 11, 21]);
      store.addToCart(sized(), [10]);
      expect(store.cart().length).toBe(2);
      expect(store.cart()[0].quantity).toBe(2);
      expect(store.cart()[0].unitPrice).toBe(460);
      expect(store.cart()[0].options.map((o) => o.name)).toEqual(['Large', 'Egg', 'Cheese']);
      expect(store.cartTotal()).toBe(460 * 2 + 300);
    });

    it('refuses a choice the server would refuse', () => {
      store.selectSession(1);
      expect(store.addToCart(sized(), [10, 11])).toBe(false);
      expect(store.addToCart(sized(), [])).toBe(false);
      expect(store.cart().length).toBe(0);
    });

    it('sends the chosen option ids with the order', () => {
      store.selectSession(1);
      store.addToCart(sized(), [11, 20]);
      store.sendOrder();
      const req = api['createOrder'].mock.calls[0][0] as CreateOrderRequest;
      expect(req.lines[0].modifierOptionIds).toEqual([11, 20]);
    });

    it('marks up each paid option on an app order, like the server', () => {
      const app = { deliveryAppOrderId: 7, platformName: 'Foodpanda', platformOrderCode: 'x', customerName: null, priceMarkupPercent: 10, roundPricesToWholeTaka: false, pickedUpAt: null };
      api['listSessions'].mockReturnValue(of({ items: [{ ...session(3, []), deliveryApp: app }], page: 1, pageSize: 100, totalCount: 1, totalPages: 1 }));
      store.load();
      store.selectSession(3);
      store.addToCart(sized(), [11]);
      expect(store.cart()[0].unitPrice).toBe(330 + 88);
    });
  });
});
