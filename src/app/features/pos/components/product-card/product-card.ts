import { Component, computed, input, output } from '@angular/core';
import { MenuItem } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';

/** One dish on the POS grid. Sold out / outside its hours = greyed out with the reason. */
@Component({
  selector: 'app-product-card',
  imports: [TakaPipe],
  template: `
    <button type="button" class="item" [class.unavailable]="!item().isOrderableNow" [disabled]="!item().isOrderableNow || disabled()"
      [title]="item().unavailableReason ?? item().description ?? ''" (click)="picked.emit(item())">
      @if (!item().isOrderableNow) {
        <span class="badge">{{ item().unavailableReason ?? 'Sold out' }}</span>
      } @else if (hasOptions()) {
        <span class="badge options"><i class="mi mi-tune"></i> Options</span>
      }
      <span class="name">{{ item().name }}</span>
      @if (item().nameBn) {
        <span class="bn">{{ item().nameBn }}</span>
      }
      <span class="foot">
        <span class="price">{{ price() | taka }}</span>
        <span class="code">{{ item().itemCode }}</span>
      </span>
    </button>
  `,
  styles: `
    :host { display: block; }
    .item {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.125rem;
      min-height: 96px;
      padding: 0.7rem;
      text-align: left;
      border-radius: 12px;
      border: 1px solid var(--app-surface-200);
      background: var(--app-surface-0);
      cursor: pointer;
      font: inherit;
      transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
      &:hover:not(:disabled) {
        border-color: var(--app-primary-300);
        background: var(--app-primary-50);
        transform: translateY(-2px);
        box-shadow: var(--app-card-shadow-hover);
      }
      &:active:not(:disabled) { transform: scale(0.98); }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
      &:disabled { cursor: not-allowed; opacity: 0.55; }
    }
    .badge {
      align-self: flex-end;
      font-size: 0.68rem;
      font-weight: 600;
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
      background: var(--app-red-50);
      color: var(--app-red-700);
      &.options {
        background: var(--app-primary-50);
        color: var(--app-primary-700);
      }
      i { font-size: 0.8rem; vertical-align: -2px; }
    }
    .name { font-weight: 600; line-height: 1.25; }
    .bn { font-size: 0.8rem; color: var(--app-text-muted-color); }
    .foot {
      margin-top: auto;
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: baseline;
    }
    .price { font-weight: 700; color: var(--app-primary-700); }
    .code { font-size: 0.7rem; color: var(--app-text-muted-color); }
  `,
})
export class ProductCard {
  readonly item = input.required<MenuItem>();
  /** Price on the current ticket (app orders are marked up). */
  readonly price = input.required<number>();
  readonly disabled = input(false);
  readonly picked = output<MenuItem>();

  readonly hasOptions = computed(() => (this.item().modifierGroups ?? []).some((g) => g.options.length > 0));
}
