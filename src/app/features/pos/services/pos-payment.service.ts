import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, finalize } from 'rxjs';
import { Bill, GuestSession, Payment } from '../../../core/api/api.models';
import { BillingApiService } from '../../../core/api/billing-api.service';
import { toApiError } from '../../../core/http/api-error';
import { DiscountRequest, PaymentForm } from '../models/pos-payment.models';
import { isWallet } from '../utils/pos-validation.utils';

/**
 * Checkout from the POS: the session's bill, a discount, the payment, closing the table. Uses the same billing API
 * as the Bills page, so the server does all the money: totals, VAT, discount limits, duplicate TrxIDs.
 * Provided by the POS page; one bill is open at a time.
 */
@Injectable()
export class PosPaymentService {
  private readonly billing = inject(BillingApiService);

  readonly bill = signal<Bill | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly paid = computed(() => this.bill()?.status === 'Paid');

  /** Kept for one payment; reused when a timed-out "Pay" is pressed again, so the guest is never charged twice. */
  private paymentKey: string | null = null;
  private paymentKeyFor = '';

  /** Opens the session's unpaid bill, or bills everything sent so far. */
  open(session: GuestSession, done?: (bill: Bill) => void): void {
    this.bill.set(null);
    const call = session.openBillId ? this.billing.getBill(session.openBillId) : this.billing.createBill(session.guestSessionId);
    this.run(call, (b) => {
      this.bill.set(b);
      done?.(b);
    });
  }

  reload(): void {
    const b = this.bill();
    if (b) this.run(this.billing.getBill(b.billId), (nb) => this.bill.set(nb));
  }

  applyDiscount(d: DiscountRequest, done?: () => void): void {
    const b = this.bill();
    if (!b) return;
    this.run(this.billing.applyDiscount(b.billId, { percent: d.percent, amount: d.amount, reason: d.reason.trim() }), (nb) => {
      this.bill.set(nb);
      done?.();
    });
  }

  removeDiscount(): void {
    const b = this.bill();
    if (b) this.run(this.billing.removeDiscount(b.billId), (nb) => this.bill.set(nb));
  }

  pay(form: PaymentForm, done?: (payment: Payment) => void): void {
    const b = this.bill();
    if (!b || !form.amount) return;
    const fingerprint = `${b.billId}|${form.method}|${form.amount}|${form.referenceNumber.trim()}`;
    if (this.paymentKey === null || this.paymentKeyFor !== fingerprint) {
      this.paymentKey = crypto.randomUUID();
      this.paymentKeyFor = fingerprint;
    }
    this.run(
      this.billing.takePayment({
        billId: b.billId,
        method: form.method,
        amount: form.amount,
        idempotencyKey: this.paymentKey,
        referenceNumber: isWallet(form.method) || form.method === 'Card' ? form.referenceNumber.trim() || null : null,
        bankName: form.method === 'Card' ? form.bankName.trim() || null : null,
        cardLast4: form.method === 'Card' ? form.cardLast4.trim() || null : null,
      }),
      (p) => {
        this.paymentKey = null;
        done?.(p);
        this.reload();
      },
    );
  }

  /** Frees the table once everything is billed and paid (the server checks). */
  closeSession(guestSessionId: number, done?: () => void): void {
    this.run(this.billing.closeSession(guestSessionId), () => {
      this.bill.set(null);
      done?.();
    });
  }

  reset(): void {
    this.bill.set(null);
    this.error.set(null);
    this.paymentKey = null;
  }

  private run<T>(call: Observable<T>, next: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({ next, error: (err) => this.error.set(toApiError(err).message) });
  }
}
