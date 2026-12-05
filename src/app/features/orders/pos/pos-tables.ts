import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { RestaurantTable } from '../../../core/api/api.models';
import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PosStore, sessionLabel } from './pos.store';

/** Left panel: tables by section, plus takeaway/delivery sessions. */
@Component({
  selector: 'app-pos-tables',
  imports: [FormsModule, ButtonModule, DialogModule, InputNumberModule],
  templateUrl: './pos-tables.html',
  styleUrl: './pos-tables.scss',
})
export class PosTables {
  readonly store = inject(PosStore);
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

  statusText(t: RestaurantTable): string {
    switch (t.status) {
      case 'Occupied': return `${t.currentGuestCount ?? '?'} guests`;
      case 'OutOfService': return 'Out of service';
      default: return t.status;
    }
  }
}
