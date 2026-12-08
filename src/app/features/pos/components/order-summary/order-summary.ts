import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppInput } from '../../../../shared/ui';
import { PRIORITIES } from '../../models/pos.models';
import { PosOrderStore } from '../../state/pos-order.store';

/**
 * Bottom of the order panel: totals of the new items and the send button. VAT and service charge are an estimate
 * from the outlet's saved rates; the bill (discounts, earlier orders, rounding) is always worked out by the server.
 */
@Component({
  selector: 'app-order-summary',
  imports: [FormsModule, MatButtonToggleGroup, MatButtonToggle, AppButton, AppInput, TakaPipe],
  template: `
    @if (showNote() || store.orderNote()) {
      <textarea appInput rows="1" class="w-full" placeholder="Note for the whole order" maxlength="500" aria-label="Note for the whole order"
        [ngModel]="store.orderNote()" (ngModelChange)="store.orderNote.set($event)"></textarea>
    }

    <dl class="sums">
      <div><dt>Subtotal · {{ store.cartCount() }} item{{ store.cartCount() === 1 ? '' : 's' }}</dt><dd>{{ store.cartTotal() | taka }}</dd></div>
      @if (store.cartEstimate(); as e) {
        @if (e.serviceCharge) {
          <div class="minor"><dt>Service charge {{ e.serviceChargeRate }}%</dt><dd>{{ e.serviceCharge | taka }}</dd></div>
        }
        <div class="minor"><dt>VAT {{ e.vatRate }}%</dt><dd>{{ e.vat | taka }}</dd></div>
        @if (e.rounding) {
          <div class="minor"><dt>Rounding</dt><dd>{{ e.rounding | taka }}</dd></div>
        }
        <div class="total"><dt>Total <small>estimate</small></dt><dd>{{ e.total | taka }}</dd></div>
      }
    </dl>

    <div class="opts">
      <mat-button-toggle-group class="small" hideSingleSelectionIndicator aria-label="Priority" [ngModel]="store.priority()"
        (ngModelChange)="store.priority.set($event)">
        @for (o of priorityOptions; track o.value) {
          <mat-button-toggle [value]="o.value">{{ o.label }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      @if (!showNote() && !store.orderNote()) {
        <app-button label="Note" icon="mi mi-edit_note" [text]="true" size="small" severity="secondary" (clicked)="showNote.set(true)" />
      }
    </div>

    <div class="send">
      <app-button label="Clear" [text]="true" severity="secondary" [disabled]="store.busy()" (clicked)="clear()" />
      @if (store.needsTable()) {
        <app-button class="go" styleClass="w-full" label="Choose a table" icon="mi mi-table_restaurant" size="large" (clicked)="store.view.set('tables')" />
      } @else {
        <app-button class="go" styleClass="w-full" [label]="'Send to kitchen · ' + ((store.cartEstimate()?.total ?? store.cartTotal()) | taka)" icon="mi mi-send"
          size="large" [disabled]="!store.canSend()" [loading]="store.busy()" (clicked)="store.sendOrder()" />
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 0.4rem; }
    .sums {
      margin: 0;
      div { display: flex; justify-content: space-between; padding: 0.08rem 0; }
      dt, dd { margin: 0; }
      dd { font-variant-numeric: tabular-nums; }
      .minor { font-size: 0.84rem; color: var(--app-text-muted-color); }
      .total {
        font-size: 1.2rem;
        font-weight: 800;
        border-top: 1px solid var(--app-surface-200);
        margin-top: 0.3rem;
        padding-top: 0.4rem;
        small { font-size: 0.7rem; font-weight: 500; color: var(--app-text-muted-color); }
      }
    }
    .opts { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .send { display: flex; align-items: center; gap: 0.5rem; }
    .go { flex: 1; }
    .go ::ng-deep button { min-height: 46px; border-radius: 12px; }
  `,
})
export class OrderSummary {
  readonly store = inject(PosOrderStore);
  readonly priorityOptions = PRIORITIES;
  readonly showNote = signal(false);

  clear(): void {
    if (confirm('Remove all items not sent yet?')) this.store.resetNewOrder();
  }
}
