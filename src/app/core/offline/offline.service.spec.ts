import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { OfflinePack, OfflineSaleRequest, OfflineSaleResponse } from '../api/api.models';
import { OfflineApiService } from '../api/offline-api.service';
import { CurrentUser, Permission } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { ConnectivityService } from './connectivity';
import { OFFLINE_STORE, OfflineService, canSellOffline } from './offline.service';
import { OfflineStore, memoryStore } from './offline-store';

const pack: OfflinePack = {
  outletId: 1,
  outletName: 'The Feathered Nest',
  outletAddress: null,
  outletPhone: null,
  generatedAt: '2026-12-06T08:00:00Z',
  vatRate: 15,
  serviceChargeRate: 10,
  applyServiceChargeToTakeaway: false,
  roundBillToNearestTaka: true,
  maxAgeHours: 72,
  menu: { outletId: 1, generatedAt: '', categories: [] },
};

const cashier: CurrentUser = {
  employeeId: 7,
  fullName: 'Cashier A',
  outletId: 1,
  roleName: 'Cashier',
  permissions: [Permission.OrderCreate, Permission.BillCreate, Permission.PaymentTake],
};

const line = { menuItemId: 5, name: 'Kacchi', nameBn: null, quantity: 2, unitPrice: 350, note: null };

const ok = (req: OfflineSaleRequest): OfflineSaleResponse => ({
  offlineSaleId: 1,
  clientSaleId: req.clientSaleId,
  provisionalNumber: req.provisionalNumber,
  status: req.cancelled ? 'Cancelled' : 'Synced',
  occurredAt: req.occurredAt,
  receivedAt: '',
  syncedAt: new Date().toISOString(),
  cashierName: req.cashierName,
  syncedByName: 'Cashier A',
  orderType: req.orderType,
  tableLabel: req.tableLabel,
  deviceTotal: req.deviceTotal,
  serverTotal: req.deviceTotal,
  cashReceived: req.cashReceived,
  mismatch: false,
  billId: 9,
  invoiceNumber: 'INV-202612-000009',
  orderNumber: 'ORD-1',
  stockShortages: [],
});

describe('OfflineService', () => {
  let store: OfflineStore;
  let user: ReturnType<typeof signal<CurrentUser | null>>;
  let api: { pack: ReturnType<typeof vi.fn>; sync: ReturnType<typeof vi.fn> };

  function create(): { service: OfflineService; connectivity: ConnectivityService } {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: OFFLINE_STORE, useValue: store },
        { provide: OfflineApiService, useValue: api },
        { provide: AuthService, useValue: { user } },
      ],
    });
    return { service: TestBed.inject(OfflineService), connectivity: TestBed.inject(ConnectivityService) };
  }

  async function offlineReady() {
    const ctx = create();
    await ctx.service.loaded;
    ctx.connectivity.set(false);
    await ctx.service.refreshPack();
    return ctx;
  }

  beforeEach(() => {
    localStorage.clear();
    store = memoryStore();
    user = signal<CurrentUser | null>(cashier);
    api = { pack: vi.fn(() => of(pack)), sync: vi.fn((r: OfflineSaleRequest) => of(ok(r))) };
  });

  it('keeps a sale on the device with a provisional number and the receipt totals', async () => {
    const { service } = await offlineReady();
    const sale = await service.record({ orderType: 'DineIn', tableLabel: ' T4 ', note: null, tendered: 1000, lines: [line] });

    expect(sale.provisionalNumber).toMatch(/^OFF-[A-Z2-9]{4}-0001$/);
    expect(sale.totals.total).toBe(886);
    expect(sale.cashReceived).toBe(886);
    expect(sale.tableLabel).toBe('T4');
    expect(service.waiting().length).toBe(1);
    expect(api.sync).not.toHaveBeenCalled();                       // offline: nothing sent
    expect((await store.allSales()).length).toBe(1);               // survives a reload
  });

  it('numbers receipts one after another on this device', async () => {
    const { service } = await offlineReady();
    const a = await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    const b = await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    expect(a.provisionalNumber.endsWith('-0001')).toBe(true);
    expect(b.provisionalNumber.endsWith('-0002')).toBe(true);
  });

  it('refuses a sale when cash is short or the outlet has no VAT rate', async () => {
    const { service } = await offlineReady();
    await expect(service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 500, lines: [line] })).rejects.toThrow(/less than the total/);

    api.pack.mockReturnValue(of({ ...pack, vatRate: null }));
    await service.refreshPack();
    expect(service.blockedReason()).toMatch(/VAT/);
  });

  it('sends waiting sales oldest first when the server is back and stores the official invoice number', async () => {
    const { service, connectivity } = await offlineReady();
    const first = await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });

    connectivity.set(true);
    await service.sync();

    expect(api.sync).toHaveBeenCalledTimes(2);
    expect((api.sync.mock.calls[0][0] as OfflineSaleRequest).clientSaleId).toBe(first.clientSaleId);
    expect(service.waiting().length).toBe(0);
    expect(service.sales().every((s) => s.status === 'synced' && s.invoiceNumber === 'INV-202612-000009')).toBe(true);
  });

  it('stops and keeps the sale waiting when the connection drops again', async () => {
    const { service, connectivity } = await offlineReady();
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    api.sync.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    connectivity.set(true);
    await service.sync();

    expect(api.sync).toHaveBeenCalledTimes(1);
    expect(service.waiting().length).toBe(2);
  });

  it('marks a sale the server refuses as needing a manager and goes on with the next', async () => {
    const { service, connectivity } = await offlineReady();
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    api.sync.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'offline_sale_too_old', message: 'This sale is older than 72 hours.' } })),
    );

    connectivity.set(true);
    await service.sync();

    expect(service.failed().length).toBe(1);
    expect(service.failed()[0].error).toContain('older than 72 hours');
    expect(service.sales().filter((s) => s.status === 'synced').length).toBe(1);
  });

  it('sends a cancelled sale as cancelled', async () => {
    const { service, connectivity } = await offlineReady();
    const sale = await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    await service.cancel(sale.clientSaleId);

    connectivity.set(true);
    await service.sync();
    expect((api.sync.mock.calls[0][0] as OfflineSaleRequest).cancelled).toBe(true);
  });

  it("never sends another outlet's sales", async () => {
    const { service, connectivity } = await offlineReady();
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    user.set({ ...cashier, employeeId: 8, outletId: 2 });

    connectivity.set(true);
    await service.sync();
    expect(api.sync).not.toHaveBeenCalled();
  });

  it('after a reload, a sale caught mid-send is waiting again', async () => {
    await store.putSale({ clientSaleId: 'x', status: 'syncing', occurredAt: '2026-12-06T08:00:00Z' });
    const { service } = create();
    await service.loaded;
    expect(service.waiting()[0].status).toBe('waiting');
  });

  it('forgets the saved menu on sign-out but keeps unsent sales', async () => {
    const { service } = await offlineReady();
    await service.record({ orderType: 'Takeaway', tableLabel: null, note: null, tendered: 805, lines: [line] });
    user.set(null);
    TestBed.tick();
    await Promise.resolve();
    expect(service.pack()).toBeNull();
    expect((await store.allSales()).length).toBe(1);
  });
});

describe('canSellOffline', () => {
  it('lets a cashier with offline selling sell, without order taking', () => {
    expect(canSellOffline([Permission.BillCreate, Permission.PaymentTake, Permission.OfflineSell])).toBe(true);
    expect(canSellOffline([Permission.OrderCreate, Permission.BillCreate, Permission.PaymentTake])).toBe(true);
  });

  it('still needs bills and payments', () => {
    expect(canSellOffline([Permission.OfflineSell, Permission.BillCreate])).toBe(false);
    expect(canSellOffline([Permission.OrderCreate, Permission.SessionManage])).toBe(false);
  });
});
