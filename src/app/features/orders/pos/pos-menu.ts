import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MenuItem } from '../../../core/api/api.models';
import { TakaPipe } from '../../../shared/pipes/taka.pipe';
import { PosStore } from './pos.store';

/** Middle panel: menu by category with search. Tapping an item adds it to the new order. */
@Component({
  selector: 'app-pos-menu',
  imports: [FormsModule, IconFieldModule, InputIconModule, InputTextModule, TakaPipe],
  templateUrl: './pos-menu.html',
  styleUrl: './pos-menu.scss',
})
export class PosMenu {
  readonly store = inject(PosStore);

  readonly search = signal('');
  /** null = all categories. */
  readonly categoryId = signal<number | null>(null);

  readonly categories = computed(() => [...(this.store.menu()?.categories ?? [])].sort((a, b) => a.sortOrder - b.sortOrder));

  readonly items = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.categoryId();
    return this.categories()
      .filter((c) => q !== '' || cat === null || c.menuCategoryId === cat)
      .flatMap((c) => c.items)
      .filter(
        (i) =>
          q === '' ||
          i.name.toLowerCase().includes(q) ||
          i.itemCode.toLowerCase().includes(q) ||
          (i.nameBn ?? '').includes(q),
      );
  });

  readonly canAdd = computed(() => this.store.selectedSession() !== null);

  add(item: MenuItem): void {
    if (this.canAdd()) this.store.addToCart(item);
  }
}
