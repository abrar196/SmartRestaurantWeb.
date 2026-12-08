import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { concat, finalize, toArray } from 'rxjs';
import { KitchenStation, KitchenStationRequest } from '../../core/api/api.models';
import { OpsApiService } from '../../core/api/ops-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { AppButton, AppDialog, AppInput, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';

interface Form {
  name: string;
  targetPrepMinutes: number;
  isActive: boolean;
}

/** Common stations in Bangladeshi kitchens, offered as one-tap names when adding. */
export const STATION_SUGGESTIONS = ['Tandoor', 'Grill & Kebab', 'Chinese / Wok', 'Biryani & Rice', 'Fry Station', 'Dessert', 'Tea & Coffee', 'Juice Bar', 'Bakery'];

/** Station rules, kept here so they can be unit tested. Mirrors KitchenService. */
export function stationError(f: Form, others: KitchenStation[]): string | null {
  const name = f.name.trim();
  if (!name) return 'Enter the station name.';
  if (name.length > 100) return 'Use at most 100 characters.';
  if (others.some((s) => s.name.trim().toLowerCase() === name.toLowerCase())) return `A station called ${name} already exists.`;
  if (!Number.isInteger(f.targetPrepMinutes) || f.targetPrepMinutes < 1 || f.targetPrepMinutes > 240) return 'Target time must be 1–240 minutes.';
  return null;
}

/**
 * Kitchen stations of the outlet you are working in: where orders are sent and which screen shows them.
 * Stations are never deleted (old tickets stay linked to them); switch one off instead.
 */
@Component({
  selector: 'app-stations-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, MatSlideToggle],
  templateUrl: './stations-page.html',
  styleUrls: ['../admin/admin-shared.scss', './stations-page.scss'],
})
export class StationsPage {
  private readonly api = inject(OpsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly outletName = computed(() => this.auth.user()?.outletName ?? 'this outlet');
  readonly suggestions = STATION_SUGGESTIONS;

  readonly stations = signal<KitchenStation[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly editing = signal<KitchenStation | 'new' | null>(null);
  form: Form = this.blank();

  readonly sorted = computed(() =>
    [...this.stations()].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)),
  );
  readonly activeCount = computed(() => this.stations().filter((s) => s.isActive).length);
  /** Suggestions not used yet. */
  readonly freeSuggestions = computed(() => {
    const used = new Set(this.stations().map((s) => s.name.trim().toLowerCase()));
    return this.suggestions.filter((n) => !used.has(n.toLowerCase()));
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api
      .listStations()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.stations.set(list),
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load stations', detail: toApiError(e).message }),
      });
  }

  // ----- Add / edit -----
  private blank(): Form {
    return { name: '', targetPrepMinutes: 15, isActive: true };
  }

  openNew(name = ''): void {
    this.form = { ...this.blank(), name };
    this.editing.set('new');
  }

  open(s: KitchenStation): void {
    this.form = { name: s.name, targetPrepMinutes: s.targetPrepMinutes, isActive: s.isActive };
    this.editing.set(s);
  }

  close(): void {
    this.editing.set(null);
  }

  current(): KitchenStation | null {
    const e = this.editing();
    return e && e !== 'new' ? e : null;
  }

  error(): string | null {
    const id = this.current()?.kitchenStationId;
    return stationError(this.form, this.stations().filter((s) => s.kitchenStationId !== id));
  }

  save(): void {
    if (this.error() || this.saving()) return;
    const existing = this.current();
    const nextOrder = Math.max(0, ...this.stations().map((s) => s.displayOrder)) + 1;
    const body: KitchenStationRequest = {
      name: this.form.name.trim(),
      targetPrepMinutes: this.form.targetPrepMinutes,
      displayOrder: existing?.displayOrder ?? nextOrder,
      isActive: this.form.isActive,
    };
    this.saving.set(true);
    (existing ? this.api.updateStation(existing.kitchenStationId, body) : this.api.createStation(body))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          this.stations.update((list) => (existing ? list.map((s) => (s.kitchenStationId === saved.kitchenStationId ? saved : s)) : [...list, saved]));
          this.toast.add({
            severity: 'success',
            summary: existing ? 'Station saved' : `${saved.name} added`,
            detail: existing ? undefined : 'Assign menu items to it on the Menu page so their orders go to this station.',
            life: 5000,
          });
          this.close();
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
      });
  }

  /** Quick on/off from the card. */
  toggleActive(s: KitchenStation, isActive: boolean): void {
    this.api.updateStation(s.kitchenStationId, { name: s.name, targetPrepMinutes: s.targetPrepMinutes, displayOrder: s.displayOrder, isActive }).subscribe({
      next: (saved) => {
        this.stations.update((list) => list.map((x) => (x.kitchenStationId === saved.kitchenStationId ? saved : x)));
        this.toast.add({ severity: 'success', summary: isActive ? `${s.name} switched on` : `${s.name} switched off`, life: 3000 });
      },
      error: (e) => {
        this.stations.update((list) => [...list]); // re-render the toggle back
        this.toast.add({ severity: 'error', summary: 'Not changed', detail: toApiError(e).message, life: 6000 });
      },
    });
  }

  // ----- Order on the kitchen screen -----
  canMove(s: KitchenStation, dir: -1 | 1): boolean {
    const active = this.sorted().filter((x) => x.isActive);
    const i = active.findIndex((x) => x.kitchenStationId === s.kitchenStationId);
    return s.isActive && i + dir >= 0 && i + dir < active.length;
  }

  /** Swaps with the neighbour and renumbers the active stations 1..n so the order is always clean. */
  move(s: KitchenStation, dir: -1 | 1): void {
    if (!this.canMove(s, dir) || this.saving()) return;
    const active = this.sorted().filter((x) => x.isActive);
    const i = active.findIndex((x) => x.kitchenStationId === s.kitchenStationId);
    [active[i], active[i + dir]] = [active[i + dir], active[i]];
    const changed = active.map((x, n) => ({ ...x, displayOrder: n + 1 })).filter((x) => x.displayOrder !== this.stations().find((o) => o.kitchenStationId === x.kitchenStationId)?.displayOrder);
    if (!changed.length) return;
    this.saving.set(true);
    concat(...changed.map((x) => this.api.updateStation(x.kitchenStationId, { name: x.name, targetPrepMinutes: x.targetPrepMinutes, displayOrder: x.displayOrder, isActive: x.isActive })))
      .pipe(toArray(), finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          const byId = new Map(saved.map((x) => [x.kitchenStationId, x]));
          this.stations.update((list) => list.map((x) => byId.get(x.kitchenStationId) ?? x));
        },
        error: (e) => {
          this.toast.add({ severity: 'error', summary: 'Order not saved', detail: toApiError(e).message, life: 6000 });
          this.load();
        },
      });
  }
}
