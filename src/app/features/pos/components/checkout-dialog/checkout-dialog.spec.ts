import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Bill, GuestSession } from '../../../../core/api/api.models';
import { BillingApiService } from '../../../../core/api/billing-api.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { ToastService } from '../../../../shared/ui';
import { PosPaymentService } from '../../services/pos-payment.service';
import { CheckoutDialog } from './checkout-dialog';

const bill = { billId: 5, invoiceNumber: 'INV-5', status: 'Open', subtotal: 760, discountAmount: 0, serviceChargeRate: 10, serviceChargeAmount: 76,
  vatRate: 15, vatAmount: 125.4, roundingAmount: -0.4, totalAmount: 961, paidAmount: 0, balanceDue: 961, lines: [], payments: [] } as unknown as Bill;
const session = (openBillId: number | null) =>
  ({ guestSessionId: 9, openBillId, tables: [{ restaurantTableId: 1, tableNumber: 'T3', assignedAt: '', releasedAt: null }], deliveryApp: null }) as unknown as GuestSession;

describe('CheckoutDialog', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    api = { createBill: vi.fn(() => of(bill)), getBill: vi.fn(() => of(bill)) };
    TestBed.configureTestingModule({
      imports: [CheckoutDialog],
      providers: [
        provideRouter([]),
        PosPaymentService,
        { provide: BillingApiService, useValue: api },
        { provide: AuthService, useValue: { user: signal({}), hasPermission: () => true } },
        { provide: ToastService, useValue: { add: vi.fn() } },
      ],
    });
  });

  async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
    for (let i = 0; i < 5; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  it('bills the session once, not again after each request (regression: effect tracked the busy signal)', async () => {
    const fixture = TestBed.createComponent(CheckoutDialog);
    fixture.componentRef.setInput('session', session(null));
    await settle(fixture);
    expect(api['createBill']).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.form.amount).toBe(961);
  });

  it('opens an existing bill instead of making a new one', async () => {
    const fixture = TestBed.createComponent(CheckoutDialog);
    fixture.componentRef.setInput('session', session(5));
    await settle(fixture);
    expect(api['getBill']).toHaveBeenCalledTimes(1);
    expect(api['createBill']).not.toHaveBeenCalled();
  });
});
