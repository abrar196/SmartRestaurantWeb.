import { Component, inject, signal } from '@angular/core';
import { CartLine, MAX_LINE_QUANTITY } from '../../models/pos.models';
import { PosOrderStore } from '../../state/pos-order.store';
import { CartItem } from '../cart-item/cart-item';

/** The new items, not yet sent. One line open at a time for spice, note and allergy. */
@Component({
  selector: 'app-order-cart',
  imports: [CartItem],
  template: `
    @for (line of store.cart(); track line.uid) {
      <app-cart-item [line]="line" [expanded]="expanded() === line.uid" (toggle)="toggle(line.uid)" (changed)="change(line, $event)"
        (removed)="store.removeCartLine(line.uid)" />
    } @empty {
      <div class="empty-cart">
        <i class="mi mi-add_shopping_cart"></i>
        <p>Tap dishes to add them.</p>
      </div>
    }
  `,
  styles: `
    .empty-cart {
      text-align: center;
      padding: 1.25rem 0;
      color: var(--app-text-muted-color);
      i { font-size: 1.75rem; opacity: 0.5; }
      p { margin: 0.25rem 0 0; font-size: 0.875rem; }
    }
  `,
})
export class OrderCart {
  readonly store = inject(PosOrderStore);
  readonly expanded = signal<string | null>(null);

  toggle(uid: string): void {
    this.expanded.update((v) => (v === uid ? null : uid));
  }

  change(line: CartLine, patch: Partial<CartLine>): void {
    if (patch.quantity !== undefined) patch = { ...patch, quantity: Math.max(0, Math.min(patch.quantity, MAX_LINE_QUANTITY)) };
    this.store.updateCartLine(line.uid, patch);
  }
}
