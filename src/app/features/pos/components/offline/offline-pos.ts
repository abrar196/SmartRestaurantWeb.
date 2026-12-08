import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { MenuItem } from '../../../../core/api/api.models';
import { offlineTotals } from '../../../../core/offline/offline-bill';
import { LocalSale, OfflineService } from '../../../../core/offline/offline.service';
import { TakaPipe } from '../../../../shared/pipes/taka.pipe';
import { AppButton, AppInput, AppMessage } from '../../../../shared/ui';
import { OfflineReceipt } from './offline-receipt';
import { OfflineSalesList } from './offline-sales-list';

interface CartLine {
  item: MenuItem;
  quantity: number;
  note: string;
}

/**
 * The POS while the server cannot be reached: new takeaway or walk-in dine-in sales, cash only, from the menu saved on this
 * device. Each sale prints a kitchen slip and a provisional receipt, is kept on the device, and syncs when the server is back.
 */
@Component({
  selector: 'app-offline-pos',
  imports: [FormsModule, DatePipe, TakaPipe, AppButton, AppInput, AppMessage, OfflineReceipt, OfflineSalesList],
  templateUrl: './offline-pos.html',
  styleUrl: './offline-pos.scss',
})
export class OfflinePos {
  readonly offline = inject(OfflineService);

  readonly search = signal('');
  readonly categoryId = signal<number | null>(null);
  readonly cart = signal<CartLine[]>([]);
  readonly orderType = signal<'Takeaway' | 'DineIn'>('Takeaway');
  readonly tableLabel = signal('');
  readonly note = signal('');
  readonly tendered = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly printing = signal<LocalSale | null>(null);

  readonly categories = computed(() => [...(this.offline.pack()?.menu.categories ?? [])].sort((a, b) => a.sortOrder - b.sortOrder));
  readonly items = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.categoryId();
    return this.categories()
      .filter((c) => q !== '' || cat === null || c.menuCategoryId === cat)
      .flatMap((c) => c.items)
      .filter((i) => q === '' || i.name.toLowerCase().includes(q) || i.itemCode.toLowerCase().includes(q) || (i.nameBn ?? '').includes(q));
  });

  readonly totals = computed(() => {
    const pack = this.offline.pack();
    return pack ? offlineTotals(this.cart().map((l) => ({ quantity: l.quantity, unitPrice: l.item.price })), pack, this.orderType()) : null;
  });
  readonly change = computed(() => {
    const t = this.totals();
    const paid = this.tendered();
    return t && paid !== null ? paid - t.total : null;
  });
  readonly canComplete = computed(() => {
    const t = this.totals();
    const paid = this.tendered();
    return !this.busy() && this.cart().length > 0 && t !== null && paid !== null && paid >= t.total;
  });

  add(item: MenuItem): void {
    this.error.set(null);
    this.cart.update((lines) => {
      const line = lines.find((l) => l.item.menuItemId === item.menuItemId && !l.note);
      return line
        ? lines.map((l) => (l === line ? { ...l, quantity: Math.min(100, l.quantity + 1) } : l))
        : [...lines, { item, quantity: 1, note: '' }];
    });
  }

  changeQty(line: CartLine, delta: number): void {
    this.cart.update((lines) =>
      lines.map((l) => (l === line ? { ...l, quantity: Math.min(100, l.quantity + delta) } : l)).filter((l) => l.quantity > 0),
    );
  }

  setNote(line: CartLine, note: string): void {
    this.cart.update((lines) => lines.map((l) => (l === line ? { ...l, note } : l)));
  }

  exact(): void {
    this.tendered.set(this.totals()?.total ?? null);
  }

  async complete(): Promise<void> {
    if (!this.canComplete()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const sale = await this.offline.record({
        orderType: this.orderType(),
        tableLabel: this.tableLabel(),
        note: this.note(),
        tendered: this.tendered()!,
        lines: this.cart().map((l) => ({
          menuItemId: l.item.menuItemId,
          name: l.item.name,
          nameBn: l.item.nameBn,
          quantity: l.quantity,
          unitPrice: l.item.price,
          note: l.note,
        })),
      });
      this.cart.set([]);
      this.note.set('');
      this.tableLabel.set('');
      this.tendered.set(null);
      this.print(sale);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save the sale on this device.');
    } finally {
      this.busy.set(false);
    }
  }

  private print(sale: LocalSale): void {
    this.printing.set(sale);
    setTimeout(() => {
      window.print();
      this.printing.set(null);
    }, 50);
  }
}
