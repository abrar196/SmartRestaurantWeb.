import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { DhakaPipe } from '../../../../shared/pipes/dhaka.pipe';
import { AppButton, AppTag } from '../../../../shared/ui';
import { PosStore } from '../../state/pos.store';
import { sessionLabel } from '../../utils/session.utils';
import { CustomerSelector } from '../customer-selector/customer-selector';
import { OrderCart } from '../order-cart/order-cart';
import { OrderSummary } from '../order-summary/order-summary';
import { OrderTypeSelector } from '../order-type-selector/order-type-selector';
import { SessionOrders } from '../session-orders/session-orders';

/** Right area: the selected table or takeaway, the new items being built, and the orders already sent. */
@Component({
  selector: 'app-order-ticket',
  imports: [RouterLink, DhakaPipe, AppButton, AppTag, OrderTypeSelector, CustomerSelector, OrderCart, OrderSummary, SessionOrders],
  templateUrl: './order-ticket.html',
  styleUrl: './order-ticket.scss',
})
export class OrderTicket {
  readonly store = inject(PosStore);
  readonly clock = inject(ClockService);
  private readonly auth = inject(AuthService);

  readonly session = this.store.selectedSession;
  readonly label = computed(() => {
    const s = this.session();
    return s ? sessionLabel(s) : '';
  });

  /** Checkout happens on the Bills page (discounts, split payments, receipts); this opens it on the same session. */
  readonly canBill = computed(() => {
    this.auth.user();
    return this.auth.hasAnyPermission([Permission.BillCreate, Permission.PaymentTake]);
  });
  readonly hasOrders = computed(() => this.store.orders().some((o) => o.status !== 'Cancelled'));
}
