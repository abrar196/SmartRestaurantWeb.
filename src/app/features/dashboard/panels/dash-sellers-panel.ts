import { Component, computed, input, signal } from '@angular/core';
import { TakaPipe } from '../../../shared/pipes/taka.pipe';
import { AppSkeleton } from '../../../shared/ui';
import { SellerSort, TopItem, rankTopItems } from '../dashboard-utils';

/** Top six dishes of the range, ranked by quantity, revenue or profit. */
@Component({
  selector: 'app-dash-sellers-panel',
  imports: [AppSkeleton, TakaPipe],
  template: `
    <section class="card panel">
      <header>
        <h2><i class="mi mi-star"></i> Best sellers</h2>
        <div class="seg sm" role="group" aria-label="Rank best sellers by">
          <button type="button" [class.on]="sort() === 'quantitySold'" (click)="sort.set('quantitySold')">Qty</button>
          <button type="button" [class.on]="sort() === 'revenue'" (click)="sort.set('revenue')">Revenue</button>
          <button type="button" [class.on]="sort() === 'profit'" (click)="sort.set('profit')">Profit</button>
        </div>
      </header>
      @if (items() === null) {
        <app-skeleton height="10rem" />
      }
      @for (i of ranked(); track i.menuItemId; let idx = $index) {
        <div class="top">
          <span class="rank" [class.gold]="idx === 0">{{ idx + 1 }}</span>
          <div class="top-main">
            <div class="top-line">
              <span class="name">{{ i.itemName }}</span>
              <strong class="tabular">
                @switch (sort()) {
                  @case ('quantitySold') { {{ i.quantitySold }} sold }
                  @case ('revenue') { {{ i.revenue | taka }} }
                  @case ('profit') { {{ i.profit | taka }} }
                }
              </strong>
            </div>
            <div class="bar soft"><span [style.width.%]="i.pct"></span></div>
            <small class="muted">{{ i.quantitySold }} sold · {{ i.revenue | taka }} revenue · {{ i.profit | taka }} profit</small>
          </div>
        </div>
      } @empty {
        @if (items() !== null) { <div class="calm"><i class="mi mi-menu_book"></i><p>Best sellers will appear here</p></div> }
      }
    </section>
  `,
  styleUrl: './dash-sellers-panel.scss',
})
export class DashSellersPanel {
  /** The range's top items; `null` while loading. */
  readonly items = input<TopItem[] | null>(null);
  readonly sort = signal<SellerSort>('quantitySold');
  readonly ranked = computed(() => rankTopItems(this.items() ?? [], this.sort()));
}
