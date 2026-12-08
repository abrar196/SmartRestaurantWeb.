import { Component, computed, input, output, signal } from '@angular/core';
import { MenuItem } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';

/**
 * One dish tile: photo (or initials on a soft colour), name, price and a round add button. A count shows how many
 * are already in the order. Sold out / outside its hours = greyed out with the reason.
 */
@Component({
  selector: 'app-product-card',
  imports: [TakaPipe],
  template: `
    <button type="button" class="item" [class.unavailable]="!item().isOrderableNow" [class.in-cart]="count() > 0"
      [disabled]="!item().isOrderableNow || disabled()" [title]="item().unavailableReason ?? item().description ?? ''"
      [attr.aria-label]="item().name + ', ' + (price() | taka) + (count() ? ', ' + count() + ' in order' : '')" (click)="picked.emit(item())">
      <span class="media" [style.--h]="hue()">
        @if (item().imageUrl && !imageFailed()) {
          <img [src]="item().imageUrl" alt="" loading="lazy" decoding="async" (error)="imageFailed.set(true)" />
        } @else {
          <span class="monogram" aria-hidden="true">{{ initials() }}</span>
        }
        @if (count() > 0) {
          <span class="count" aria-hidden="true">{{ count() }}</span>
        }
        @if (!item().isOrderableNow) {
          <span class="badge off">{{ item().unavailableReason ?? 'Sold out' }}</span>
        } @else if (hasOptions()) {
          <span class="badge"><i class="mi mi-tune"></i> Options</span>
        }
      </span>
      <span class="body">
        <span class="name">{{ item().name }}</span>
        @if (item().nameBn) { <span class="bn">{{ item().nameBn }}</span> }
        <span class="foot">
          <span class="price">{{ price() | taka }}</span>
          @if (item().isOrderableNow) { <span class="add" aria-hidden="true"><i class="mi mi-add"></i></span> }
        </span>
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
      padding: 0;
      overflow: hidden;
      text-align: left;
      border-radius: 12px;
      border: 1px solid var(--app-surface-200);
      background: var(--app-surface-0);
      cursor: pointer;
      font: inherit;
      transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
      &:hover:not(:disabled) {
        border-color: var(--app-primary-300);
        transform: translateY(-2px);
        box-shadow: var(--app-card-shadow-hover);
        .add { background: var(--app-primary-color); color: var(--app-primary-contrast-color); }
      }
      &:active:not(:disabled) { transform: scale(0.97); }
      &:focus-visible { outline: 3px solid var(--app-primary-400); outline-offset: 2px; }
      &.in-cart { border-color: var(--app-primary-color); box-shadow: 0 0 0 1px var(--app-primary-color); }
      &:disabled { cursor: not-allowed; }
      &.unavailable { .media, .body { opacity: 0.5; filter: grayscale(0.6); } }
    }
    .media {
      position: relative;
      display: block;
      aspect-ratio: 16 / 10;
      background: hsl(var(--h) 45% 94%);
      img { width: 100%; height: 100%; object-fit: cover; display: block; }
    }
    .monogram {
      display: flex;
      width: 100%;
      height: 100%;
      align-items: center;
      justify-content: center;
      font-size: 1.3rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: hsl(var(--h) 40% 32%);
      background: linear-gradient(140deg, hsl(var(--h) 55% 95%), hsl(var(--h) 45% 86%));
    }
    .count {
      position: absolute;
      top: 0.3rem;
      left: 0.3rem;
      min-width: 22px;
      height: 22px;
      padding: 0 0.35rem;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 0.75rem;
      color: var(--app-primary-contrast-color);
      background: var(--app-primary-color);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
    }
    .badge {
      position: absolute;
      top: 0.3rem;
      right: 0.3rem;
      max-width: calc(100% - 2.4rem);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.62rem;
      font-weight: 700;
      padding: 0.1rem 0.4rem;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.95);
      color: var(--app-primary-700);
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.15);
      &.off { color: var(--app-red-700); }
      i { font-size: 0.8rem; vertical-align: -2px; }
    }
    .body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.05rem;
      padding: 0.4rem 0.5rem 0.45rem;
    }
    .name {
      font-weight: 700;
      font-size: 0.82rem;
      line-height: 1.2;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .bn { font-size: 0.7rem; color: var(--app-text-muted-color); }
    .foot {
      margin-top: auto;
      padding-top: 0.25rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .price { font-weight: 800; font-size: 0.88rem; color: var(--app-text-color); font-variant-numeric: tabular-nums; }
    .add {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--app-primary-50);
      color: var(--app-primary-700);
      transition: background 0.15s, color 0.15s;
      i { font-size: 1rem; }
    }
  `,
})
export class ProductCard {
  readonly item = input.required<MenuItem>();
  /** Price on the current ticket (app orders are marked up). */
  readonly price = input.required<number>();
  /** How many are already in the order. */
  readonly count = input(0);
  readonly disabled = input(false);
  readonly picked = output<MenuItem>();

  readonly imageFailed = signal(false);
  /** Shown when the dish has no photo: the first letters of its first two words. */
  readonly initials = computed(() =>
    this.item()
      .name.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join(''),
  );
  /** A soft colour per category, so dishes of one category look alike when there is no photo. */
  readonly hue = computed(() => (this.item().menuCategoryId * 67) % 360);
  readonly hasOptions = computed(() => (this.item().modifierGroups ?? []).some((g) => g.options.length > 0));
}
