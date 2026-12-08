import { Component, computed, effect, input, output, signal } from '@angular/core';
import { MenuItem, ModifierGroup } from '../../../../core/api/api.models';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppDialog } from '../../../../shared/ui';
import { AppTerms, defaultSelection, selectionProblem, ticketPrice, toggleOption, unitPrice, visibleGroups } from '../../utils/pos-calculation.utils';

/** Dialog to choose a dish's options (size, add-ons) before it goes into the cart. */
@Component({
  selector: 'app-product-customizer',
  imports: [AppDialog, AppButton, TakaPipe],
  template: `
    <app-dialog [header]="item()?.name ?? ''" [visible]="item() !== null" (visibleChange)="!$event && closed.emit()" width="440px">
      @if (item(); as it) {
        @if (it.nameBn) { <p class="bn">{{ it.nameBn }}</p> }
        @for (g of groups(); track g.menuModifierGroupId) {
          <fieldset class="group">
            <legend>
              {{ g.name }}
              <small>{{ rule(g) }}</small>
            </legend>
            <div class="options" [attr.role]="g.maxSelect === 1 ? 'radiogroup' : 'group'" [attr.aria-label]="g.name">
              @for (o of g.options; track o.menuModifierOptionId) {
                <button type="button" class="option" [class.on]="isOn(o.menuModifierOptionId)"
                  [attr.role]="g.maxSelect === 1 ? 'radio' : 'checkbox'" [attr.aria-checked]="isOn(o.menuModifierOptionId)"
                  [disabled]="isFull(g) && !isOn(o.menuModifierOptionId)" (click)="toggle(g, o.menuModifierOptionId)">
                  <i class="mi" [class.mi-check_circle]="isOn(o.menuModifierOptionId)" [class.mi-radio_button_unchecked]="!isOn(o.menuModifierOptionId)"></i>
                  <span class="label">{{ o.name }}</span>
                  @if (o.extraPrice > 0) {
                    <span class="extra">+{{ priceOf(o.extraPrice) | taka }}</span>
                  }
                </button>
              }
            </div>
          </fieldset>
        }
        @if (problem(); as p) {
          <p class="problem" role="alert"><i class="mi mi-info"></i> {{ p }}</p>
        }
      }
      <ng-template #footer>
        <app-button label="Cancel" severity="secondary" [text]="true" (clicked)="closed.emit()" />
        <app-button [label]="'Add · ' + (total() | taka)" icon="mi mi-add_shopping_cart" [disabled]="problem() !== null" (clicked)="confirm()" />
      </ng-template>
    </app-dialog>
  `,
  styles: `
    .bn { margin: -0.5rem 0 0.75rem; color: var(--app-text-muted-color); }
    .group {
      border: 0;
      padding: 0;
      margin: 0 0 1rem;
    }
    legend {
      font-weight: 600;
      margin-bottom: 0.45rem;
      small {
        margin-left: 0.4rem;
        font-weight: 400;
        color: var(--app-text-muted-color);
      }
    }
    .options {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      gap: 0.4rem;
    }
    .option {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 48px;
      padding: 0.5rem 0.7rem;
      border-radius: 10px;
      border: 1px solid var(--app-surface-300);
      background: var(--app-surface-0);
      cursor: pointer;
      font: inherit;
      text-align: left;
      i { color: var(--app-text-muted-color); }
      &.on {
        border-color: var(--app-primary-color);
        background: var(--app-primary-50);
        i { color: var(--app-primary-color); }
      }
      &:disabled { opacity: 0.45; cursor: not-allowed; }
      &:focus-visible { outline: 2px solid var(--app-primary-400); outline-offset: 2px; }
    }
    .label { flex: 1; }
    .extra { font-size: 0.85rem; font-weight: 600; color: var(--app-primary-700); }
    .problem {
      margin: 0;
      font-size: 0.875rem;
      color: var(--app-red-700);
    }
  `,
})
export class ProductCustomizer {
  /** The dish to customise; null = closed. */
  readonly item = input<MenuItem | null>(null);
  /** The ticket's delivery-app terms, so the prices shown match what will be charged. */
  readonly app = input<AppTerms | null>(null);
  readonly added = output<{ item: MenuItem; optionIds: number[] }>();
  readonly closed = output<void>();

  readonly groups = computed<ModifierGroup[]>(() => visibleGroups(this.item()?.modifierGroups));
  readonly selected = signal<number[]>([]);
  readonly problem = computed(() => selectionProblem(this.groups(), this.selected()));
  readonly total = computed(() => {
    const it = this.item();
    if (!it) return 0;
    const chosen = this.groups().flatMap((g) => g.options).filter((o) => this.selected().includes(o.menuModifierOptionId));
    return unitPrice(it.price, chosen, this.app());
  });

  constructor() {
    // Each time a dish is opened, start from its defaults.
    effect(() => this.selected.set(defaultSelection(this.groups())));
  }

  isOn(id: number): boolean {
    return this.selected().includes(id);
  }

  /** A multi-choice group at its maximum: the other options are disabled until one is removed. */
  isFull(g: ModifierGroup): boolean {
    return g.maxSelect > 1 && g.options.filter((o) => this.isOn(o.menuModifierOptionId)).length >= g.maxSelect;
  }

  toggle(g: ModifierGroup, id: number): void {
    this.selected.update((s) => toggleOption(g, s, id));
  }

  rule(g: ModifierGroup): string {
    if (g.minSelect >= 1) return 'Required';
    return g.maxSelect === 1 ? 'Optional' : `Optional · up to ${g.maxSelect}`;
  }

  priceOf(extra: number): number {
    return ticketPrice(extra, this.app());
  }

  confirm(): void {
    const it = this.item();
    if (!it || this.problem()) return;
    this.added.emit({ item: it, optionIds: [...this.selected()] });
  }
}
