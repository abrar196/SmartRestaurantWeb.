import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, catchError, finalize, tap } from 'rxjs';
import { BRAND } from '../../core/brand';
import { GuestApiService, GuestMenu, GuestMenuItem, GuestOrderStatus, GuestRequestType } from '../../core/api/guest-api.service';
import { toApiError } from '../../core/http/api-error';
import { createPoller } from '../../core/live/poller';
import { GuestLang, TextKey, digits, stageInfo, tr } from './guest-i18n';

interface CartLine {
  item: GuestMenuItem;
  quantity: number;
  note: string;
}

const LANG_KEY = 'srm.guest.lang';
const ORDERS_POLL_MS = 15_000;
const MENU_POLL_MS = 60_000;
const money = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/**
 * Public table QR page (/t/:token): the guest browses the menu, sends an order to the waiter, follows its progress,
 * and can call a waiter or ask for the bill. No login; the API decides prices and whether ordering is open.
 */
@Component({
  selector: 'app-guest-page',
  imports: [FormsModule],
  templateUrl: './guest-page.html',
  styleUrls: ['./guest-page.scss', './guest-page-sheet.scss'],
})
export class GuestPage {
  private readonly api = inject(GuestApiService);
  protected readonly brand = BRAND;
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  readonly lang = signal<GuestLang>(localStorage.getItem(LANG_KEY) === 'bn' ? 'bn' : 'en');
  readonly menu = signal<GuestMenu | null>(null);
  readonly orders = signal<GuestOrderStatus[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly badLink = signal(false);

  readonly tab = signal<'menu' | 'orders'>('menu');
  readonly activeCategory = signal<number | null>(null);
  readonly search = signal('');
  readonly cart = signal<CartLine[]>([]);
  readonly orderNote = signal('');
  readonly cartOpen = signal(false);
  readonly sending = signal(false);
  readonly notice = signal<{ text: string; kind: 'ok' | 'error' } | null>(null);
  readonly requestBusy = signal<GuestRequestType | null>(null);
  /** Kept across retries of the same cart, so a resend after a timeout never creates a second order. */
  private idempotencyKey: string | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly canOrder = computed(() => this.menu()?.canOrder ?? false);
  readonly cartCount = computed(() => this.cart().reduce((n, l) => n + l.quantity, 0));
  readonly cartTotal = computed(() => this.cart().reduce((n, l) => n + l.quantity * l.item.price, 0));
  readonly openOrders = computed(() => this.orders().filter((o) => o.stage !== 'Served' && o.stage !== 'Cancelled').length);

  /** Categories filtered by the search box (matches English or Bangla names). */
  readonly categories = computed(() => {
    const m = this.menu();
    if (!m) return [];
    const q = this.search().trim().toLowerCase();
    if (!q) return m.categories;
    return m.categories
      .map((c) => ({ ...c, items: c.items.filter((i) => i.name.toLowerCase().includes(q) || (i.nameBn ?? '').includes(q)) }))
      .filter((c) => c.items.length > 0);
  });

  readonly menuPoller = createPoller(() => this.loadMenu$(), MENU_POLL_MS);
  readonly ordersPoller = createPoller(
    () =>
      this.menu()?.isSeated
        ? this.api.orders(this.token).pipe(
            tap((o) => this.orders.set(o)),
            catchError(() => EMPTY),
          )
        : EMPTY,
    ORDERS_POLL_MS,
  );

  // ----- text helpers used by the template -----
  t(key: TextKey): string {
    return tr(key, this.lang());
  }

  name(x: { name: string; nameBn: string | null }): string {
    return this.lang() === 'bn' && x.nameBn ? x.nameBn : x.name;
  }

  otherName(x: { name: string; nameBn: string | null }): string | null {
    if (!x.nameBn) return null;
    return this.lang() === 'bn' ? x.name : x.nameBn;
  }

  taka(value: number): string {
    return digits(`৳${money.format(value)}`, this.lang());
  }

  num(value: number): string {
    return digits(String(value), this.lang());
  }

  stage(o: GuestOrderStatus) {
    return stageInfo(o.stage, this.lang());
  }

  setLang(lang: GuestLang): void {
    this.lang.set(lang);
    localStorage.setItem(LANG_KEY, lang);
  }

  // ----- loading -----
  private loadMenu$() {
    return this.api.menu(this.token).pipe(
      tap((m) => {
        this.menu.set(m);
        this.loadError.set(null);
        if (this.activeCategory() === null && m.categories.length) this.activeCategory.set(m.categories[0].menuCategoryId);
        if (m.isSeated && !this.orders().length) this.ordersPoller.refresh();
      }),
      catchError((err) => {
        const e = toApiError(err);
        if (e.status === 404) this.badLink.set(true);
        else if (!this.menu()) this.loadError.set(e.message);
        return EMPTY;
      }),
    );
  }

  retry(): void {
    this.menuPoller.refresh();
  }

  // ----- menu navigation -----
  goToCategory(id: number): void {
    this.activeCategory.set(id);
    document.getElementById('cat-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ----- cart -----
  quantityOf(item: GuestMenuItem): number {
    return this.cart().find((l) => l.item.menuItemId === item.menuItemId)?.quantity ?? 0;
  }

  add(item: GuestMenuItem): void {
    if (!item.isOrderableNow || !this.canOrder()) return;
    this.idempotencyKey = null;
    this.cart.update((lines) => {
      const line = lines.find((l) => l.item.menuItemId === item.menuItemId);
      if (line) return lines.map((l) => (l === line ? { ...l, quantity: Math.min(l.quantity + 1, 20) } : l));
      return [...lines, { item, quantity: 1, note: '' }];
    });
  }

  change(item: GuestMenuItem, delta: number): void {
    this.idempotencyKey = null;
    this.cart.update((lines) =>
      lines
        .map((l) => (l.item.menuItemId === item.menuItemId ? { ...l, quantity: Math.min(20, l.quantity + delta) } : l))
        .filter((l) => l.quantity > 0),
    );
    if (this.cart().length === 0) this.cartOpen.set(false);
  }

  setNote(line: CartLine, note: string): void {
    this.idempotencyKey = null;
    this.cart.update((lines) => lines.map((l) => (l === line ? { ...l, note } : l)));
  }

  send(): void {
    if (this.sending() || this.cart().length === 0) return;
    this.idempotencyKey ??= crypto.randomUUID();
    this.sending.set(true);
    this.api
      .placeOrder(this.token, {
        idempotencyKey: this.idempotencyKey,
        note: this.orderNote().trim() || null,
        lines: this.cart().map((l) => ({ menuItemId: l.item.menuItemId, quantity: l.quantity, note: l.note.trim() || null })),
      })
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (orders) => {
          this.orders.set(orders);
          this.cart.set([]);
          this.orderNote.set('');
          this.idempotencyKey = null;
          this.cartOpen.set(false);
          this.tab.set('orders');
          this.flash(this.t('sent'), 'ok');
        },
        error: (err) => {
          this.flash(toApiError(err).message, 'error');
          this.menuPoller.refresh(); // an item may have become unavailable, or the table was closed
        },
      });
  }

  // ----- call waiter / bill -----
  ask(type: GuestRequestType): void {
    if (this.requestBusy()) return;
    this.requestBusy.set(type);
    this.api
      .request(this.token, type)
      .pipe(finalize(() => this.requestBusy.set(null)))
      .subscribe({
        next: () => this.flash(this.t(type === 'Bill' ? 'billComing' : 'waiterComing'), 'ok'),
        error: (err) => this.flash(toApiError(err).message, 'error'),
      });
  }

  private flash(text: string, kind: 'ok' | 'error'): void {
    this.notice.set({ text, kind });
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(null), kind === 'ok' ? 4000 : 7000);
  }
}
