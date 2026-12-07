import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { OrderType } from '../../../../core/api/api.models';
import { ORDER_SOURCES } from '../../models/pos.models';
import { AppSelect } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { activeTables } from '../../utils/session.utils';

/** Dine-in for a table; takeaway or delivery for a session without one. Plus where the order came from. */
@Component({
  selector: 'app-order-type-selector',
  imports: [FormsModule, MatButtonToggleGroup, MatButtonToggle, AppSelect],
  template: `
    <div class="row">
      <mat-button-toggle-group class="small" hideSingleSelectionIndicator aria-label="Order type" [ngModel]="store.orderType()"
        (ngModelChange)="store.orderType.set($event)">
        @for (o of typeOptions(); track o.value) {
          <mat-button-toggle [value]="o.value"><i [class]="o.icon"></i> {{ o.label }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <app-select [options]="sourceOptions" optionLabel="label" optionValue="value" [ngModel]="store.source()"
        (ngModelChange)="store.source.set($event)" size="small" ariaLabel="Order source" />
    </div>
  `,
  styles: `
    .row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    i { font-size: 1rem; vertical-align: -3px; }
  `,
})
export class OrderTypeSelector {
  readonly store = inject(PosOrderStore);

  readonly typeOptions = computed<{ label: string; value: OrderType; icon: string }[]>(() => {
    const s = this.store.selectedSession();
    return s && activeTables(s).length > 0
      ? [{ label: 'Dine-in', value: 'DineIn', icon: 'mi mi-restaurant' }]
      : [
          { label: 'Takeaway', value: 'Takeaway', icon: 'mi mi-shopping_bag' },
          { label: 'Delivery', value: 'Delivery', icon: 'mi mi-local_shipping' },
        ];
  });

  readonly sourceOptions = ORDER_SOURCES;
}
