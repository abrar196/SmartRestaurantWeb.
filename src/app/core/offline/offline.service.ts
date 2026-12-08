import { Injectable, InjectionToken, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OfflinePack, OfflineSaleRequest } from '../api/api.models';
import { OfflineApiService } from '../api/offline-api.service';
import { Permission } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { toApiError } from '../http/api-error';
import { isNetworkFailure } from '../http/network';
import { ConnectivityService } from './connectivity';
import { OfflineTotals, offlineTotals } from './offline-bill';
import { OfflineStore, createOfflineStore } from './offline-store';

export const OFFLINE_STORE = new InjectionToken<OfflineStore>('OFFLINE_STORE', { providedIn: 'root', factory: createOfflineStore });

export type LocalSaleStatus = 'waiting' | 'syncing' | 'synced' | 'failed';

export interface LocalSaleLine {
  menuItemId: number;
  name: string;
  nameBn: string | null;
  quantity: number;
  unitPrice: number;
  note: string | null;
}

/** An offline sale as kept on this device until (and a few days after) it reaches the server. */
export interface LocalSale {
  clientSaleId: string;
  provisionalNumber: string;
  deviceId: string;
  occurredAt: string;
  outletId: number;
  cashierName: string;
  orderType: 'Takeaway' | 'DineIn';
  tableLabel: string | null;
  note: string | null;
  lines: LocalSaleLine[];
  totals: OfflineTotals;
  /** Cash kept for the sale (the total); tendered is what the customer handed over. */
  cashReceived: number;
  tendered: number;
  cancelled: boolean;
  status: LocalSaleStatus;
  error: string | null;
  invoiceNumber: string | null;
  serverTotal: number | null;
  mismatch: boolean;
  syncedAt: string | null;
}

export interface NewOfflineSale {
  orderType: 'Takeaway' | 'DineIn';
  tableLabel: string | null;
  note: string | null;
  lines: LocalSaleLine[];
  tendered: number;
}

const PACK_KEY = 'pack';
const DEVICE_KEY = 'srm.offline.device';
const COUNTER_KEY = 'srm.offline.counter';
const TICK_MS = 15_000;
const PACK_REFRESH_MS = 5 * 60_000;
const KEEP_SYNCED_MS = 3 * 24 * 3600_000;

/**
 * Offline sales need bills and payments, plus order.create or offline.sell (the API's rule: offline.sell lets a cashier
 * sell offline without being allowed to take table orders online).
 */
export function canSellOffline(permissions: readonly string[]): boolean {
  return (permissions.includes(Permission.OrderCreate) || permissions.includes(Permission.OfflineSell))
    && permissions.includes(Permission.BillCreate) && permissions.includes(Permission.PaymentTake);
}

/**
 * Offline billing on this device (docs/implementation-plans/OFFLINE_BILLING_PLAN.md in the API repo).
 * - Keeps the offline pack (menu, prices, rates) fresh while online.
 * - Records cash sales made while the API cannot be reached, in device storage, with a provisional receipt number.
 * - Sends them to the API one at a time, oldest first, as soon as it is reachable; repeats are safe (ClientSaleId).
 * Nothing about money is trusted by the server: it recomputes prices and tax and issues the official invoice number.
 */
@Injectable({ providedIn: 'root' })
export class OfflineService {
  private readonly api = inject(OfflineApiService);
  private readonly auth = inject(AuthService);
  private readonly connectivity = inject(ConnectivityService);
  private readonly store = inject(OFFLINE_STORE);

  private readonly _pack = signal<OfflinePack | null>(null);
  private readonly _sales = signal<LocalSale[]>([]);
  private readonly _syncing = signal(false);
  private packFetchedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  readonly loaded: Promise<void>;

  readonly pack = this._pack.asReadonly();
  readonly syncing = this._syncing.asReadonly();
  readonly reachable = this.connectivity.reachable;
  /** Newest first. */
  readonly sales = computed(() => [...this._sales()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
  readonly waiting = computed(() => this._sales().filter((s) => s.status === 'waiting' || s.status === 'syncing'));
  readonly failed = computed(() => this._sales().filter((s) => s.status === 'failed'));

  /** Why this device cannot sell offline right now (null = it can). */
  readonly blockedReason = computed<string | null>(() => {
    const user = this.auth.user();
    if (!user) return 'Sign in first.';
    if (!canSellOffline(user.permissions)) return 'Your role cannot sell offline. It needs bills and payments, and offline selling or order taking.';
    const pack = this._pack();
    if (!pack || pack.outletId !== user.outletId) return 'This device has no saved menu yet. Open the POS once while online.';
    if (pack.vatRate === null || pack.serviceChargeRate === null) return 'VAT and service charge are not set in Settings, so bills cannot be made.';
    return null;
  });

  constructor() {
    this.loaded = this.load();

    // Back online: send waiting sales and refresh the pack at once.
    effect(() => {
      if (this.connectivity.reachable()) untracked(() => void this.tick());
    });
    // Signed out: forget the pack (menu and rates). Sales stay until they have synced: they are money.
    effect(() => {
      if (!this.auth.user()) untracked(() => this.clearPack());
    });
  }

  /** Starts the background loop (called once at app start). */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    void this.tick();
  }

  // ----- recording -----

  /** Saves a finished offline sale on the device and tries to send it. Returns the stored sale (for printing). */
  async record(input: NewOfflineSale): Promise<LocalSale> {
    const reason = this.blockedReason();
    if (reason) throw new Error(reason);
    if (input.lines.length === 0) throw new Error('Add at least one item.');
    const pack = this._pack()!;
    const user = this.auth.user()!;
    const totals = offlineTotals(input.lines, pack, input.orderType);
    if (input.tendered < totals.total) throw new Error('The cash received is less than the total.');

    const sale: LocalSale = {
      clientSaleId: crypto.randomUUID(),
      provisionalNumber: this.nextProvisionalNumber(),
      deviceId: this.deviceId(),
      occurredAt: new Date().toISOString(),
      outletId: user.outletId,
      cashierName: user.fullName,
      orderType: input.orderType,
      tableLabel: input.orderType === 'DineIn' ? input.tableLabel?.trim() || null : null,
      note: input.note?.trim() || null,
      lines: input.lines.map((l) => ({ ...l, note: l.note?.trim() || null })),
      totals,
      cashReceived: totals.total,
      tendered: input.tendered,
      cancelled: false,
      status: 'waiting',
      error: null,
      invoiceNumber: null,
      serverTotal: null,
      mismatch: false,
      syncedAt: null,
    };
    await this.save(sale);
    void this.sync();
    return sale;
  }

  /** Cancels a sale that has not reached the server: it is still sent, marked cancelled, so its receipt number is accounted for. */
  async cancel(clientSaleId: string): Promise<void> {
    const sale = this.find(clientSaleId);
    if (!sale || sale.status === 'synced' || sale.status === 'syncing') return;
    await this.save({ ...sale, cancelled: true, status: 'waiting', error: null });
    void this.sync();
  }

  async retry(clientSaleId: string): Promise<void> {
    const sale = this.find(clientSaleId);
    if (!sale || sale.status !== 'failed') return;
    await this.save({ ...sale, status: 'waiting', error: null });
    void this.sync();
  }

  /** Removes a failed sale from this device after a manager has entered it by hand. */
  async discard(clientSaleId: string): Promise<void> {
    const sale = this.find(clientSaleId);
    if (!sale || sale.status !== 'failed') return;
    await this.store.deleteSale(clientSaleId);
    this._sales.update((list) => list.filter((s) => s.clientSaleId !== clientSaleId));
  }

  // ----- background work -----

  async tick(): Promise<void> {
    await this.loaded;
    const user = this.auth.user();
    // The pack also gives waiters the POS bill estimate, so anyone who takes orders keeps it fresh.
    if (!user || !(user.permissions.includes(Permission.OrderCreate) || user.permissions.includes(Permission.OfflineSell))) return;
    if (!this.connectivity.reachable() || Date.now() - this.packFetchedAt > PACK_REFRESH_MS) await this.refreshPack();
    if (this.connectivity.reachable()) await this.sync();
  }

  async refreshPack(): Promise<void> {
    try {
      const pack = await firstValueFrom(this.api.pack());
      this.packFetchedAt = Date.now();
      this._pack.set(pack);
      await this.store.set(PACK_KEY, pack);
    } catch {
      // offline or not allowed: keep the saved pack
    }
  }

  /** Sends waiting sales of the signed-in user's outlet, oldest first, one at a time. */
  async sync(): Promise<void> {
    await this.loaded;
    if (this._syncing() || !this.connectivity.reachable()) return;
    const user = this.auth.user();
    if (!user || !canSellOffline(user.permissions)) return;

    this._syncing.set(true);
    try {
      const queue = this._sales()
        .filter((s) => s.status === 'waiting' && s.outletId === user.outletId)
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
      for (const sale of queue) {
        if (!(await this.syncOne(sale))) break;
      }
      await this.purgeOld();
    } finally {
      this._syncing.set(false);
    }
  }

  /** false = stop the queue (no connection, server error, signed out); true = go on with the next sale. */
  private async syncOne(sale: LocalSale): Promise<boolean> {
    this.patch(sale.clientSaleId, { status: 'syncing' });
    try {
      const r = await firstValueFrom(this.api.sync(toRequest(sale)));
      if (r.status === 'Processing') {
        await this.save({ ...sale, status: 'waiting' });   // another attempt is finishing it; check again later
        return false;
      }
      await this.save({
        ...sale,
        status: 'synced',
        error: null,
        invoiceNumber: r.invoiceNumber,
        serverTotal: r.serverTotal,
        mismatch: r.mismatch,
        syncedAt: r.syncedAt ?? new Date().toISOString(),
      });
      return true;
    } catch (err) {
      const e = toApiError(err);
      if (isNetworkFailure(err) || e.status === 401 || e.status === 403 || e.status === 429 || e.status >= 500) {
        await this.save({ ...sale, status: 'waiting', error: e.status === 403 ? e.message : null });
        return false;
      }
      // The server said no to this sale (too old, unknown item...): keep it for a manager, go on with the others.
      await this.save({ ...sale, status: 'failed', error: e.message });
      return true;
    }
  }

  // ----- helpers -----

  private async load(): Promise<void> {
    try {
      const [pack, sales] = await Promise.all([this.store.get<OfflinePack>(PACK_KEY), this.store.allSales<LocalSale>()]);
      if (pack && this.auth.user()) this._pack.set(pack);
      // A sale caught mid-send when the page closed goes back to waiting (the server makes a repeat safe).
      this._sales.set(sales.map((s) => (s.status === 'syncing' ? { ...s, status: 'waiting' } : s)));
    } catch {
      // storage unavailable: offline sales cannot be kept on this device
    }
  }

  private async purgeOld(): Promise<void> {
    const cutoff = Date.now() - KEEP_SYNCED_MS;
    for (const s of this._sales().filter((x) => x.status === 'synced' && x.syncedAt && Date.parse(x.syncedAt) < cutoff)) {
      await this.store.deleteSale(s.clientSaleId);
    }
    this._sales.update((list) => list.filter((x) => !(x.status === 'synced' && x.syncedAt && Date.parse(x.syncedAt) < cutoff)));
  }

  private async clearPack(): Promise<void> {
    this._pack.set(null);
    this.packFetchedAt = 0;
    try {
      await this.store.remove(PACK_KEY);
    } catch {
      /* nothing saved */
    }
  }

  private find(id: string): LocalSale | undefined {
    return this._sales().find((s) => s.clientSaleId === id);
  }

  private patch(id: string, change: Partial<LocalSale>): void {
    this._sales.update((list) => list.map((s) => (s.clientSaleId === id ? { ...s, ...change } : s)));
  }

  private async save(sale: LocalSale): Promise<void> {
    await this.store.putSale(sale);
    this._sales.update((list) => [...list.filter((s) => s.clientSaleId !== sale.clientSaleId), sale]);
  }

  /** Short random id for this device, printed on provisional receipts (OFF-K7Q2-0007). */
  deviceId(): string {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => chars[b % chars.length]).join('');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }

  private nextProvisionalNumber(): string {
    const n = (Number(localStorage.getItem(COUNTER_KEY)) || 0) + 1;
    localStorage.setItem(COUNTER_KEY, String(n));
    return `OFF-${this.deviceId()}-${String(n).padStart(4, '0')}`;
  }
}

function toRequest(s: LocalSale): OfflineSaleRequest {
  return {
    clientSaleId: s.clientSaleId,
    deviceId: s.deviceId,
    provisionalNumber: s.provisionalNumber,
    occurredAt: s.occurredAt,
    orderType: s.orderType,
    tableLabel: s.tableLabel,
    cashierName: s.cashierName,
    note: s.note,
    lines: s.lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity, unitPrice: l.unitPrice, note: l.note })),
    deviceTotal: s.totals.total,
    cashReceived: s.cashReceived,
    cancelled: s.cancelled,
  };
}
