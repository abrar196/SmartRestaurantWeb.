import { Component, computed, inject, signal } from '@angular/core';
import { GuestSession } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { DhakaPipe } from '../../../../shared/pipes/dhaka.pipe';
import { AppButton, AppTag } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { activeTables, sessionLabel } from '../../utils/session.utils';
import { CheckoutDialog } from '../checkout-dialog/checkout-dialog';
import { CustomerSelector } from '../customer-selector/customer-selector';
import { OrderCart } from '../order-cart/order-cart';
import { OrderSummary } from '../order-summary/order-summary';
import { OrderTypeSelector } from '../order-type-selector/order-type-selector';
import { SessionOrders } from '../session-orders/session-orders';

/**
 * The order panel, always beside the menu. With no ticket it is a new order (menu first): pick Dine-in, Takeaway or
 * Delivery, tap dishes, send. With a table or ticket selected it adds to it and lists the orders already sent.
 * Totals and the send button stay at the bottom.
 */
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
  readonly isTable = computed(() => {
    const s = this.session();
    return !!s && activeTables(s).length > 0;
  });
  readonly icon = computed(() => {
    const s = this.session();
    return s?.deliveryApp ? 'mi mi-delivery_dining' : this.isTable() ? 'mi mi-table_restaurant' : 'mi mi-shopping_bag';
  });

  /** Session being checked out in the dialog; null = closed. Receipts, refunds and voids stay on the Bills page. */
  readonly checkout = signal<GuestSession | null>(null);
  readonly showSent = signal(true);

  readonly canBill = computed(() => {
    this.auth.user();
    return this.auth.hasAnyPermission([Permission.BillCreate, Permission.PaymentTake]);
  });
  readonly hasOrders = computed(() => this.store.orders().some((o) => o.status !== 'Cancelled'));
  readonly sentCount = computed(() => this.store.orders().filter((o) => o.status !== 'Cancelled').length);
}
