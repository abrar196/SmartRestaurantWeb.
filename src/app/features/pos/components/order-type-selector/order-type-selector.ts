import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OrderType } from '../../../../core/api/api.models';
import { ORDER_SOURCES } from '../../models/pos.models';
import { AppSelect } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { activeTables } from '../../utils/session.utils';

/**
 * How the order is served: big segmented buttons. A new order (no ticket yet) can be any of the three; a table is
 * always dine-in, a table-less ticket takeaway or delivery. Plus where the order came from.
 */
@Component({
  selector: 'app-order-type-selector',
  imports: [FormsModule, AppSelect],
  template: `
    <div class="seg" role="radiogroup" aria-label="Order type">
      @for (o of typeOptions(); track o.value) {
        <button type="button" role="radio" [class.on]="store.orderType() === o.value" [attr.aria-checked]="store.orderType() === o.value"
          (click)="store.orderType.set(o.value)">
          <i [class]="o.icon"></i> {{ o.label }}
        </button>
      }
    </div>
    <app-select [options]="sourceOptions" optionLabel="label" optionValue="value" [ngModel]="store.source()"
      (ngModelChange)="store.source.set($event)" size="small" ariaLabel="Order source" />
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 0.5rem; }
    .seg {
      display: flex;
      gap: 0.25rem;
      padding: 0.25rem;
      border-radius: 12px;
      background: var(--app-surface-100);
    }
    button {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      min-height: 42px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--app-text-muted-color);
      font: inherit;
      font-weight: 600;
      font-size: 0.88rem;
      cursor: pointer;
      i { font-size: 1.1rem; }
      &.on { background: var(--app-surface-0); color: var(--app-primary-800); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.14); }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 1px; }
    }
  `,
})
export class OrderTypeSelector {
  readonly store = inject(PosOrderStore);

  private readonly all: { label: string; value: OrderType; icon: string }[] = [
    { label: 'Dine-in', value: 'DineIn', icon: 'mi mi-restaurant' },
    { label: 'Takeaway', value: 'Takeaway', icon: 'mi mi-shopping_bag' },
    { label: 'Delivery', value: 'Delivery', icon: 'mi mi-local_shipping' },
  ];

  readonly typeOptions = computed(() => {
    const s = this.store.selectedSession();
    if (!s) return this.all;
    return activeTables(s).length > 0 ? this.all.filter((o) => o.value === 'DineIn') : this.all.filter((o) => o.value !== 'DineIn');
  });

  readonly sourceOptions = ORDER_SOURCES;
}
