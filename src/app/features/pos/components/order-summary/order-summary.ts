import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { TicketPriority } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppInput } from '../../../../shared/ui';
import { PosStore } from '../../state/pos.store';

/**
 * Totals of the new items and the send button. VAT and service charge are an estimate from the outlet's saved
 * rates; the bill (discounts, earlier orders, rounding) is always worked out by the server.
 */
@Component({
  selector: 'app-order-summary',
  imports: [FormsModule, MatButtonToggleGroup, MatButtonToggle, AppButton, AppInput, TakaPipe],
  template: `
    <textarea appInput rows="1" class="w-full" placeholder="Note for the whole order" maxlength="500" aria-label="Note for the whole order"
      [ngModel]="store.orderNote()" (ngModelChange)="store.orderNote.set($event)"></textarea>

    <dl class="sums">
      <div><dt>Subtotal ({{ store.cartCount() }} item{{ store.cartCount() === 1 ? '' : 's' }})</dt><dd>{{ store.cartTotal() | taka }}</dd></div>
      @if (store.cartEstimate(); as e) {
        @if (e.serviceCharge) {
          <div class="minor"><dt>Service charge {{ e.serviceChargeRate }}%</dt><dd>{{ e.serviceCharge | taka }}</dd></div>
        }
        <div class="minor"><dt>VAT {{ e.vatRate }}%</dt><dd>{{ e.vat | taka }}</dd></div>
        @if (e.rounding) {
          <div class="minor"><dt>Rounding</dt><dd>{{ e.rounding | taka }}</dd></div>
        }
        <div class="total"><dt>Estimated total</dt><dd>{{ e.total | taka }}</dd></div>
      }
    </dl>
    <small class="muted">An estimate for these items. Discounts and the final bill are worked out on the Bills page.</small>

    <div class="send">
      <mat-button-toggle-group class="small" hideSingleSelectionIndicator aria-label="Priority" [ngModel]="store.priority()"
        (ngModelChange)="store.priority.set($event)">
        @for (o of priorityOptions; track o.value) {
          <mat-button-toggle [value]="o.value">{{ o.label }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <app-button label="Send to kitchen" icon="mi mi-send" [loading]="store.busy()" (clicked)="store.sendOrder()" />
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 0.5rem; }
    .sums {
      margin: 0;
      div { display: flex; justify-content: space-between; padding: 0.1rem 0; }
      dt, dd { margin: 0; }
      dd { font-variant-numeric: tabular-nums; }
      .minor { font-size: 0.85rem; color: var(--app-text-muted-color); }
      .total { font-size: 1.05rem; font-weight: 700; border-top: 1px solid var(--app-surface-200); margin-top: 0.25rem; padding-top: 0.35rem; }
    }
    .muted { color: var(--app-text-muted-color); font-size: 0.78rem; }
    .send { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
  `,
})
export class OrderSummary {
  readonly store = inject(PosStore);
  readonly priorityOptions: { label: string; value: TicketPriority }[] = [
    { label: 'Normal', value: 'Normal' },
    { label: 'Rush', value: 'Rush' },
    { label: 'VIP', value: 'Vip' },
  ];
}
