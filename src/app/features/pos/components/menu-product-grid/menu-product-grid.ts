import { Component, input, output } from '@angular/core';
import { MenuItem } from '../../../../core/api/api.models';
import { AppSkeleton } from '../../../../shared/ui';
import { ProductCard } from '../product-card/product-card';

/** The dishes to show, as touch-sized tiles. Filtering is done by the parent. */
@Component({
  selector: 'app-menu-product-grid',
  imports: [AppSkeleton, ProductCard],
  template: `
    <div class="grid">
      @if (loading()) {
        @for (n of skeletons; track n) {
          <app-skeleton height="150px" borderRadius="12px" />
        }
      } @else {
        @for (item of items(); track item.menuItemId) {
          <app-product-card [item]="item" [price]="priceFor()(item.price)" [count]="countFor()(item.menuItemId)" [disabled]="disabled()"
            (picked)="picked.emit($event)" />
        } @empty {
          <div class="empty">
            <i class="mi mi-search"></i>
            <p>{{ emptyText() }}</p>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
      gap: 0.55rem;
    }
    .empty {
      grid-column: 1 / -1;
      text-align: center;
      padding: 3rem 1rem;
      color: var(--app-text-muted-color);
      i { font-size: 2.2rem; opacity: 0.5; }
      p { margin: 0.5rem 0 0; }
    }
  `,
})
export class MenuProductGrid {
  readonly items = input.required<MenuItem[]>();
  readonly priceFor = input.required<(menuPrice: number) => number>();
  /** How many of each dish are already in the order (0 = none). */
  readonly countFor = input<(menuItemId: number) => number>(() => 0);
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly emptyText = input('No dishes found.');
  readonly picked = output<MenuItem>();

  readonly skeletons = Array.from({ length: 12 }, (_, i) => i);
}
