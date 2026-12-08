import { Component, computed, input, output } from '@angular/core';
import { PaymentMethod } from '../../../../core/api/api.models';
import { POS_PAYMENT_TILES } from '../../models/pos.models';

/** Big buttons for how the guest pays. "Delivery app" appears only on a Foodpanda / Pathao order. */
@Component({
  selector: 'app-payment-method-selector',
  template: `
    <div class="methods" role="radiogroup" aria-label="Payment method">
      @for (t of tiles(); track t.method) {
        <button type="button" role="radio" class="method" [class.on]="value() === t.method" [attr.aria-checked]="value() === t.method"
          [style.--tile]="t.color" (click)="valueChange.emit(t.method)">
          <i [class]="t.icon"></i>
          <span>{{ t.label }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    .methods {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
      gap: 0.4rem;
    }
    .method {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.2rem;
      min-height: 64px;
      padding: 0.5rem;
      border-radius: 10px;
      border: 1px solid var(--app-surface-300);
      border-top: 3px solid var(--tile);
      background: var(--app-surface-0);
      cursor: pointer;
      font: inherit;
      font-size: 0.85rem;
      i { font-size: 1.35rem; color: var(--tile); }
      &.on {
        border-color: var(--app-primary-color);
        border-top-color: var(--tile);
        background: var(--app-primary-50);
        font-weight: 600;
        box-shadow: 0 0 0 1px var(--app-primary-color);
      }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
    }
  `,
})
export class PaymentMethodSelector {
  readonly value = input.required<PaymentMethod>();
  readonly appOrder = input(false);
  readonly valueChange = output<PaymentMethod>();

  readonly tiles = computed(() => POS_PAYMENT_TILES.filter((t) => t.method !== 'DeliveryApp' || this.appOrder()));
}
