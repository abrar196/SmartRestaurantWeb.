import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from '../../../../core/api/api.models';
import { AppInput } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { MenuCategoryList } from '../menu-category-list/menu-category-list';
import { MenuProductGrid } from '../menu-product-grid/menu-product-grid';
import { ProductCustomizer } from '../product-customizer/product-customizer';

/** Middle area: search, categories and dishes. Tapping a dish adds it, or opens its options first. */
@Component({
  selector: 'app-menu-panel',
  imports: [FormsModule, AppInput, MenuCategoryList, MenuProductGrid, ProductCustomizer],
  template: `
    <section class="panel">
      <div class="toolbar">
        <span class="app-iconfield search">
          <i class="mi mi-search"></i>
          <input appInput type="search" placeholder="Search name or code" aria-label="Search the menu" [ngModel]="search()"
            (ngModelChange)="search.set($event)" class="w-full" />
        </span>
      </div>

      <app-menu-category-list [categories]="categories()" [selected]="categoryId()" (selectedChange)="categoryId.set($event)" />

      @if (!canAdd()) {
        <p class="hint"><i class="mi mi-info"></i> Pick a table or a takeaway to start an order.</p>
      }

      <app-menu-product-grid [items]="items()" [priceFor]="priceFor" [loading]="store.loading()" [disabled]="!canAdd()"
        [emptyText]="search() ? 'No dish matches “' + search() + '”.' : 'No dishes in this category.'" (picked)="pick($event)" />
    </section>

    <app-product-customizer [item]="customizing()" [app]="store.selectedApp()" (added)="addWithOptions($event)"
      (closed)="customizing.set(null)" />
  `,
  styleUrl: '../_pos-panel.scss',
  styles: `
    .toolbar { margin-bottom: 0.75rem; }
    app-menu-category-list { display: block; margin-bottom: 0.75rem; }
    .hint {
      padding: 0.5rem 0.75rem;
      border-radius: 6px;
      background: var(--app-blue-50);
      color: var(--app-blue-800);
      font-size: 0.875rem;
    }
  `,
})
export class MenuPanel {
  readonly store = inject(PosOrderStore);

  readonly search = signal('');
  /** null = all categories. */
  readonly categoryId = signal<number | null>(null);
  readonly customizing = signal<MenuItem | null>(null);

  readonly categories = computed(() => [...(this.store.menu()?.categories ?? [])].sort((a, b) => a.sortOrder - b.sortOrder));

  readonly items = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.categoryId();
    return this.categories()
      .filter((c) => q !== '' || cat === null || c.menuCategoryId === cat)
      .flatMap((c) => c.items)
      .filter((i) => q === '' || i.name.toLowerCase().includes(q) || i.itemCode.toLowerCase().includes(q) || (i.nameBn ?? '').includes(q));
  });

  readonly canAdd = computed(() => this.store.selectedSession() !== null);
  readonly priceFor = (menuPrice: number) => this.store.priceFor(menuPrice);

  pick(item: MenuItem): void {
    if (!this.canAdd() || !item.isOrderableNow) return;
    if (this.store.needsChoice(item)) this.customizing.set(item);
    else this.store.addToCart(item);
  }

  addWithOptions(e: { item: MenuItem; optionIds: number[] }): void {
    if (this.store.addToCart(e.item, e.optionIds)) this.customizing.set(null);
  }
}
