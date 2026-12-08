import { RetryKey } from '../../core/http/retry-key';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { Bill, BillSummary, GuestSession, Payment, PaymentMethod } from '../../core/api/api.models';
import { BillingApiService } from '../../core/api/billing-api.service';
import { PosApiService } from '../../core/api/pos-api.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { SoundService } from '../../core/live/sound.service';
import { ToastService } from '../../shared/ui';

export interface PaymentForm {
  method: PaymentMethod;
  amount: number | null;
  /** Cash only: what the guest handed over, to work out change. */
  tendered: number | null;
  referenceNumber: string;
  bankName: string;
  cardLast4: string;
  roomNumber: string;
}

export const WALLETS: PaymentMethod[] = ['Bkash', 'Nagad', 'Rocket', 'Upay', 'OnlineGateway'];

/** State for the Bills & payments page. The server is the source of truth: every change reloads the bill. */
@Injectable()
export class BillingStore {
  private readonly billing = inject(BillingApiService);
  private readonly pos = inject(PosApiService);
  private readonly toast = inject(ToastService);
  private readonly sound = inject(SoundService);
  private readonly clock = inject(ClockService);

  // ----- Lists -----
  readonly sessions = signal<GuestSession[]>([]);
  readonly todayBills = signal<BillSummary[]>([]);
  readonly loaded = signal(false);

  // ----- Selection -----
  readonly selectedSessionId = signal<number | null>(null);
  readonly sessionBills = signal<BillSummary[]>([]);
  readonly bill = signal<Bill | null>(null);
  readonly busy = signal(false);

  // ----- Payment form -----
  readonly form = signal<PaymentForm>(emptyForm());
  private paymentKey: string | null = null;
  /** Key of the refund being tried, kept for a retry of the very same refund (same payment, amount and reason). */
  private readonly refundKey = new RetryKey();

  readonly selectedSession = computed(() => this.sessions().find((s) => s.guestSessionId === this.selectedSessionId()) ?? null);
  readonly canPay = computed(() => {
    const b = this.bill();
    return !!b && (b.status === 'Open' || b.status === 'PartiallyPaid') && b.balanceDue > 0;
  });
  /** Change to give back for a cash payment. */
  readonly change = computed(() => {
    const f = this.form();
    if (f.method !== 'Cash' || !f.tendered || !f.amount) return 0;
    return Math.max(0, f.tendered - f.amount);
  });
  readonly todayTotal = computed(() => this.todayBills().filter((b) => b.status === 'Paid').reduce((s, b) => s + b.totalAmount, 0));

  readonly poller = createPoller(() => (this.busy() ? EMPTY : this.refresh$()), 15_000);

  // ----- Loading -----
  private refresh$(): Observable<unknown> {
    const day = this.clock.businessDate();
    const sessionId = this.selectedSessionId();
    const billId = this.bill()?.billId ?? null;
    return forkJoin({
      sessions: this.pos.listSessions().pipe(map((r) => r.items)),
      today: this.billing.listBills({ from: day, to: day, pageSize: 100 }).pipe(map((r) => r.items), catchError(() => of(this.todayBills()))),
      sessionBills: sessionId === null ? of(null) : this.billing.listBillsForSession(sessionId).pipe(catchError(() => of(null))),
      bill: billId === null ? of(null) : this.billing.getBill(billId).pipe(catchError(() => of(null))),
    }).pipe(
      tap((r) => {
        this.sessions.set(r.sessions);
        this.todayBills.set(r.today);
        if (r.sessionBills && this.selectedSessionId() === sessionId) this.sessionBills.set(r.sessionBills);
        if (r.bill && this.bill()?.billId === billId) this.setBill(r.bill);
        this.loaded.set(true);
      }),
    );
  }

  refresh(): void {
    this.poller.refresh();
  }

  // ----- Selection -----
  selectSession(id: number): void {
    this.selectedSessionId.set(id);
    this.bill.set(null);
    this.sessionBills.set([]);
    this.billing.listBillsForSession(id).subscribe({
      next: (bills) => {
        this.sessionBills.set(bills);
        // Open the bill that still needs money, else the latest one.
        const pick = bills.find((b) => b.status === 'Open' || b.status === 'PartiallyPaid') ?? bills.at(-1);
        if (pick) this.openBill(pick.billId);
      },
      error: (err) => this.error(toApiError(err).message),
    });
  }

  openBill(billId: number, sessionId?: number): void {
    if (sessionId !== undefined && sessionId !== this.selectedSessionId()) {
      this.selectedSessionId.set(sessionId);
      this.billing.listBillsForSession(sessionId).subscribe({ next: (b) => this.sessionBills.set(b), error: () => {} });
    }
    this.billing.getBill(billId).subscribe({
      next: (b) => {
        this.setBill(b, true);
        if (sessionId === undefined && this.selectedSessionId() === null) this.selectedSessionId.set(b.guestSessionId);
      },
      error: (err) => this.error(toApiError(err).message),
    });
  }

  private setBill(b: Bill, resetForm = false): void {
    const wasPaid = this.bill()?.billId === b.billId && this.bill()?.status === 'Paid';
    this.bill.set(b);
    if (resetForm || (this.form().amount ?? 0) > b.balanceDue) this.resetForm(b.balanceDue);
    if (!wasPaid && b.status === 'Paid' && !resetForm) this.sound.chime('ok');
  }

  // ----- Bill actions -----
  createBill(): void {
    const id = this.selectedSessionId();
    if (id === null) return;
    this.run(this.billing.createBill(id), (b) => {
      this.success(`Bill ${b.invoiceNumber} created.`);
      this.setBill(b, true);
    });
  }

  applyDiscount(percent: number | null, amount: number | null, reason: string): void {
    const b = this.bill();
    if (!b) return;
    this.run(this.billing.applyDiscount(b.billId, { percent, amount, reason }), (nb) => {
      this.success('Discount applied.');
      this.setBill(nb, true);
    });
  }

  applyBankOffer(offerId: number): void {
    const b = this.bill();
    if (!b) return;
    this.run(this.billing.applyBankOffer(b.billId, offerId), (nb) => {
      this.success(`Offer applied: ${nb.bankOfferName ?? ''}`);
      this.setBill(nb, true);
    });
  }

  removeDiscount(): void {
    const b = this.bill();
    if (!b) return;
    this.run(this.billing.removeDiscount(b.billId), (nb) => this.setBill(nb, true));
  }

  voidBill(reason: string): void {
    const b = this.bill();
    if (!b) return;
    this.run(this.billing.voidBill(b.billId, reason), (nb) => {
      this.success(`Bill ${nb.invoiceNumber} voided.`);
      this.setBill(nb, true);
    });
  }

  // ----- Payments -----
  patchForm(patch: Partial<PaymentForm>): void {
    // A different payment means a new idempotency key.
    if ('method' in patch || 'amount' in patch) this.paymentKey = null;
    this.form.update((f) => ({ ...f, ...patch }));
  }

  resetForm(balance: number): void {
    this.form.set({ ...emptyForm(), method: this.form().method, amount: balance > 0 ? balance : null });
    this.paymentKey = null;
  }

  takePayment(): void {
    const b = this.bill();
    const f = this.form();
    if (!b || !f.amount || f.amount <= 0 || this.busy()) return;
    if (f.amount > b.balanceDue) {
      this.error(`The amount is more than the balance due (${b.balanceDue}).`);
      return;
    }
    if (f.method === 'Cash' && f.tendered && f.tendered < f.amount) {
      this.error('Cash received is less than the amount.');
      return;
    }

    this.paymentKey ??= crypto.randomUUID();
    const isWallet = WALLETS.includes(f.method);
    this.run(
      this.billing.takePayment({
        billId: b.billId,
        method: f.method,
        amount: f.amount,
        idempotencyKey: this.paymentKey,
        referenceNumber: isWallet || f.method === 'Card' ? f.referenceNumber.trim() || null : null,
        bankName: f.method === 'Card' ? f.bankName.trim() || null : null,
        cardLast4: f.method === 'Card' ? f.cardLast4.trim() || null : null,
        roomNumber: f.method === 'RoomCharge' ? f.roomNumber.trim() || null : null,
      }),
      (p: Payment) => {
        const change = this.change();
        this.paymentKey = null;
        this.success(change > 0 ? `Received ${p.amount}. Give change ৳${change.toFixed(2)}.` : `Payment of ৳${p.amount.toFixed(2)} received.`);
        this.reloadBill();
      },
    );
  }

  /**
   * A retry of the same refund (e.g. after a timeout) reuses its key, so the server returns the refund it already
   * made instead of paying the guest back twice. A different payment, amount or reason is a new refund with a new key.
   */
  refund(payment: Payment, amount: number, reason: string): void {
    const key = this.refundKey.for([payment.paymentId, amount, reason]);
    this.run(this.billing.refund(payment.paymentId, amount, reason, key), () => {
      this.refundKey.done();
      this.success('Refund recorded.');
      this.reloadBill();
    });
  }

  closeSession(): void {
    const id = this.selectedSessionId();
    if (id === null) return;
    this.run(this.billing.closeSession(id), () => {
      this.success('Guest session closed. The table is free for the next guests.');
      this.selectedSessionId.set(null);
      this.bill.set(null);
      this.sessionBills.set([]);
    });
  }

  private reloadBill(): void {
    const b = this.bill();
    if (!b) return;
    this.billing.getBill(b.billId).subscribe({ next: (nb) => this.setBill(nb, true), error: () => {} });
  }

  // ----- Helpers -----
  private run<T>(call: Observable<T>, onSuccess: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({ next: onSuccess, error: (err) => this.error(toApiError(err).message) });
  }

  private success(detail: string): void {
    this.toast.add({ severity: 'success', summary: 'Done', detail, life: 4000 });
  }

  private error(detail: string): void {
    this.toast.add({ severity: 'error', summary: 'Could not complete', detail, life: 6000 });
  }
}

function emptyForm(): PaymentForm {
  return { method: 'Cash', amount: null, tendered: null, referenceNumber: '', bankName: '', cardLast4: '', roomNumber: '' };
}
