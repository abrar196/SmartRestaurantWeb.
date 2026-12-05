import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, catchError, finalize, forkJoin, of, tap } from 'rxjs';
import { KitchenStation, MenuCategory, MenuItem, MenuSchedule, WEEK_DAYS, WeekDay } from '../../core/api/api.models';
import { MenuApiService, formatWeekDays, parseWeekDays } from '../../core/api/menu-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { createPoller } from '../../core/live/poller';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { TakaPipe } from '../../shared/pipes/taka.pipe';

const HIDDEN_REASON = 'Not on the menu.';
const TILE_COLORS = ['#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#3b82f6', '#ec4899', '#14b8a6', '#f97316'];

type ItemState = 'available' | 'scheduled' | 'out' | 'hidden';

interface ItemForm {
  id: number;
  menuCategoryId: number | null;
  kitchenStationId: number | null;
  itemCode: string;
  name: string;
  nameBn: string;
  description: string;
  price: number | null;
  prepMinutes: number;
  imageUrl: string;
  isActive: boolean;
}

interface ScheduleForm {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  days: WeekDay[];
  isActive: boolean;
}

/** Menu management: categories, items (price, Bangla name, station, prep time), visibility and time schedules. */
@Component({
  selector: 'app-menu-page',
  imports: [
    FormsModule,
    ButtonModule,
    DialogModule,
    IconFieldModule,
    InputIconModule,
    InputNumberModule,
    InputTextModule,
    SelectModule,
    TextareaModule,
    ToggleSwitchModule,
    TooltipModule,
    LiveIndicator,
    TakaPipe,
  ],
  templateUrl: './menu-page.html',
  styleUrl: './menu-page.scss',
})
export class MenuPage {
  private readonly api = inject(MenuApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);

  readonly canEdit = this.auth.hasPermission(Permission.MenuManage);
  readonly weekDays = WEEK_DAYS;

  readonly categories = signal<MenuCategory[]>([]);
  readonly items = signal<MenuItem[]>([]);
  readonly stations = signal<KitchenStation[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);

  readonly categoryId = signal<number | 'hidden' | null>(null);
  readonly search = signal('');
  readonly stateFilter = signal<ItemState | null>(null);

  readonly poller = createPoller(() => this.load(), 60_000);

  // ----- Derived -----
  readonly sortedCategories = computed(() => [...this.categories()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)));
  private readonly activeCategoryIds = computed(() => new Set(this.categories().map((c) => c.menuCategoryId)));
  readonly stationName = computed(() => new Map(this.stations().map((s) => [s.kitchenStationId, s.name])));

  readonly counts = computed(() => {
    const c = { all: 0, available: 0, scheduled: 0, out: 0, hidden: 0 };
    for (const i of this.items()) {
      c.all++;
      c[this.state(i)]++;
    }
    return c;
  });

  readonly perCategory = computed(() => {
    const m = new Map<number, number>();
    for (const i of this.items()) m.set(i.menuCategoryId, (m.get(i.menuCategoryId) ?? 0) + 1);
    return m;
  });

  readonly hiddenCategoryCount = computed(() => this.items().filter((i) => !this.activeCategoryIds().has(i.menuCategoryId)).length);

  readonly visibleItems = computed(() => {
    const cat = this.categoryId();
    const q = this.search().trim().toLowerCase();
    const st = this.stateFilter();
    return this.items()
      .filter((i) => (cat === null ? true : cat === 'hidden' ? !this.activeCategoryIds().has(i.menuCategoryId) : i.menuCategoryId === cat))
      .filter((i) => !q || i.name.toLowerCase().includes(q) || i.itemCode.toLowerCase().includes(q) || (i.nameBn ?? '').includes(this.search().trim()))
      .filter((i) => st === null || this.state(i) === st)
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  private load(): Observable<unknown> {
    return forkJoin({ menu: this.api.getMenu(), items: this.api.listAllItems(), stations: this.api.listStations().pipe(catchError(() => of([] as KitchenStation[]))) }).pipe(
      tap(({ menu, items, stations }) => {
        this.categories.set(menu.categories);
        this.items.set(items);
        this.stations.set(stations);
        this.loaded.set(true);
      }),
    );
  }

  // ----- View helpers -----
  state(i: MenuItem): ItemState {
    if (i.isOrderableNow) return 'available';
    if (i.unavailableReason === HIDDEN_REASON) return 'hidden';
    if (i.unavailableReason?.toLowerCase().includes('stock')) return 'out';
    return 'scheduled';
  }

  stateLabel(i: MenuItem): string {
    switch (this.state(i)) {
      case 'available': return 'Available now';
      case 'hidden': return 'Hidden';
      case 'out': return 'Out of stock';
      default: return i.unavailableReason ?? 'Not now';
    }
  }

  tileColor(i: MenuItem): string {
    return TILE_COLORS[i.menuCategoryId % TILE_COLORS.length];
  }

  initials(i: MenuItem): string {
    return i.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  }

  categoryName(id: number): string {
    return this.categories().find((c) => c.menuCategoryId === id)?.name ?? 'Hidden category';
  }

  // ----- Item editor -----
  readonly itemOpen = signal(false);
  itemForm: ItemForm = this.emptyItem();
  readonly schedules = signal<MenuSchedule[]>([]);

  private emptyItem(): ItemForm {
    const cat = this.categoryId();
    return {
      id: 0,
      menuCategoryId: typeof cat === 'number' ? cat : (this.sortedCategories()[0]?.menuCategoryId ?? null),
      kitchenStationId: this.stations()[0]?.kitchenStationId ?? null,
      itemCode: '',
      name: '',
      nameBn: '',
      description: '',
      price: null,
      prepMinutes: 15,
      imageUrl: '',
      isActive: true,
    };
  }

  newItem(): void {
    this.itemForm = this.emptyItem();
    this.schedules.set([]);
    this.itemOpen.set(true);
  }

  editItem(i: MenuItem): void {
    if (!this.canEdit) return;
    this.itemForm = {
      id: i.menuItemId,
      menuCategoryId: i.menuCategoryId,
      kitchenStationId: i.kitchenStationId,
      itemCode: i.itemCode,
      name: i.name,
      nameBn: i.nameBn ?? '',
      description: i.description ?? '',
      price: i.price,
      prepMinutes: i.prepMinutes,
      imageUrl: i.imageUrl ?? '',
      isActive: this.state(i) !== 'hidden',
    };
    this.itemOpen.set(true);
    this.schedules.set([]);
    this.api.listSchedules(i.menuItemId).subscribe({ next: (s) => this.schedules.set(s), error: () => {} });
  }

  itemValid(): boolean {
    const f = this.itemForm;
    return !!f.name.trim() && !!f.menuCategoryId && !!f.kitchenStationId && !!f.price && f.price > 0 && (f.id > 0 || !!f.itemCode.trim());
  }

  saveItem(): void {
    if (!this.itemValid()) return;
    const f = this.itemForm;
    const body = {
      menuCategoryId: f.menuCategoryId!,
      kitchenStationId: f.kitchenStationId!,
      name: f.name.trim(),
      nameBn: f.nameBn.trim() || null,
      description: f.description.trim() || null,
      price: f.price!,
      prepMinutes: f.prepMinutes,
      imageUrl: f.imageUrl.trim() || null,
    };
    const call = f.id ? this.api.updateItem(f.id, { ...body, isActive: f.isActive }) : this.api.createItem({ ...body, itemCode: f.itemCode.trim() });
    this.run(call, f.id ? `${body.name} saved.` : `${body.name} added to the menu.`, (saved) => {
      if (!f.id) {
        // Stay open so schedules can be added straight away.
        this.itemForm = { ...f, id: (saved as MenuItem).menuItemId };
      } else {
        this.itemOpen.set(false);
      }
    });
  }

  // ----- Schedules -----
  readonly scheduleOpen = signal(false);
  scheduleForm: ScheduleForm = this.emptySchedule();

  private emptySchedule(): ScheduleForm {
    return { id: 0, name: '', startDate: '', endDate: '', startTime: '', endTime: '', days: [...WEEK_DAYS], isActive: true };
  }

  newSchedule(): void {
    this.scheduleForm = this.emptySchedule();
    this.scheduleOpen.set(true);
  }

  editSchedule(s: MenuSchedule): void {
    this.scheduleForm = {
      id: s.menuScheduleId,
      name: s.name,
      startDate: s.startDate ?? '',
      endDate: s.endDate ?? '',
      startTime: s.startTime?.slice(0, 5) ?? '',
      endTime: s.endTime?.slice(0, 5) ?? '',
      days: parseWeekDays(s.days),
      isActive: s.isActive,
    };
    this.scheduleOpen.set(true);
  }

  toggleDay(d: WeekDay): void {
    const days = this.scheduleForm.days;
    this.scheduleForm.days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
  }

  scheduleError(): string | null {
    const f = this.scheduleForm;
    if (!f.name.trim()) return 'Give it a name, e.g. "Breakfast" or "Iftar".';
    if (!f.days.length) return 'Choose at least one day.';
    if ((f.startTime && !f.endTime) || (!f.startTime && f.endTime)) return 'Set both start and end time, or neither.';
    if (f.startTime && f.endTime && f.endTime <= f.startTime) return 'End time must be after start time (same day).';
    if (f.startDate && f.endDate && f.endDate < f.startDate) return 'End date must be after start date.';
    return null;
  }

  saveSchedule(): void {
    if (this.scheduleError() || !this.itemForm.id) return;
    const f = this.scheduleForm;
    const body = {
      name: f.name.trim(),
      startDate: f.startDate || null,
      endDate: f.endDate || null,
      startTime: f.startTime ? `${f.startTime}:00` : null,
      endTime: f.endTime ? `${f.endTime}:00` : null,
      days: formatWeekDays(f.days),
      isActive: f.isActive,
    };
    const call = f.id ? this.api.updateSchedule(f.id, body) : this.api.createSchedule(this.itemForm.id, body);
    this.run(call, 'Schedule saved.', () => {
      this.scheduleOpen.set(false);
      this.reloadSchedules();
    });
  }

  deleteSchedule(s: MenuSchedule): void {
    if (!confirm(`Delete schedule "${s.name}"? The item becomes available all day again unless other schedules apply.`)) return;
    this.run(this.api.deleteSchedule(s.menuScheduleId), 'Schedule deleted.', () => this.reloadSchedules());
  }

  private reloadSchedules(): void {
    if (this.itemForm.id) this.api.listSchedules(this.itemForm.id).subscribe({ next: (s) => this.schedules.set(s), error: () => {} });
  }

  scheduleSummary(s: MenuSchedule): string {
    const days = parseWeekDays(s.days);
    const dayText = days.length === 7 ? 'Every day' : days.map((d) => d.slice(0, 3)).join(', ');
    const time = s.startTime && s.endTime ? ` · ${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}` : '';
    const dates = s.startDate || s.endDate ? ` · ${s.startDate ?? '…'} to ${s.endDate ?? '…'}` : '';
    return dayText + time + dates;
  }

  // ----- Categories -----
  readonly categoryOpen = signal(false);
  categoryForm = { id: 0, name: '', nameBn: '', sortOrder: 0, isActive: true };

  newCategory(): void {
    const max = Math.max(0, ...this.categories().map((c) => c.sortOrder));
    this.categoryForm = { id: 0, name: '', nameBn: '', sortOrder: max + 10, isActive: true };
    this.categoryOpen.set(true);
  }

  editCategory(c: MenuCategory, ev?: Event): void {
    ev?.stopPropagation();
    this.categoryForm = { id: c.menuCategoryId, name: c.name, nameBn: c.nameBn ?? '', sortOrder: c.sortOrder, isActive: true };
    this.categoryOpen.set(true);
  }

  saveCategory(): void {
    const f = this.categoryForm;
    if (!f.name.trim()) return;
    const body = { name: f.name.trim(), nameBn: f.nameBn.trim() || null, sortOrder: f.sortOrder };
    const call = f.id ? this.api.updateCategory(f.id, { ...body, isActive: f.isActive }) : this.api.createCategory(body);
    this.run(call, f.id ? 'Category saved.' : `Category "${body.name}" added.`, () => this.categoryOpen.set(false));
  }

  // ----- Helpers -----
  private run<T>(call: Observable<T>, ok: string, after?: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (v) => {
          this.toast.add({ severity: 'success', summary: 'Saved', detail: ok, life: 3000 });
          after?.(v);
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Could not save', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
