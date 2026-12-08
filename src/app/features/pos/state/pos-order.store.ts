import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, finalize, forkJoin, of, switchMap, tap } from 'rxjs';
import {
  CreateOrderRequest,
  DeliveryAppsStatus,
  DeliveryInfoRequest,
  Floor,
  GuestPendingOrder,
  GuestSession,
  Menu,
  MenuItem,
  Order,
  OrderLine,
  OrderSource,
  OrderType,
  OpenDeliveryAppOrderRequest,
  TicketPriority,
} from '../../../core/api/api.models';
import { DeliveryAppsApiService } from '../../../core/api/delivery-apps-api.service';
import { PosApiService } from '../../../core/api/pos-api.service';
import { toApiError } from '../../../core/http/api-error';
import { createPoller } from '../../../core/live/poller';
import { SoundService } from '../../../core/live/sound.service';
import { OfflineService } from '../../../core/offline/offline.service';
import { ToastService } from '../../../shared/ui';
import { CartLine, EMPTY_DELIVERY } from '../models/pos.models';
import { PosKitchenService } from '../services/pos-kitchen.service';
import { estimateBill, ticketPrice, visibleGroups } from '../utils/pos-calculation.utils';
import { deliveryProblem } from '../utils/pos-validation.utils';
import { PosCartStore } from './pos-cart.store';
import { activeTables } from '../utils/session.utils';

/** Fallback refresh; live hints from the server (PosKitchenService) usually refresh sooner. */
const POLL_MS = 10_000;

/** What the main area of the POS shows. The order panel is always beside it. */
export type PosView = 'menu' | 'tables' | 'orders';

/**
 * State for one POS screen. Provided by the Pos page, so it lives as long as the page.
 * The server is the source of truth: after every change the affected data is reloaded from the API.
 *
 * Menu first: dishes can be added before a table or ticket exists. A takeaway or delivery ticket is opened when the
 * order is sent; a dine-in order needs a table, which is seated from the Tables view (the items stay in the cart).
 */
@Injectable()
export class PosOrderStore {
  private readonly api = inject(PosApiService);
  private readonly toast = inject(ToastService);
  private readonly sound = inject(SoundService);
  private readonly appsApi = inject(DeliveryAppsApiService);
  private readonly offline = inject(OfflineService);
  /** The new items; this store turns them into an order. */
  readonly cartStore = inject(PosCartStore);

  // ----- Server data -----
  readonly floor = signal<Floor | null>(null);
  readonly menu = signal<Menu | null>(null);
  readonly sessions = signal<GuestSession[]>([]);
  readonly orders = signal<Order[]>([]);
  /** Guest QR orders waiting for a waiter (from the table QR page). */
  readonly guestPending = signal<GuestPendingOrder[]>([]);
  /** Foodpanda / Pathao: whether app orders are switched on in Settings, and the active apps. */
  readonly apps = signal<DeliveryAppsStatus>({ enabled: false, platforms: [] });
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  /** True while a change is being saved; buttons are disabled to avoid double submits. */
  readonly busy = signal(false);

  // ----- Selection & new order -----
  readonly view = signal<PosView>('menu');
  readonly selectedSessionId = signal<number | null>(null);
  readonly cart = this.cartStore.lines;
  readonly orderType = signal<OrderType>('DineIn');
  readonly source = signal<OrderSource>('Waiter');
  readonly priority = signal<TicketPriority>('Normal');
  readonly orderNote = signal('');
  readonly delivery = signal<DeliveryInfoRequest>({ ...EMPTY_DELIVERY });

  readonly selectedSession = computed(() => this.sessions().find((s) => s.guestSessionId === this.selectedSessionId()) ?? null);
  /** The app (Foodpanda, Pathao) when the selected ticket is an app order: its prices are marked up. */
  readonly selectedApp = computed(() => this.selectedSession()?.deliveryApp ?? null);

  /** Active sessions without a table: takeaway, delivery, phone orders. */
  readonly tablelessSessions = computed(() => this.sessions().filter((s) => activeTables(s).length === 0));

  readonly cartTotal = this.cartStore.subtotal;
  readonly cartCount = this.cartStore.count;
  /** VAT and service charge on the new items, from the outlet's saved rates; null when the rates are not known here. */
  readonly cartEstimate = computed(() => estimateBill(this.cart(), this.offline.pack(), this.orderType()));

  /** Sessions open now, and orders on this outlet's floor still being worked on (for the header). */
  readonly activeOrderCount = computed(() => this.sessions().reduce((sum, s) => sum + s.orderCount, 0));

  /** Number of guest QR orders waiting, per guest session: drives the phone badge on tables. */
  readonly guestPendingBySession = computed(() => {
    const map = new Map<number, number>();
    for (const g of this.guestPending()) map.set(g.guestSessionId, (map.get(g.guestSessionId) ?? 0) + 1);
    return map;
  });

  /** All tables on the floor, and how many are in use (for the Tables tab). */
  readonly tableCounts = computed(() => {
    const tables = (this.floor()?.sections ?? []).filter((s) => s.isActive).flatMap((s) => s.tables);
    return { total: tables.length, occupied: tables.filter((t) => t.status === 'Occupied').length };
  });

  /** Sessions open now: occupied tables, takeaways and app orders (for the Orders tab). */
  readonly openSessionCount = computed(() => this.sessions().length);

  /** Without a ticket, a dine-in order still needs a table before it can be sent. */
  readonly needsTable = computed(() => this.selectedSession() === null && this.orderType() === 'DineIn');
  readonly canSend = computed(() => this.cart().length > 0 && !this.needsTable() && !this.busy());

  /** How many of this dish are in the cart (shown on its tile). */
  countInCart(menuItemId: number): number {
    return this.cart().reduce((n, l) => (l.menuItemId === menuItemId ? n + l.quantity : n), 0);
  }

  /** Orders not yet sent to the kitchen (create succeeded, submit failed or not pressed). */
  readonly hasDraftOrders = computed(() => this.orders().some((o) => o.status === 'Draft'));

  /** Keeps floor, sessions and orders live; paused while the tab is hidden or a change is being saved. */
  readonly poller = createPoller(() => (this.busy() || this.loading() ? EMPTY : this.refresh$()), POLL_MS);

  constructor() {
    // Push hints from the server: something changed on this outlet, reload now instead of waiting for the poll.
    inject(PosKitchenService)
      .changes()
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (!this.loading()) this.poller.refresh();
      });
  }

  // ----- Loading -----
  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    forkJoin({
      floor: this.api.getFloor(),
      menu: this.api.getMenu(),
      sessions: this.api.listSessions(),
      guest: this.api.listGuestPending().pipe(catchError(() => of([] as GuestPendingOrder[]))),
      apps: this.appsApi.status().pipe(catchError(() => of<DeliveryAppsStatus>({ enabled: false, platforms: [] }))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ floor, menu, sessions, guest, apps }) => {
          // A restaurant without tables starts on takeaway; otherwise dine-in.
          if (this.selectedSessionId() === null) this.orderType.set(defaultType(floor));
          this.apps.set(apps);
          this.floor.set(floor);
          this.menu.set(menu);
          this.sessions.set(sessions.items);
          this.guestPending.set(guest);
        },
        error: (err) => this.loadError.set(toApiError(err).message),
      });
  }

  /** Reload floor, sessions and the selected session's orders. Menu changes rarely, so it is loaded once. */
  refresh(): void {
    this.refresh$().subscribe({ error: () => {} });
  }

  private refresh$(): Observable<unknown> {
    const id = this.selectedSessionId();
    return forkJoin({
      floor: this.api.getFloor(),
      sessions: this.api.listSessions(),
      orders: id === null ? of(null) : this.api.listOrdersForSession(id).pipe(catchError(() => of(null))),
      guest: this.api.listGuestPending().pipe(catchError(() => of(null))),
    }).pipe(
      tap(({ floor, sessions, orders, guest }) => {
        this.floor.set(floor);
        this.sessions.set(sessions.items);
        if (guest) this.setGuestPending(guest);
        const current = this.selectedSessionId();
        if (current !== null && !sessions.items.some((s) => s.guestSessionId === current)) {
          // The session was closed elsewhere (bill paid, cancelled).
          this.selectedSessionId.set(null);
          this.orders.set([]);
        } else if (orders && current === id) {
          this.setOrders(orders);
        }
      }),
    );
  }

  private reloadOrders(): void {
    const id = this.selectedSessionId();
    if (id === null) return;
    this.api.listOrdersForSession(id).subscribe({
      next: (orders) => {
        if (this.selectedSessionId() === id) this.setOrders(orders);
      },
      error: () => {},
    });
  }

  /** Stores orders and announces any that just became Ready, so the waiter can pick them up. */
  private setOrders(orders: Order[]): void {
    const before = new Map(this.orders().map((o) => [o.restaurantOrderId, o.status]));
    const nowReady = orders.filter((o) => o.status === 'Ready' && before.has(o.restaurantOrderId) && before.get(o.restaurantOrderId) !== 'Ready');
    this.orders.set(orders);
    if (nowReady.length) {
      this.sound.chime('ok');
      for (const o of nowReady) {
        this.toast.add({ severity: 'success', summary: 'Ready to serve', detail: `Order ${o.orderNumber} is ready.`, life: 5000 });
      }
    }
  }

  /** Stores waiting guest orders and announces new ones with a chime, so staff notice them away from the screen. */
  private setGuestPending(list: GuestPendingOrder[]): void {
    const known = new Set(this.guestPending().map((g) => g.restaurantOrderId));
    const fresh = list.filter((g) => !known.has(g.restaurantOrderId));
    this.guestPending.set(list);
    if (fresh.length) {
      this.sound.chime('new');
      for (const g of fresh) {
        const where = g.tableNumbers.length ? `Table ${g.tableNumbers.join(', ')}` : 'A guest';
        this.toast.add({
          severity: 'info',
          summary: 'New order from a guest phone',
          detail: `${where}: ${g.itemCount} item(s). Open the table, check it and press Send to kitchen.`,
          life: 8000,
        });
      }
    }
  }

  // ----- Session selection -----
  /**
   * Shows a table or ticket and its orders. Items already tapped stay in the cart and are added to it, except when
   * moving to or from a delivery-app ticket: app prices differ, so those items must be added again.
   */
  selectSession(id: number): void {
    this.view.set('menu');
    if (this.selectedSessionId() === id) return;
    const session = this.sessions().find((s) => s.guestSessionId === id);
    const priceChanges = (session?.deliveryApp?.deliveryAppOrderId ?? null) !== (this.selectedApp()?.deliveryAppOrderId ?? null);
    if (this.cart().length > 0 && priceChanges) {
      if (!confirm('This ticket has different prices. Remove the items not sent yet?')) return;
      this.resetNewOrder();
    }
    this.selectedSessionId.set(id);
    this.orders.set([]);
    this.orderType.set(session && activeTables(session).length > 0 ? 'DineIn' : 'Takeaway');
    this.source.set(session?.deliveryApp ? 'DeliveryApp' : session && activeTables(session).length > 0 ? 'Waiter' : 'WalkIn');
    this.reloadOrders();
  }

  /**
   * Starts a new order with no ticket yet (menu first). Items not sent yet are kept unless the old ticket had
   * different (app) prices.
   */
  newOrder(): void {
    if (this.cart().length > 0 && this.selectedApp() && !confirm('Remove the items not sent yet?')) return;
    if (this.selectedApp()) this.resetNewOrder();
    this.selectedSessionId.set(null);
    this.orders.set([]);
    this.orderType.set(defaultType(this.floor()));
    this.source.set('Waiter');
    this.view.set('menu');
  }

  /** Seats guests at a table (or opens a table-less ticket) and selects it. Items already tapped are kept. */
  openSession(tableIds: number[], guestCount: number, onOpened?: () => void): void {
    this.run(this.api.openSession({ guestCount, tableIds }), (session) => {
      this.sessions.update((list) => [...list, session]);
      this.selectSession(session.guestSessionId);
      onOpened?.();
    });
  }

  /** Opens a Foodpanda / Pathao ticket. The same app order number cannot be entered twice (the server refuses it). */
  openAppOrder(request: OpenDeliveryAppOrderRequest, onOpened?: () => void): void {
    if (this.cart().length > 0 && !confirm('Discard the items not sent yet?')) return;
    this.run(this.appsApi.openOrder(request), (session) => {
      this.sessions.update((list) => [...list, session]);
      this.cart.set([]);
      this.selectSession(session.guestSessionId);
      onOpened?.();
    });
  }

  /** Records that the app's rider took the food. */
  markPickedUp(): void {
    const app = this.selectedApp();
    if (!app || app.pickedUpAt) return;
    this.run(this.appsApi.pickedUp(app.deliveryAppOrderId), () => this.success(`${app.platformName} #${app.platformOrderCode} picked up.`));
  }

  /** Price shown and added for an item on the selected ticket: the app's price on an app order, else the menu price. */
  priceFor(menuPrice: number): number {
    return ticketPrice(menuPrice, this.selectedApp());
  }

  /** True when tapping the dish should open the option picker instead of adding it straight away. */
  needsChoice(item: MenuItem): boolean {
    return visibleGroups(item.modifierGroups).length > 0;
  }

  // ----- Cart -----
  /**
   * Adds one of the dish. optionIds = the options picked in the customizer; when left out, each required group gets
   * its default (what the server would do too). Refuses a choice the server would refuse.
   */
  addToCart(item: MenuItem, optionIds?: readonly number[]): boolean {
    if (!item.isOrderableNow) return false;
    const problem = this.cartStore.add(item, optionIds, this.selectedApp());
    if (problem) this.error(problem);
    return problem === null;
  }

  updateCartLine(uid: string, patch: Partial<CartLine>): void {
    this.cartStore.update(uid, patch);
  }

  removeCartLine(uid: string): void {
    this.cartStore.remove(uid);
  }

  resetNewOrder(): void {
    this.cartStore.clear();
    this.orderNote.set('');
    this.priority.set('Normal');
    this.delivery.set({ ...EMPTY_DELIVERY });
  }

  // ----- Send to kitchen -----
  /**
   * Creates the order from the cart, then sends it to the kitchen. With no ticket selected, a takeaway or delivery
   * ticket is opened first; a dine-in order asks for a table instead.
   */
  sendOrder(): void {
    const session = this.selectedSession();
    const cart = this.cart();
    if (cart.length === 0 || this.busy()) return;
    if (!session && this.orderType() === 'DineIn') {
      this.error('Choose a table for this dine-in order, or switch to Takeaway.');
      this.view.set('tables');
      return;
    }

    const type = this.orderType();
    if (type === 'Delivery') {
      const problem = deliveryProblem(this.delivery());
      if (problem) {
        this.error(problem);
        return;
      }
    }

    const request: CreateOrderRequest = {
      guestSessionId: session?.guestSessionId ?? 0,
      orderType: type,
      source: this.source(),
      idempotencyKey: this.cartStore.orderKey(),
      specialInstruction: this.orderNote().trim() || null,
      delivery: type === 'Delivery' ? trimDelivery(this.delivery()) : null,
      lines: cart.map((l) => ({
        menuItemId: l.menuItemId,
        quantity: l.quantity,
        courseNumber: 1,
        spiceLevel: l.spiceLevel,
        specialInstruction: l.note.trim() || null,
        modifiers: l.allergy.trim() ? [{ modifierText: l.allergy.trim(), isAllergy: true }] : [],
        modifierOptionIds: l.options.map((o) => o.menuModifierOptionId),
      })),
    };

    const priority = this.priority();
    let created: Order | null = null;
    this.busy.set(true);
    // Menu first: open the takeaway/delivery ticket now. It stays selected, so a failed send can be retried on it.
    const ticket$: Observable<GuestSession> = session
      ? of(session)
      : this.api.openSession({ guestCount: 1, tableIds: [] }).pipe(
          tap((opened) => {
            this.sessions.update((list) => [...list, opened]);
            this.selectedSessionId.set(opened.guestSessionId);
          }),
        );
    ticket$
      .pipe(
        switchMap((ticket) => this.api.createOrder({ ...request, guestSessionId: ticket.guestSessionId })),
        switchMap((order) => {
          created = order;
          // The order exists now; never reuse this key for different items.
          this.resetNewOrder();
          return this.api.submitOrder(order.restaurantOrderId, priority);
        }),
        finalize(() => {
          this.busy.set(false);
          this.refresh();
        }),
      )
      .subscribe({
        next: (order) => this.success(`Order ${order.orderNumber} sent to the kitchen.`),
        error: (err) => {
          const e = toApiError(err);
          if (created) {
            this.error(`Order ${created.orderNumber} was saved but not sent: ${e.message} Press "Send" on the order to try again.`);
          } else {
            this.error(e.message);
          }
        },
      });
  }

  /** Sends an order that was created but not yet sent (or new items added to it). */
  sendDraft(order: Order): void {
    this.run(this.api.submitOrder(order.restaurantOrderId, this.priority()), (o) =>
      this.success(`Order ${o.orderNumber} sent to the kitchen.`),
    );
  }

  // ----- Changes to existing orders -----
  changeQuantity(order: Order, line: OrderLine, quantity: number): void {
    if (quantity < 1 || quantity > 100 || quantity === line.quantity) return;
    this.run(this.api.changeQuantity(order.restaurantOrderId, line.orderLineId, quantity));
  }

  voidLine(order: Order, line: OrderLine, reason: string): void {
    this.run(this.api.voidLine(order.restaurantOrderId, line.orderLineId, reason), () =>
      this.success(`${line.itemName} removed.`),
    );
  }

  cancelOrder(order: Order, reason: string): void {
    this.run(this.api.cancelOrder(order.restaurantOrderId, reason), () => this.success(`Order ${order.orderNumber} cancelled.`));
  }

  serveOrder(order: Order): void {
    this.run(this.api.serveOrder(order.restaurantOrderId), () => this.success(`Order ${order.orderNumber} served.`));
  }

  // ----- Helpers -----
  private run<T>(call: Observable<T>, onSuccess?: (value: T) => void, onError?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.refresh();
        }),
      )
      .subscribe({
        next: (v) => onSuccess?.(v),
        error: (err) => {
          this.error(toApiError(err).message);
          onError?.();
        },
      });
  }

  private success(detail: string): void {
    this.toast.add({ severity: 'success', summary: 'Done', detail, life: 3000 });
  }

  private error(detail: string): void {
    this.toast.add({ severity: 'error', summary: 'Could not complete', detail, life: 6000 });
  }
}

/** Dine-in when the outlet has tables, otherwise takeaway. */
function defaultType(floor: Floor | null): OrderType {
  return (floor?.sections ?? []).some((s) => s.isActive && s.tables.length > 0) ? 'DineIn' : 'Takeaway';
}

function trimDelivery(d: DeliveryInfoRequest): DeliveryInfoRequest {
  return {
    contactName: d.contactName.trim(),
    contactPhone: d.contactPhone.trim(),
    deliveryAddress: d.deliveryAddress.trim(),
    area: d.area?.trim() || null,
    landmark: d.landmark?.trim() || null,
    isCashOnDelivery: d.isCashOnDelivery,
  };
}
