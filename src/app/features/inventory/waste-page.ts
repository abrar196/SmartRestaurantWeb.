import { RetryKey } from '../../core/http/retry-key';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { IngredientUnit, WASTE_REASONS, WasteReason, WasteRecord } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { addDays } from '../../core/time/business-time';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { formatQty, unitDecimals, unitShort } from './units';
import { AppButton, AppInput, AppNumber, AppSelect, ToastService } from '../../shared/ui';

export const REASON_META: Record<WasteReason, { label: string; icon: string; color: string }> = {
  Spoiled: { label: 'Spoiled', icon: 'mi mi-error', color: '#dc2626' },
  Expired: { label: 'Expired', icon: 'mi mi-event_busy', color: '#ea580c' },
  Overcooked: { label: 'Overcooked / burnt', icon: 'mi mi-light_mode', color: '#d97706' },
  Dropped: { label: 'Dropped', icon: 'mi mi-arrow_downward', color: '#a16207' },
  PrepLoss: { label: 'Prep loss', icon: 'mi mi-settings', color: '#64748b' },
  CustomerReturn: { label: 'Customer returned', icon: 'mi mi-replay', color: '#7c3aed' },
  StaffMeal: { label: 'Staff meal', icon: 'mi mi-group', color: '#0891b2' },
  Complimentary: { label: 'Complimentary', icon: 'mi mi-redeem', color: '#db2777' },
};

interface PickItem {
  ingredientId: number;
  name: string;
  nameBn: string | null;
  unit: IngredientUnit;
  /** Null when this user cannot see stock. */
  available: number | null;
}

/** Record waste fast (ingredient, quantity, reason) and see what it costs. */
@Component({
  selector: 'app-waste-page',
  imports: [FormsModule, AppButton, AppNumber, AppInput, AppSelect, CountUp, LiveIndicator, DhakaPipe, TakaPipe],
  templateUrl: './waste-page.html',
  styleUrl: './waste-page.scss',
})
export class WastePage {
  /** Retrying the same waste entry cannot take the stock out twice. */
  private readonly wasteKey = new RetryKey();
  private readonly api = inject(InventoryApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly clock = inject(ClockService);

  readonly canRecord = this.auth.hasPermission(Permission.WasteRecord);
  readonly canView = this.auth.hasPermission(Permission.StockView);
  readonly reasons = WASTE_REASONS;
  readonly meta = REASON_META;
  readonly qty = formatQty;
  readonly unit = unitShort;

  readonly items = signal<PickItem[]>([]);
  readonly records = signal<WasteRecord[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly lastId = signal<number | null>(null);
  readonly range = signal<'today' | 'week' | 'month'>('today');

  readonly poller = createPoller(() => this.load(), 30_000);

  readonly from = computed(() => {
    const t = this.clock.businessDate();
    return this.range() === 'today' ? t : this.range() === 'week' ? addDays(t, -6) : `${t.slice(0, 8)}01`;
  });

  readonly totalCost = computed(() => this.records().reduce((s, r) => s + r.costAmount, 0));
  readonly byReason = computed(() => {
    const m = new Map<WasteReason, { cost: number; count: number }>();
    for (const r of this.records()) {
      const x = m.get(r.reason) ?? { cost: 0, count: 0 };
      m.set(r.reason, { cost: x.cost + r.costAmount, count: x.count + 1 });
    }
    const max = Math.max(1, ...[...m.values()].map((v) => v.cost));
    return [...m.entries()].map(([reason, v]) => ({ reason, ...v, pct: (v.cost / max) * 100 })).sort((a, b) => b.cost - a.cost);
  });
  readonly topItems = computed(() => {
    const m = new Map<number, { name: string; unit: IngredientUnit; qty: number; cost: number }>();
    for (const r of this.records()) {
      const x = m.get(r.ingredientId) ?? { name: r.ingredientName, unit: r.unit, qty: 0, cost: 0 };
      m.set(r.ingredientId, { ...x, qty: x.qty + r.quantity, cost: x.cost + r.costAmount });
    }
    return [...m.values()].sort((a, b) => b.cost - a.cost).slice(0, 5);
  });

  constructor() {
    effect(() => {
      this.range();
      untracked(() => this.poller.refresh());
    });
  }

  private load(): Observable<unknown> {
    // Stock levels (with availability) if allowed, otherwise the plain ingredient list.
    const items$: Observable<PickItem[]> = this.canView
      ? this.api.listStock().pipe(map((l) => l.map((s) => ({ ingredientId: s.ingredientId, name: s.ingredientName, nameBn: s.ingredientNameBn, unit: s.unit, available: s.quantityAvailable }))))
      : this.api.listIngredients().pipe(map((l) => l.filter((i) => i.isActive).map((i) => ({ ingredientId: i.ingredientId, name: i.name, nameBn: i.nameBn, unit: i.unit, available: null }))));
    const records$ = this.canView ? this.api.listWaste(this.from(), this.clock.businessDate()) : of([] as WasteRecord[]);
    return forkJoin({ items: items$.pipe(catchError(() => of(this.items()))), records: records$ }).pipe(
      tap(({ items, records }) => {
        this.items.set([...items].sort((a, b) => a.name.localeCompare(b.name)));
        this.records.set(records);
        this.loaded.set(true);
      }),
    );
  }

  // ----- Entry -----
  ingredientId: number | null = null;
  quantity: number | null = null;
  reason: WasteReason | null = null;
  notes = '';

  selected(): PickItem | undefined {
    return this.items().find((i) => i.ingredientId === this.ingredientId);
  }

  decimals(): number {
    const s = this.selected();
    return s ? unitDecimals(s.unit) : 3;
  }

  formError(): string | null {
    const s = this.selected();
    if (!s) return 'Pick the ingredient';
    if (!this.quantity || this.quantity <= 0) return 'Enter how much';
    if (s.available !== null && this.quantity > s.available) return `Only ${formatQty(s.available, s.unit)} available`;
    if (!this.reason) return 'Pick a reason';
    return null;
  }

  record(): void {
    if (this.formError() || this.busy()) return;
    this.busy.set(true);
    this.api
      .recordWaste(this.ingredientId!, this.quantity!, this.reason!, this.notes.trim() || null,
        this.wasteKey.for([this.ingredientId, this.quantity, this.reason, this.notes.trim()]))
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (w) => {
          this.wasteKey.done();
          this.lastId.set(w.wasteRecordId);
          this.toast.add({
            severity: 'success',
            summary: 'Waste recorded',
            detail: `${formatQty(w.quantity, w.unit)} ${w.ingredientName} · cost ${w.costAmount.toLocaleString('en-IN')} BDT`,
            life: 4000,
          });
          // Keep the reason for repeated entries; clear the rest.
          this.ingredientId = null;
          this.quantity = null;
          this.notes = '';
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not recorded', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
