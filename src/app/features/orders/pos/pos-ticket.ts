import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { CheckboxModule } from 'primeng/checkbox';
import { DeliveryInfoRequest, Order, OrderLine, OrderLineStatus, OrderSource, OrderStatus, OrderType, SpiceLevel, TicketPriority } from '../../../core/api/api.models';
import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { ClockService } from '../../../core/live/clock.service';
import { DhakaPipe } from '../../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../../shared/pipes/taka.pipe';
import { CartLine, PosStore, activeTables, sessionLabel } from './pos.store';

type Severity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

interface ReasonDialog {
  title: string;
  confirmLabel: string;
  action: (reason: string) => void;
}

/** Right panel: the new order being built, then the session's existing orders. */
@Component({
  selector: 'app-pos-ticket',
  imports: [
    DhakaPipe,
    FormsModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    InputTextModule,
    SelectModule,
    SelectButtonModule,
    TagModule,
    TextareaModule,
    TakaPipe,
  ],
  templateUrl: './pos-ticket.html',
  styleUrl: './pos-ticket.scss',
})
export class PosTicket {
  readonly store = inject(PosStore);
  private readonly auth = inject(AuthService);
  readonly clock = inject(ClockService);

  readonly session = this.store.selectedSession;
  readonly label = computed(() => {
    const s = this.session();
    return s ? sessionLabel(s) : '';
  });
  readonly isDineIn = computed(() => {
    const s = this.session();
    return s !== null && activeTables(s).length > 0;
  });

  readonly typeOptions = computed<{ label: string; value: OrderType }[]>(() =>
    this.isDineIn()
      ? [{ label: 'Dine-in', value: 'DineIn' }]
      : [
          { label: 'Takeaway', value: 'Takeaway' },
          { label: 'Delivery', value: 'Delivery' },
        ],
  );

  readonly sourceOptions: { label: string; value: OrderSource }[] = [
    { label: 'Waiter', value: 'Waiter' },
    { label: 'Walk-in', value: 'WalkIn' },
    { label: 'Phone', value: 'Phone' },
    { label: 'Facebook', value: 'Facebook' },
    { label: 'WhatsApp', value: 'WhatsApp' },
    { label: 'Delivery app', value: 'DeliveryApp' },
    { label: 'Website', value: 'Website' },
  ];

  readonly priorityOptions: { label: string; value: TicketPriority }[] = [
    { label: 'Normal', value: 'Normal' },
    { label: 'Rush', value: 'Rush' },
    { label: 'VIP', value: 'Vip' },
  ];

  readonly spiceOptions: { label: string; value: SpiceLevel | null }[] = [
    { label: 'Default', value: null },
    { label: 'No spice', value: 'NoSpice' },
    { label: 'Mild', value: 'Mild' },
    { label: 'Medium', value: 'Medium' },
    { label: 'Hot', value: 'Hot' },
    { label: 'Extra hot', value: 'ExtraHot' },
  ];

  /** Cart line whose options (spice, note, allergy) are open. */
  readonly expanded = signal<string | null>(null);

  readonly canCancel = computed(() => {
    this.auth.user();
    return this.auth.hasAnyPermission([Permission.OrderCreate, Permission.OrderCancel]);
  });

  // ----- Reason dialog (void line / cancel order) -----
  readonly reasonDialog = signal<ReasonDialog | null>(null);
  reason = '';

  // ----- Cart -----
  setQty(line: CartLine, qty: number): void {
    this.store.updateCartLine(line.uid, { quantity: Math.max(0, Math.min(qty, 100)) });
  }

  patch(line: CartLine, patch: Partial<CartLine>): void {
    this.store.updateCartLine(line.uid, patch);
  }

  patchDelivery(patch: Partial<DeliveryInfoRequest>): void {
    this.store.delivery.update((d) => ({ ...d, ...patch }));
  }

  toggle(uid: string): void {
    this.expanded.update((v) => (v === uid ? null : uid));
  }

  // ----- Existing orders -----
  /** Lines that may still be changed by this screen; the API decides finally (kitchen may have started). */
  editable(line: OrderLine): boolean {
    return line.status === 'Pending' || line.status === 'Sent';
  }

  orderOpen(order: Order): boolean {
    return order.status !== 'Served' && order.status !== 'Cancelled';
  }

  askVoid(order: Order, line: OrderLine): void {
    this.reason = '';
    this.reasonDialog.set({
      title: `Remove ${line.itemName}?`,
      confirmLabel: 'Remove item',
      action: (r) => this.store.voidLine(order, line, r),
    });
  }

  askCancel(order: Order): void {
    this.reason = '';
    this.reasonDialog.set({
      title: `Cancel order ${order.orderNumber}?`,
      confirmLabel: 'Cancel order',
      action: (r) => this.store.cancelOrder(order, r),
    });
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

  spiceLabel(value: SpiceLevel | null): string {
    return this.spiceOptions.find((o) => o.value === value)?.label ?? '';
  }
}
