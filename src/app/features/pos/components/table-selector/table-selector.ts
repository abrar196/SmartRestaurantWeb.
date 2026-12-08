import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RestaurantTable } from '../../../../core/api/api.models';
import { Permission } from '../../../../core/auth/auth.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/live/clock.service';
import { PosOrderStore } from '../../state/pos-order.store';
import { AppButton, AppDialog, AppNumber } from '../../../../shared/ui';

/**
 * Tables view: the floor by section. A busy table opens its order; a free table asks how many guests, seats them and
 * goes back to the menu. Items already tapped stay in the order and go to that table.
 */
@Component({
  selector: 'app-table-selector',
  imports: [FormsModule, AppButton, AppDialog, AppNumber],
  templateUrl: './table-selector.html',
  styleUrl: './table-selector.scss',
})
export class TableSelector {
  readonly store = inject(PosOrderStore);
  readonly clock = inject(ClockService);
  private readonly auth = inject(AuthService);

  readonly canOpen = computed(() => {
    this.auth.user();
    return this.auth.hasPermission(Permission.SessionManage);
  });
  readonly sections = computed(() => (this.store.floor()?.sections ?? []).filter((s) => s.isActive && s.tables.length > 0));
  readonly legend = [
    { status: 'Available', label: 'Free' },
    { status: 'Occupied', label: 'Busy' },
    { status: 'Reserved', label: 'Reserved' },
    { status: 'Cleaning', label: 'Cleaning' },
  ];

  // Seat-guests dialog
  readonly dialogTable = signal<RestaurantTable | null>(null);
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

  /** Seated time of a busy table's ticket, e.g. "25m". */
  seatedFor(t: RestaurantTable): string {
    const s = t.currentSessionId ? this.store.sessions().find((x) => x.guestSessionId === t.currentSessionId) : null;
    return s ? this.clock.since(s.seatedAt) : '';
  }

  /** Guest QR orders waiting at this table (0 = none). */
  guestOrders(t: RestaurantTable): number {
    return t.currentSessionId ? (this.store.guestPendingBySession().get(t.currentSessionId) ?? 0) : 0;
  }

  statusText(t: RestaurantTable): string {
    switch (t.status) {
      case 'Available': return 'Free';
      case 'Occupied': return `${t.currentGuestCount ?? '?'} guests`;
      case 'OutOfService': return 'Out of service';
      default: return t.status;
    }
  }
}
