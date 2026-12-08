import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from '../../../../core/api/api.models';
import { AppInput } from '../../../../shared/ui';
import { PosOrderStore } from '../../state/pos-order.store';
import { MenuCategoryList } from '../menu-category-list/menu-category-list';
import { MenuProductGrid } from '../menu-product-grid/menu-product-grid';
import { ProductCustomizer } from '../product-customizer/product-customizer';

/**
 * Menu view: search and category tabs on top, dishes below. Dishes can always be tapped (menu first): the order
 * panel decides where they go. Tapping a dish adds it, or opens its options first.
 */
@Component({
  selector: 'app-menu-panel',
  imports: [FormsModule, AppInput, MenuCategoryList, MenuProductGrid, ProductCustomizer],
  template: `
    <section class="panel">
      <div class="top">
        <app-menu-category-list [categories]="categories()" [selected]="categoryId()" (selectedChange)="categoryId.set($event)" />
        <span class="app-iconfield search">
          <i class="mi mi-search"></i>
          <input appInput type="search" placeholder="Search dishes or code" aria-label="Search the menu" [ngModel]="search()"
            (ngModelChange)="search.set($event)" class="w-full" />
        </span>
      </div>

      <div class="scroll">
        <app-menu-product-grid [items]="items()" [priceFor]="priceFor" [countFor]="countFor" [loading]="store.loading()"
          [emptyText]="search() ? 'No dish matches “' + search() + '”.' : 'No dishes in this category.'" (picked)="pick($event)" />
      </div>
    </section>

    <app-product-customizer [item]="customizing()" [app]="store.selectedApp()" (added)="addWithOptions($event)"
      (closed)="customizing.set(null)" />
  `,
  styleUrl: '../_pos-panel.scss',
  styles: `
    :host { overflow: hidden; }
    .panel { display: flex; flex-direction: column; height: 100%; padding: 0; }
    .top {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.85rem 1rem 0.75rem;
      border-bottom: 1px solid var(--app-surface-100);
    }
    app-menu-category-list { flex: 1; min-width: 0; }
    .search { flex: 0 0 240px; }
    .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 1rem; }
    @media (max-width: 900px) {
      .top { flex-direction: column-reverse; align-items: stretch; }
      .search { flex: none; }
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

  readonly priceFor = (menuPrice: number) => this.store.priceFor(menuPrice);
  readonly countFor = (menuItemId: number) => this.store.countInCart(menuItemId);

  pick(item: MenuItem): void {
    if (!item.isOrderableNow) return;
    if (this.store.needsChoice(item)) this.customizing.set(item);
    else this.store.addToCart(item);
  }

  addWithOptions(e: { item: MenuItem; optionIds: number[] }): void {
    if (this.store.addToCart(e.item, e.optionIds)) this.customizing.set(null);
  }
}
