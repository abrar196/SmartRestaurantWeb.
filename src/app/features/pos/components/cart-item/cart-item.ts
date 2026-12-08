import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SpiceLevel } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppInput, AppSelect } from '../../../../shared/ui';
import { CartLine, MAX_LINE_QUANTITY, SPICE_OPTIONS } from '../../models/pos.models';

/** One new item: name, options, quantity and amount. Tapping the name opens spice, note and allergy. */
@Component({
  selector: 'app-cart-item',
  imports: [FormsModule, AppButton, AppInput, AppSelect, TakaPipe],
  template: `
    <div class="line-main">
      <button type="button" class="line-name" (click)="toggle.emit()" [attr.aria-expanded]="expanded()">
        <span>{{ line().name }}</span>
        @if (line().options.length) {
          <small class="opts">{{ optionText() }}</small>
        }
        @if (line().spiceLevel || line().note || line().allergy) {
          <small class="extras">
            {{ spiceLabel(line().spiceLevel) }} {{ line().note }}
            @if (line().allergy) { <span class="allergy">⚠ {{ line().allergy }}</span> }
          </small>
        }
      </button>
      <div class="qty">
        <app-button icon="mi mi-remove" [text]="true" [rounded]="true" size="small" [ariaLabel]="'One less ' + line().name"
          (clicked)="changed.emit({ quantity: line().quantity - 1 })" />
        <span aria-live="polite">{{ line().quantity }}</span>
        <app-button icon="mi mi-add" [text]="true" [rounded]="true" size="small" [ariaLabel]="'One more ' + line().name"
          [disabled]="line().quantity >= max" (clicked)="changed.emit({ quantity: line().quantity + 1 })" />
      </div>
      <span class="amount">{{ line().unitPrice * line().quantity | taka }}</span>
    </div>
    @if (expanded()) {
      <div class="line-options">
        <app-select [options]="spiceOptions" optionLabel="label" optionValue="value" [ngModel]="line().spiceLevel"
          (ngModelChange)="changed.emit({ spiceLevel: $event })" size="small" ariaLabel="Spice level" />
        <input appInput placeholder="Note for kitchen" maxlength="200" [ngModel]="line().note" (ngModelChange)="changed.emit({ note: $event })"
          aria-label="Note for kitchen" />
        <input appInput placeholder="Allergy (e.g. peanuts)" maxlength="100" [ngModel]="line().allergy"
          (ngModelChange)="changed.emit({ allergy: $event })" aria-label="Allergy" />
        <app-button label="Remove" icon="mi mi-delete" severity="danger" [text]="true" size="small" (clicked)="removed.emit()" />
      </div>
    }
  `,
  styles: `
    :host { display: block; border-bottom: 1px solid var(--app-surface-100); padding: 0.25rem 0; }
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
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; border-radius: 4px; }
    }
    .allergy { color: var(--app-red-600); font-weight: 600; }
    .qty { display: flex; align-items: center; span { min-width: 1.5rem; text-align: center; font-weight: 600; } }
    .amount { min-width: 80px; text-align: right; font-variant-numeric: tabular-nums; }
    .line-options { display: flex; flex-direction: column; gap: 0.375rem; padding: 0.5rem 0 0.25rem; }
  `,
})
export class CartItem {
  readonly line = input.required<CartLine>();
  readonly expanded = input(false);
  /** Quantity 0 removes the line (the cart store does that). */
  readonly changed = output<Partial<CartLine>>();
  readonly removed = output<void>();
  readonly toggle = output<void>();

  readonly spiceOptions = SPICE_OPTIONS;
  readonly max = MAX_LINE_QUANTITY;

  optionText(): string {
    return this.line().options.map((o) => o.name).join(' · ');
  }

  spiceLabel(value: SpiceLevel | null): string {
    return value === null ? '' : (SPICE_OPTIONS.find((o) => o.value === value)?.label ?? '');
  }
}
