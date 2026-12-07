import { Component, input, output } from '@angular/core';
import { MenuCategory } from '../../../../core/api/api.models';

/** Category chips. null = all categories. */
@Component({
  selector: 'app-menu-category-list',
  template: `
    <div class="chips" role="tablist" aria-label="Menu categories">
      <button type="button" role="tab" class="chip" [class.active]="selected() === null" [attr.aria-selected]="selected() === null"
        (click)="selectedChange.emit(null)">
        All <span class="count">{{ total() }}</span>
      </button>
      @for (c of categories(); track c.menuCategoryId) {
        <button type="button" role="tab" class="chip" [class.active]="selected() === c.menuCategoryId"
          [attr.aria-selected]="selected() === c.menuCategoryId" (click)="selectedChange.emit(c.menuCategoryId)">
          {{ c.name }} <span class="count">{{ c.items.length }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    .chips {
      display: flex;
      gap: 0.375rem;
      overflow-x: auto;
      padding-bottom: 0.25rem;
      scrollbar-width: thin;
    }
    .chip {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.45rem 0.85rem;
      min-height: 40px;
      border-radius: 999px;
      border: 1px solid var(--app-surface-300);
      background: var(--app-surface-0);
      cursor: pointer;
      font: inherit;
      font-size: 0.875rem;
      white-space: nowrap;
      &.active {
        background: var(--app-primary-color);
        border-color: var(--app-primary-color);
        color: var(--app-primary-contrast-color);
      }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
    }
    .count {
      font-size: 0.7rem;
      opacity: 0.7;
    }
  `,
})
export class MenuCategoryList {
  readonly categories = input.required<MenuCategory[]>();
  readonly selected = input<number | null>(null);
  readonly selectedChange = output<number | null>();

  total(): number {
    return this.categories().reduce((sum, c) => sum + c.items.length, 0);
  }
}
