import { Component, computed, inject, signal } from '@angular/core';
import { GuestSession } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { DhakaPipe } from '../../../../shared/pipes/dhaka.pipe';
import { AppButton, AppTag } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { sessionLabel } from '../../utils/session.utils';
import { CheckoutDialog } from '../checkout-dialog/checkout-dialog';
import { CustomerSelector } from '../customer-selector/customer-selector';
import { OrderCart } from '../order-cart/order-cart';
import { OrderSummary } from '../order-summary/order-summary';
import { OrderTypeSelector } from '../order-type-selector/order-type-selector';
import { SessionOrders } from '../session-orders/session-orders';

/** Right area: the selected table or takeaway, the new items being built, and the orders already sent. */
@Component({
  selector: 'app-order-ticket',
  imports: [CheckoutDialog, DhakaPipe, AppButton, AppTag, OrderTypeSelector, CustomerSelector, OrderCart, OrderSummary, SessionOrders],
  templateUrl: './order-ticket.html',
  styleUrl: './order-ticket.scss',
})
export class OrderTicket {
  readonly store = inject(PosOrderStore);
  readonly clock = inject(ClockService);
  private readonly auth = inject(AuthService);

  readonly session = this.store.selectedSession;
  readonly label = computed(() => {
    const s = this.session();
    return s ? sessionLabel(s) : '';
  });

  /** Session being checked out in the dialog; null = closed. Receipts, refunds and voids stay on the Bills page. */
  readonly checkout = signal<GuestSession | null>(null);

  readonly canBill = computed(() => {
    this.auth.user();
    return this.auth.hasAnyPermission([Permission.BillCreate, Permission.PaymentTake]);
  });
  readonly hasOrders = computed(() => this.store.orders().some((o) => o.status !== 'Cancelled'));
}
