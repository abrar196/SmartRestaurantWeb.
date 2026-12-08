import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Order, OrderLine, OrderLineStatus, OrderStatus } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppTag } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';

type Severity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

interface ReasonDialog {
  title: string;
  confirmLabel: string;
  action: (reason: string) => void;
}

/** Orders already on the session: send drafts, change or remove lines the kitchen has not started, serve, cancel. */
@Component({
  selector: 'app-session-orders',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppTag, TakaPipe],
  templateUrl: './session-orders.html',
  styleUrl: './session-orders.scss',
})
export class SessionOrders {
  readonly store = inject(PosOrderStore);
  private readonly auth = inject(AuthService);

  readonly canCancel = computed(() => {
    this.auth.user();
    return this.auth.hasAnyPermission([Permission.OrderCreate, Permission.OrderCancel]);
  });

  readonly reasonDialog = signal<ReasonDialog | null>(null);
  reason = '';

  /** Lines that may still be changed by this screen; the API decides finally (kitchen may have started). */
  editable(line: OrderLine): boolean {
    return line.status === 'Pending' || line.status === 'Sent';
  }

  orderOpen(order: Order): boolean {
    return order.status !== 'Served' && order.status !== 'Cancelled';
  }

  askVoid(order: Order, line: OrderLine): void {
    this.reason = '';
    this.reasonDialog.set({ title: `Remove ${line.itemName}?`, confirmLabel: 'Remove item', action: (r) => this.store.voidLine(order, line, r) });
  }

  askCancel(order: Order): void {
    this.reason = '';
    this.reasonDialog.set({ title: `Cancel order ${order.orderNumber}?`, confirmLabel: 'Cancel order', action: (r) => this.store.cancelOrder(order, r) });
  }

  confirmReason(): void {
    const dialog = this.reasonDialog();
    const reason = this.reason.trim();
    if (!dialog || !reason) return;
    dialog.action(reason);
    this.reasonDialog.set(null);
  }

  orderSeverity(status: OrderStatus): Severity {
    switch (status) {
      case 'Draft': return 'warn';
      case 'Submitted': return 'info';
      case 'Preparing': return 'contrast';
      case 'Ready': return 'success';
      case 'Served': return 'secondary';
      case 'Cancelled': return 'danger';
    }
  }

  lineSeverity(status: OrderLineStatus): Severity {
    switch (status) {
      case 'Pending': return 'warn';
      case 'Sent': return 'info';
      case 'Preparing': return 'contrast';
      case 'Ready': return 'success';
      case 'Served': return 'secondary';
      case 'Voided': return 'danger';
    }
  }
}
