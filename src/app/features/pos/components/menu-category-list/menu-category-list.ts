import { Component, input, output } from '@angular/core';
import { MenuCategory } from '../../../../core/api/api.models';

/** Category tabs above the dishes. null = all categories. */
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
      gap: 0.3rem;
      overflow-x: auto;
      padding: 0.15rem 0.1rem 0.3rem;
      scrollbar-width: thin;
    }
    .chip {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      min-height: 32px;
      padding: 0 0.65rem;
      border-radius: 8px;
      border: 1px solid transparent;
      background: var(--app-surface-50);
      color: var(--app-text-color);
      cursor: pointer;
      font: inherit;
      font-weight: 600;
      font-size: 0.8rem;
      white-space: nowrap;
      transition: background 0.15s, color 0.15s;
      &:hover:not(.active) { background: var(--app-primary-50); color: var(--app-primary-800); }
      &.active {
        background: var(--app-primary-color);
        color: var(--app-primary-contrast-color);
        box-shadow: 0 3px 8px -4px var(--app-primary-400);
      }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
    }
    .count {
      min-width: 1.2rem;
      padding: 0 0.3rem;
      border-radius: 999px;
      text-align: center;
      font-size: 0.66rem;
      background: rgba(15, 23, 42, 0.06);
    }
    .chip.active .count { background: rgba(255, 255, 255, 0.22); }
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
