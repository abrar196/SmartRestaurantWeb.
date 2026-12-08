import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { Bill, GuestSession } from '../../../core/api/api.models';
import { BillingApiService } from '../../../core/api/billing-api.service';
import { emptyPaymentForm } from '../models/pos-payment.models';
import { PosPaymentService } from './pos-payment.service';

const bill = (patch: Partial<Bill> = {}): Bill =>
  ({ billId: 5, status: 'Open', totalAmount: 1265, balanceDue: 1265, paidAmount: 0, subtotal: 1000, payments: [], lines: [], ...patch }) as Bill;
const session = (openBillId: number | null) => ({ guestSessionId: 9, openBillId }) as GuestSession;

describe('PosPaymentService', () => {
  let svc: PosPaymentService;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    api = {
      createBill: vi.fn(() => of(bill())),
      getBill: vi.fn(() => of(bill())),
      takePayment: vi.fn(() => of({ paymentId: 1, amount: 1265 })),
      applyDiscount: vi.fn(() => of(bill({ discountAmount: 100 }))),
      closeSession: vi.fn(() => of({})),
      listBillsForSession: vi.fn(() => of([])),
    };
    TestBed.configureTestingModule({ providers: [PosPaymentService, { provide: BillingApiService, useValue: api }] });
    svc = TestBed.inject(PosPaymentService);
  });

  it('opens the unpaid bill, or bills the session', () => {
    svc.open(session(5));
    expect(api['getBill']).toHaveBeenCalledWith(5);
    svc.open(session(null));
    expect(api['createBill']).toHaveBeenCalledWith(9);
    expect(svc.bill()?.billId).toBe(5);
  });

  it('reuses the payment key when a payment is retried, and sends wallet TrxIDs', () => {
    svc.open(session(5));
    api['takePayment'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    const form = { ...emptyPaymentForm(500, 'Bkash'), referenceNumber: ' 9ab7 ' };
    svc.pay(form);
    expect(svc.error()).not.toBeNull();
    svc.pay(form);
    const [a, b] = api['takePayment'].mock.calls.map((c) => c[0]);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
    expect(a.referenceNumber).toBe('9ab7');
    expect(a.cardLast4).toBeNull();
  });

  it('uses a new key for a different payment', () => {
    svc.open(session(5));
    svc.pay(emptyPaymentForm(500));
    svc.pay(emptyPaymentForm(765));
    const [a, b] = api['takePayment'].mock.calls.map((c) => c[0]);
    expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
  });

  it('reloads the bill after a payment, so the paid state shows (regression: reload was skipped while busy)', () => {
    svc.open(session(null));
    api['getBill'].mockReturnValueOnce(of(bill({ status: 'Paid', paidAmount: 1265, balanceDue: 0 })));
    svc.pay({ ...emptyPaymentForm(1265, 'Cash'), tendered: 1265 });
    expect(api['getBill']).toHaveBeenCalledWith(5);
    expect(svc.paid()).toBe(true);
    expect(svc.busy()).toBe(false);
  });

  it('shows the paid bill when everything is already billed, so the table can be freed', () => {
    api['createBill'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'nothing_to_bill', message: 'No unbilled items.' } })));
    api['listBillsForSession'] = vi.fn(() => of([{ billId: 3, status: 'Void' }, { billId: 7, status: 'Paid' }]));
    api['getBill'].mockReturnValueOnce(of(bill({ billId: 7, status: 'Paid', balanceDue: 0 })));
    svc.open(session(null));
    expect(api['getBill']).toHaveBeenCalledWith(7);
    expect(svc.paid()).toBe(true);
    expect(svc.error()).toBeNull();
  });

  it('shows the server message when the bill cannot be made', () => {
    api['createBill'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'nothing_to_bill', message: 'There are no unbilled items in this session.' } })),
    );
    svc.open(session(null));
    expect(svc.error()).toContain('no unbilled items');
    expect(svc.bill()).toBeNull();
  });
});
