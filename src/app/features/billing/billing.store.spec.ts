import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Bill, TakePaymentRequest } from '../../core/api/api.models';
import { BillingApiService } from '../../core/api/billing-api.service';
import { PosApiService } from '../../core/api/pos-api.service';
import { SoundService } from '../../core/live/sound.service';
import { BillingStore } from './billing.store';
import { ToastService } from '../../shared/ui';

const bill = (patch: Partial<Bill> = {}): Bill => ({
  billId: 7,
  invoiceNumber: 'INV-7',
  guestSessionId: 1,
  status: 'Open',
  hotelName: null,
  outletName: 'Gulshan',
  outletAddress: null,
  bin: null,
  tableNumbers: 'T1',
  subtotal: 1000,
  discountAmount: 0,
  discountReason: null,
  bankOfferName: null,
  serviceChargeRate: 0,
  serviceChargeAmount: 0,
  vatRate: 5,
  vatAmount: 50,
  roundingAmount: 0,
  totalAmount: 1050,
  paidAmount: 0,
  balanceDue: 1050,
  createdAt: '2026-12-04T10:00:00',
  paidAt: null,
  lines: [],
  payments: [],
  ...patch,
});

describe('BillingStore', () => {
  let store: BillingStore;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      getBill: vi.fn(() => of(bill())),
      listBillsForSession: vi.fn(() => of([])),
      listBills: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 })),
      takePayment: vi.fn(() => of({ paymentId: 1, billId: 7, method: 'Cash', status: 'Completed', amount: 1050, paidAt: '' })),
      createBill: vi.fn(() => of(bill())),
      closeSession: vi.fn(() => of({})),
      refund: vi.fn(() => of({})),
    };
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        BillingStore,
        { provide: BillingApiService, useValue: api },
        { provide: PosApiService, useValue: { listSessions: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 })) } },
        { provide: ToastService, useValue: toast },
        { provide: SoundService, useValue: { chime: vi.fn() } },
      ],
    });
    store = TestBed.inject(BillingStore);
    store.openBill(7);
  });

  it('pre-fills the amount with the balance due', () => {
    expect(store.form().amount).toBe(1050);
  });

  it('works out change for cash', () => {
    store.patchForm({ tendered: 1500 });
    expect(store.change()).toBe(450);
  });

  it('refuses an amount above the balance due', () => {
    store.patchForm({ amount: 2000 });
    store.takePayment();
    expect(api['takePayment']).not.toHaveBeenCalled();
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('refuses cash received below the amount', () => {
    store.patchForm({ tendered: 500 });
    store.takePayment();
    expect(api['takePayment']).not.toHaveBeenCalled();
  });

  it('reuses the payment key after a network failure so a retry cannot charge twice', () => {
    api['takePayment'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    store.takePayment();
    store.takePayment();
    const [a, b] = api['takePayment'].mock.calls.map((c) => (c[0] as TakePaymentRequest).idempotencyKey);
    expect(b).toBe(a);
  });

  it('uses a new key when the amount changes', () => {
    api['takePayment'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    store.takePayment();
    store.patchForm({ amount: 500 });
    store.takePayment();
    const [a, b] = api['takePayment'].mock.calls.map((c) => (c[0] as TakePaymentRequest).idempotencyKey);
    expect(b).not.toBe(a);
  });

  it('sends the bKash transaction id and no card fields', () => {
    store.patchForm({ method: 'Bkash', referenceNumber: ' 8N7A6B5C4D ', bankName: 'X', cardLast4: '1234' });
    store.takePayment();
    const req = api['takePayment'].mock.calls[0][0] as TakePaymentRequest;
    expect(req.method).toBe('Bkash');
    expect(req.referenceNumber).toBe('8N7A6B5C4D');
    expect(req.bankName).toBeNull();
    expect(req.cardLast4).toBeNull();
  });

  it('can pay only open or part-paid bills with a balance', () => {
    expect(store.canPay()).toBe(true);
    api['getBill'].mockReturnValueOnce(of(bill({ status: 'Paid', paidAmount: 1050, balanceDue: 0 })));
    store.openBill(7);
    expect(store.canPay()).toBe(false);
  });

  describe('refunds', () => {
    const payment = { paymentId: 3, billId: 7, method: 'Cash', status: 'Completed', amount: 1050, paidAt: '' } as never;
    const keys = () => api['refund'].mock.calls.map((c) => c[3] as string);

    it('reuses the refund key after a network failure so a retry cannot refund twice', () => {
      api['refund'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      store.refund(payment, 200, 'Cold food');
      store.refund(payment, 200, 'Cold food');
      const [a, b] = keys();
      expect(b).toBe(a);
    });

    it('uses a new key for a different amount', () => {
      api['refund'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      store.refund(payment, 200, 'Cold food');
      store.refund(payment, 150, 'Cold food');
      const [a, b] = keys();
      expect(b).not.toBe(a);
    });

    it('uses a new key for the next refund after one succeeds', () => {
      store.refund(payment, 200, 'Cold food');
      store.refund(payment, 200, 'Cold food');
      const [a, b] = keys();
      expect(b).not.toBe(a);
    });
  });
});
