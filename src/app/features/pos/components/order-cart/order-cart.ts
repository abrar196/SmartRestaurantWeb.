import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SpiceLevel } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppInput, AppSelect } from '../../../../shared/ui';
import { CartLine, MAX_LINE_QUANTITY } from '../../models/pos.models';
import { PosStore } from '../../state/pos.store';

export const SPICE_OPTIONS: { label: string; value: SpiceLevel | null }[] = [
  { label: 'Default', value: null },
  { label: 'No spice', value: 'NoSpice' },
  { label: 'Mild', value: 'Mild' },
  { label: 'Medium', value: 'Medium' },
  { label: 'Hot', value: 'Hot' },
  { label: 'Extra hot', value: 'ExtraHot' },
];

/** The new items, not yet sent. Tap a line to set spice, a note or an allergy. */
@Component({
  selector: 'app-order-cart',
  imports: [FormsModule, AppButton, AppInput, AppSelect, TakaPipe],
  template: `
    @for (line of store.cart(); track line.uid) {
      <div class="cart-line">
        <div class="line-main">
          <button type="button" class="line-name" (click)="toggle(line.uid)" [attr.aria-expanded]="expanded() === line.uid">
            <span>{{ line.name }}</span>
            @if (line.options.length) {
              <small class="opts">{{ optionText(line) }}</small>
            }
            @if (line.spiceLevel || line.note || line.allergy) {
              <small class="extras">
                {{ spiceLabel(line.spiceLevel) }} {{ line.note }}
                @if (line.allergy) { <span class="allergy">⚠ {{ line.allergy }}</span> }
              </small>
            }
          </button>
          <div class="qty">
            <app-button icon="mi mi-remove" [text]="true" [rounded]="true" size="small" [ariaLabel]="'One less ' + line.name"
              (clicked)="setQty(line, line.quantity - 1)" />
            <span aria-live="polite">{{ line.quantity }}</span>
            <app-button icon="mi mi-add" [text]="true" [rounded]="true" size="small" [ariaLabel]="'One more ' + line.name"
              [disabled]="line.quantity >= max" (clicked)="setQty(line, line.quantity + 1)" />
          </div>
          <span class="amount">{{ line.unitPrice * line.quantity | taka }}</span>
        </div>
        @if (expanded() === line.uid) {
          <div class="line-options">
            <app-select [options]="spiceOptions" optionLabel="label" optionValue="value" [ngModel]="line.spiceLevel"
              (ngModelChange)="patch(line, { spiceLevel: $event })" size="small" ariaLabel="Spice level" />
            <input appInput placeholder="Note for kitchen" maxlength="200" [ngModel]="line.note" (ngModelChange)="patch(line, { note: $event })" />
            <input appInput placeholder="Allergy (e.g. peanuts)" maxlength="100" [ngModel]="line.allergy"
              (ngModelChange)="patch(line, { allergy: $event })" />
            <app-button label="Remove" icon="mi mi-delete" severity="danger" [text]="true" size="small" (clicked)="store.removeCartLine(line.uid)" />
          </div>
        }
      </div>
    } @empty {
      <div class="empty-cart">
        <i class="mi mi-add_shopping_cart"></i>
        <p>Tap dishes to add them.</p>
      </div>
    }
  `,
  styles: `
    .cart-line { border-bottom: 1px solid var(--app-surface-100); padding: 0.25rem 0; }
    .line-main { display: flex; align-items: center; gap: 0.25rem; }
    .line-name {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      border: 0;
      background: none;
      padding: 0.25rem 0;
      text-align: left;
      cursor: pointer;
      font: inherit;
      .opts { color: var(--app-primary-700); }
      .extras { color: var(--app-text-muted-color); }
    }
    .allergy { color: var(--app-red-600); font-weight: 600; }
    .qty { display: flex; align-items: center; span { min-width: 1.5rem; text-align: center; font-weight: 600; } }
    .amount { min-width: 80px; text-align: right; font-variant-numeric: tabular-nums; }
    .line-options { display: flex; flex-direction: column; gap: 0.375rem; padding: 0.5rem 0 0.25rem; }
    .empty-cart {
      text-align: center;
      padding: 1.25rem 0;
      color: var(--app-text-muted-color);
      i { font-size: 1.75rem; opacity: 0.5; }
      p { margin: 0.25rem 0 0; font-size: 0.875rem; }
    }
  `,
})
export class OrderCart {
  readonly store = inject(PosStore);
  readonly spiceOptions = SPICE_OPTIONS;
  readonly max = MAX_LINE_QUANTITY;
  /** Cart line whose options (spice, note, allergy) are open. */
  readonly expanded = signal<string | null>(null);

  setQty(line: CartLine, qty: number): void {
    this.store.updateCartLine(line.uid, { quantity: Math.max(0, Math.min(qty, MAX_LINE_QUANTITY)) });
  }

  patch(line: CartLine, patch: Partial<CartLine>): void {
    this.store.updateCartLine(line.uid, patch);
  }

  toggle(uid: string): void {
    this.expanded.update((v) => (v === uid ? null : uid));
  }

  optionText(line: CartLine): string {
    return line.options.map((o) => o.name).join(' · ');
  }

  spiceLabel(value: SpiceLevel | null): string {
    return value === null ? '' : (SPICE_OPTIONS.find((o) => o.value === value)?.label ?? '');
  }
}
