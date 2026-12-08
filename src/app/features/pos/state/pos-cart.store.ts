import { Injectable, computed, signal } from '@angular/core';
import { MenuItem } from '../../../core/api/api.models';
import { CartLine, MAX_LINE_QUANTITY } from '../models/pos-cart.models';
import {
  AppTerms,
  canMerge,
  cartCount,
  cartSubtotal,
  chosenOptions,
  defaultSelection,
  selectionProblem,
  unitPrice,
  visibleGroups,
} from '../utils/pos-calculation.utils';

/**
 * The new items being put together, before they become an order. Knows nothing about sessions or the API:
 * PosOrderStore turns the cart into an order. Provided by the POS page, so each visit starts empty.
 */
@Injectable()
export class PosCartStore {
  /** Writable for tests and the order store; screens change it through the methods below. */
  readonly lines = signal<CartLine[]>([]);
  readonly subtotal = computed(() => cartSubtotal(this.lines()));
  readonly count = computed(() => cartCount(this.lines()));
  readonly isEmpty = computed(() => this.lines().length === 0);

  /**
   * Kept until the order is created, so a retry after a timeout returns the same order instead of a duplicate.
   * Any change to the cart means a different order, so it gets a new key.
   */
  private key: string | null = null;
  private keyFor: CartLine[] | null = null;

  orderKey(): string {
    if (this.key === null || this.keyFor !== this.lines()) {
      this.key = crypto.randomUUID();
      this.keyFor = this.lines();
    }
    return this.key;
  }

  /**
   * Adds one of the dish. optionIds = the options picked in the customizer; when left out, each required group gets
   * its default (what the server would do too). Returns why it was refused, or null when added.
   */
  add(item: MenuItem, optionIds: readonly number[] | undefined, app: AppTerms | null): string | null {
    if (!item.isOrderableNow) return item.unavailableReason ?? `${item.name} cannot be ordered now.`;
    const groups = visibleGroups(item.modifierGroups);
    const ids = optionIds ? [...optionIds] : defaultSelection(groups);
    const problem = selectionProblem(groups, ids);
    if (problem) return problem;

    const options = chosenOptions(groups, ids, app);
    const chosenIds = options.map((o) => o.menuModifierOptionId);
    const rawOptions = groups.flatMap((g) => g.options).filter((o) => chosenIds.includes(o.menuModifierOptionId));
    this.lines.update((lines) => {
      const same = lines.find((l) => canMerge(l, item.menuItemId, chosenIds));
      if (same) return lines.map((l) => (l === same ? { ...l, quantity: Math.min(l.quantity + 1, MAX_LINE_QUANTITY) } : l));
      return [
        ...lines,
        {
          uid: crypto.randomUUID(),
          menuItemId: item.menuItemId,
          name: item.name,
          nameBn: item.nameBn,
          unitPrice: unitPrice(item.price, rawOptions, app),
          quantity: 1,
          options,
          spiceLevel: null,
          note: '',
          allergy: '',
        },
      ];
    });
    return null;
  }

  /** Quantity 0 removes the line. */
  update(uid: string, patch: Partial<CartLine>): void {
    this.lines.update((lines) =>
      lines
        .map((l) => (l.uid === uid ? { ...l, ...patch, quantity: Math.min(patch.quantity ?? l.quantity, MAX_LINE_QUANTITY) } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  remove(uid: string): void {
    this.lines.update((lines) => lines.filter((l) => l.uid !== uid));
  }

  clear(): void {
    this.lines.set([]);
  }
}
