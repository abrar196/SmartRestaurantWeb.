import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DrawerModule } from 'primeng/drawer';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, finalize, of, tap } from 'rxjs';
import { StockLevel, StockTransaction, StockTransactionType } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { createPoller } from '../../core/live/poller';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { formatQty, stockFill, unitDecimals, unitShort } from './units';

type Health = 'out' | 'low' | 'ok';

const TX_META: Record<StockTransactionType, { label: string; icon: string }> = {
  OpeningBalance: { label: 'Opening balance', icon: 'pi pi-flag' },
  PurchaseReceipt: { label: 'Received', icon: 'pi pi-truck' },
  Consumption: { label: 'Used in orders', icon: 'pi pi-shopping-cart' },
  Waste: { label: 'Waste', icon: 'pi pi-trash' },
  Adjustment: { label: 'Stock count', icon: 'pi pi-pencil' },
  TransferIn: { label: 'Transfer in', icon: 'pi pi-arrow-down-left' },
  TransferOut: { label: 'Transfer out', icon: 'pi pi-arrow-up-right' },
  SupplierReturn: { label: 'Returned to supplier', icon: 'pi pi-replay' },
};

/** Live stock levels for this outlet: low / out warnings, physical count adjustments, movement history. */
@Component({
  selector: 'app-stock-page',
  imports: [FormsModule, ButtonModule, DialogModule, DrawerModule, IconFieldModule, InputIconModule, InputNumberModule, InputTextModule, TooltipModule, CountUp, LiveIndicator, DhakaPipe],
  templateUrl: './stock-page.html',
  styleUrl: './stock-page.scss',
})
export class StockPage {
  private readonly api = inject(InventoryApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);

  readonly canView = this.auth.hasPermission(Permission.StockView);
  readonly canAdjust = this.auth.hasPermission(Permission.StockAdjust);
  readonly qty = formatQty;
  readonly fill = stockFill;
  readonly unit = unitShort;
  readonly txMeta = TX_META;

  readonly levels = signal<StockLevel[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly search = signal('');
  readonly category = signal<string | null>(null);
  readonly healthFilter = signal<Health | null>(null);
  /** Rows whose numbers changed on the last refresh, to flash them. */
  private readonly prev = new Map<number, number>();
  readonly changed = signal<Set<number>>(new Set());

  readonly poller = createPoller(() => this.load(), 30_000);

  readonly categories = computed(() => [...new Set(this.levels().map((l) => l.category ?? 'Uncategorised'))].sort());
  readonly counts = computed(() => {
    const c = { all: 0, out: 0, low: 0, ok: 0 };
    for (const l of this.levels()) {
      c.all++;
      c[this.health(l)]++;
    }
    return c;
  });

  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.category();
    const h = this.healthFilter();
    const rank: Record<Health, number> = { out: 0, low: 1, ok: 2 };
    return this.levels()
      .filter((l) => !cat || (l.category ?? 'Uncategorised') === cat)
      .filter((l) => !h || this.health(l) === h)
      .filter((l) => !q || l.ingredientName.toLowerCase().includes(q) || (l.ingredientNameBn ?? '').includes(this.search().trim()))
      .sort((a, b) => rank[this.health(a)] - rank[this.health(b)] || a.ingredientName.localeCompare(b.ingredientName));
  });

  private load(): Observable<unknown> {
    if (!this.canView) return of(null);
    return this.api.listStock().pipe(
      tap((list) => {
        const changed = new Set<number>();
        for (const l of list) {
          const before = this.prev.get(l.ingredientId);
          if (before !== undefined && before !== l.quantityOnHand) changed.add(l.ingredientId);
          this.prev.set(l.ingredientId, l.quantityOnHand);
        }
        this.changed.set(changed);
        this.levels.set(list);
        this.loaded.set(true);
      }),
    );
  }

  health(l: StockLevel): Health {
    if (l.quantityAvailable <= 0) return 'out';
    return l.isLow ? 'low' : 'ok';
  }

  // ----- Count / adjust -----
  readonly adjusting = signal<StockLevel | null>(null);
  counted: number | null = null;
  reason = '';
  readonly quickReasons = ['Weekly stock count', 'Monthly stock count', 'Found extra', 'Missing / not found', 'Entry mistake corrected'];

  openAdjust(l: StockLevel): void {
    this.counted = null;
    this.reason = '';
    this.adjusting.set(l);
  }

  decimals(l: StockLevel): number {
    return unitDecimals(l.unit);
  }

  diff(): number | null {
    const l = this.adjusting();
    return l && this.counted !== null ? Math.round((this.counted - l.quantityOnHand) * 1000) / 1000 : null;
  }

  adjustError(): string | null {
    const l = this.adjusting();
    if (!l || this.counted === null) return 'Enter what you counted';
    if (this.counted < l.quantityReserved) return `At least ${formatQty(l.quantityReserved, l.unit)} is reserved for open orders`;
    if (!this.reason.trim()) return 'Give a reason';
    return null;
  }

  saveAdjust(): void {
    const l = this.adjusting();
    if (!l || this.adjustError() || this.busy()) return;
    this.busy.set(true);
    this.api
      .adjust(l.ingredientId, this.counted!, this.reason.trim())
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (s) => {
          this.adjusting.set(null);
          this.toast.add({ severity: 'success', summary: 'Stock updated', detail: `${s.ingredientName}: ${formatQty(s.quantityOnHand, s.unit)}`, life: 3500 });
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 }),
      });
  }

  // ----- History -----
  readonly historyFor = signal<StockLevel | null>(null);
  readonly history = signal<StockTransaction[] | null>(null);

  openHistory(l: StockLevel): void {
    this.historyFor.set(l);
    this.history.set(null);
    this.api.transactions(l.ingredientId).subscribe({
      next: (t) => {
        if (this.historyFor()?.ingredientId === l.ingredientId) this.history.set(t);
      },
      error: (err) => {
        this.history.set([]);
        this.toast.add({ severity: 'error', summary: 'Could not load history', detail: toApiError(err).message, life: 5000 });
      },
    });
  }
}
