import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { GuestSession, PaymentMethod } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppNumber, AppSkeleton, ToastService } from '../../../../shared/ui';
import { DiscountRequest, PaymentForm, emptyPaymentForm } from '../../models/pos.models';
import { PosPaymentService } from '../../services/pos-payment.service';
import { sessionLabel } from '../../utils/session.utils';
import { cashSuggestions, changeDue, isWallet, paymentProblem } from '../../utils/pos-validation.utils';
import { DiscountDialog } from '../discount-dialog/discount-dialog';
import { PaymentMethodSelector } from '../payment-method-selector/payment-method-selector';

/**
 * Final bill and payment, without leaving the POS. Every amount comes from the server's bill; this dialog only collects
 * the payment. Split payments work by paying part and then the rest. Receipts, refunds and voids stay on the Bills page.
 */
@Component({
  selector: 'app-checkout-dialog',
  imports: [FormsModule, RouterLink, AppDialog, AppButton, AppInput, AppNumber, AppSkeleton, TakaPipe, PaymentMethodSelector, DiscountDialog],
  templateUrl: './checkout-dialog.html',
  styleUrl: './checkout-dialog.scss',
})
export class CheckoutDialog {
  readonly payments = inject(PosPaymentService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  /** The session to check out; null = closed. */
  readonly session = input<GuestSession | null>(null);
  readonly closed = output<void>();
  /** Something changed on the server (bill, payment, table freed): the POS reloads. */
  readonly changed = output<void>();

  readonly bill = this.payments.bill;
  readonly title = computed(() => {
    const s = this.session();
    return s ? `Checkout · ${sessionLabel(s)}` : 'Checkout';
  });
  readonly appOrder = computed(() => this.session()?.deliveryApp != null);

  readonly can = computed(() => {
    this.auth.user();
    return {
      pay: this.auth.hasPermission(Permission.PaymentTake),
      discount: this.auth.hasPermission(Permission.BillDiscount),
      close: this.auth.hasPermission(Permission.SessionManage),
    };
  });
  /** The server refuses discounts once money was taken; the button hides then. */
  readonly canDiscount = computed(() => {
    const b = this.bill();
    return this.can().discount && !!b && b.status === 'Open' && b.paidAmount === 0;
  });
  readonly canPayNow = computed(() => {
    const b = this.bill();
    return this.can().pay && !!b && (b.status === 'Open' || b.status === 'PartiallyPaid') && b.balanceDue > 0;
  });

  form: PaymentForm = emptyPaymentForm();
  readonly discountOpen = signal(false);
  readonly showLines = signal(false);

  constructor() {
    // Runs only when the session changes. Everything inside is untracked: opening a bill reads the payment
    // service's signals (busy, bill), and tracking them would open the bill again each time a request finishes.
    effect(() => {
      const s = this.session();
      untracked(() => this.start(s));
    });
  }

  private start(s: GuestSession | null): void {
    if (!s) {
      this.payments.reset();
      return;
    }
    this.discountOpen.set(false);
    this.showLines.set(false);
    this.payments.open(s, (b) => {
      this.resetForm(b.balanceDue, s.deliveryApp ? 'DeliveryApp' : 'Cash');
      if (!s.openBillId) this.changed.emit(); // a new bill now exists
    });
  }

  resetForm(balance: number, method: PaymentMethod = this.form.method): void {
    this.form = emptyPaymentForm(balance > 0 ? balance : null, method);
  }

  setMethod(m: PaymentMethod): void {
    this.form = { ...this.form, method: m };
  }

  problem(): string | null {
    return paymentProblem(this.form, this.bill(), this.appOrder());
  }

  change(): number {
    return changeDue(this.form);
  }

  suggestions(): number[] {
    return cashSuggestions(this.form.amount ?? 0);
  }

  wallet(): boolean {
    return isWallet(this.form.method);
  }

  pay(): void {
    if (this.problem() || this.payments.busy()) return;
    const change = this.change();
    this.payments.pay(this.form, (p) => {
      this.toast.add({
        severity: 'success',
        summary: 'Payment received',
        detail: change > 0 ? `৳${p.amount.toFixed(2)} received. Give back ৳${change.toFixed(2)} change.` : `৳${p.amount.toFixed(2)} received.`,
        life: 6000,
      });
      this.changed.emit();
      // Ready for the rest of a split payment (balance comes back with the reloaded bill).
      const left = (this.bill()?.balanceDue ?? 0) - p.amount;
      this.resetForm(Math.max(0, Math.round(left * 100) / 100));
    });
  }

  applyDiscount(d: DiscountRequest): void {
    this.payments.applyDiscount(d, () => {
      this.discountOpen.set(false);
      this.resetForm(this.bill()?.balanceDue ?? 0);
      this.changed.emit();
    });
  }

  removeDiscount(): void {
    this.payments.removeDiscount();
    this.changed.emit();
  }

  freeTable(): void {
    const s = this.session();
    if (!s) return;
    this.payments.closeSession(s.guestSessionId, () => {
      this.toast.add({ severity: 'success', summary: 'Done', detail: `${sessionLabel(s)} is closed and free for the next guests.`, life: 4000 });
      this.changed.emit();
      this.closed.emit();
    });
  }
}
