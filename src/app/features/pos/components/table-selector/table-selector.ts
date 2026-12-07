import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RestaurantTable } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { PosOrderStore } from '../../state/pos-order.store';
import { sessionLabel } from '../../utils/session.utils';
import { AppButton, AppDialog, AppInput, AppNumber } from '../../../../shared/ui';

/** Left panel: tables by section, plus takeaway/delivery sessions. */
@Component({
  selector: 'app-table-selector',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppNumber],
  templateUrl: './table-selector.html',
  styleUrl: './table-selector.scss',
})
export class TableSelector {
  readonly store = inject(PosOrderStore);
  private readonly auth = inject(AuthService);

  readonly canOpen = computed(() => {
    this.auth.user();
    return this.auth.hasPermission(Permission.SessionManage);
  });
  readonly sections = computed(() => (this.store.floor()?.sections ?? []).filter((s) => s.isActive && s.tables.length > 0));
  readonly label = sessionLabel;

  // Open-table dialog
  readonly dialogTable = signal<RestaurantTable | null>(null);
  readonly dialogTakeaway = signal(false);
  guestCount = 2;

  click(table: RestaurantTable): void {
    if (table.currentSessionId) {
      this.store.selectSession(table.currentSessionId);
    } else if (table.status === 'Available' && this.canOpen()) {
      this.guestCount = Math.min(2, table.capacity);
      this.dialogTable.set(table);
    }
  }

  openTable(): void {
    const table = this.dialogTable();
    if (!table) return;
    this.store.openSession([table.restaurantTableId], this.guestCount, () => this.dialogTable.set(null));
  }

  newTakeaway(): void {
    this.store.openSession([], 1);
  }

  // Delivery-app order dialog (Foodpanda / Pathao). Shown only when switched on in Settings and an app is set up.
  readonly canOpenApp = computed(() => {
    this.auth.user();
    return this.store.apps().enabled && this.store.apps().platforms.length > 0 && this.auth.hasPermission(Permission.OrderCreate);
  });
  readonly appDialog = signal(false);
  appForm = { platformId: 0, code: '', customer: '' };

  newAppOrder(): void {
    this.appForm = { platformId: this.store.apps().platforms[0]?.deliveryPlatformId ?? 0, code: '', customer: '' };
    this.appDialog.set(true);
  }

  openAppOrder(): void {
    const code = this.appForm.code.trim();
    if (!this.appForm.platformId || !code) return;
    this.store.openAppOrder(
      { deliveryPlatformId: this.appForm.platformId, platformOrderCode: code, customerName: this.appForm.customer.trim() || null, riderName: null },
      () => this.appDialog.set(false),
    );
  }

  /** Guest QR orders waiting at this table (0 = none). */
  guestOrders(t: RestaurantTable): number {
    return t.currentSessionId ? (this.store.guestPendingBySession().get(t.currentSessionId) ?? 0) : 0;
  }

  statusText(t: RestaurantTable): string {
    switch (t.status) {
      case 'Occupied': return `${t.currentGuestCount ?? '?'} guests`;
      case 'OutOfService': return 'Out of service';
      default: return t.status;
    }
  }
}
