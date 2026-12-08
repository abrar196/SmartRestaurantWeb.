import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, of } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { OutletListItem, OutletSalesSummary } from '../../core/api/api.models';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { BD_MOBILE, addDays, dhakaBusinessDate } from '../../core/time/business-time';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppButton, AppDialog, AppInput, AppSelect, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { fromTimeInput, timeLabel, toTimeInput } from './admin-rules';

type Range = 'today' | '7d' | '30d';

interface Form {
  name: string;
  outletType: string;
  openTime: string;
  closeTime: string;
  avgDiningMinutes: number;
  address: string;
  phone: string;
  copySettings: boolean;
}

export const OUTLET_TYPES = [
  { value: 'Restaurant', label: 'Restaurant', icon: 'mi mi-storefront' },
  { value: 'Cafe', label: 'Café', icon: 'mi mi-storefront' },
  { value: 'Bar', label: 'Bar', icon: 'mi mi-storefront' },
  { value: 'Banquet', label: 'Banquet hall', icon: 'mi mi-apartment' },
  { value: 'RoomService', label: 'Room service', icon: 'mi mi-room_service' },
];

/**
 * Multi-outlet: every outlet of the hotel side by side (sales and expenses), and, with outlet.admin,
 * opening, editing, closing and re-opening outlets. Day-to-day work still happens in one outlet at a time;
 * use the outlet switcher in the top bar to move between them.
 */
@Component({
  selector: 'app-outlets-page',
  imports: [FormsModule, AppButton, AppDialog, AppInput, AppSelect, MatSlideToggle, TakaPipe],
  templateUrl: './outlets-page.html',
  styleUrls: ['./admin-shared.scss', './outlets-page.scss'],
})
export class OutletsPage {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly canAdmin = this.auth.hasPermission(Permission.OutletAdmin);
  readonly canReports = this.auth.hasPermission(Permission.ReportView);
  readonly types = OUTLET_TYPES;
  readonly timeLabel = timeLabel;

  readonly outlets = signal<OutletListItem[]>([]);
  readonly loading = signal(true);
  readonly range = signal<Range>('today');
  readonly summary = signal<OutletSalesSummary | null>(null);
  readonly loadingSales = signal(false);

  readonly editing = signal<OutletListItem | 'new' | null>(null);
  readonly saving = signal(false);
  readonly confirmClose = signal<OutletListItem | null>(null);
  form: Form = this.blank();

  readonly counts = computed(() => {
    const list = this.outlets();
    return { open: list.filter((o) => o.isActive).length, closed: list.filter((o) => !o.isActive).length };
  });

  /** Sales rows keyed by outlet, for the cards. */
  readonly salesById = computed(() => new Map((this.summary()?.outlets ?? []).map((r) => [r.outletId, r])));
  /** Largest outlet's sales, for the share bars. */
  readonly topSales = computed(() => Math.max(1, ...(this.summary()?.outlets ?? []).map((r) => r.grandTotal)));

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api
      .outlets()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.outlets.set(list),
        error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load outlets', detail: toApiError(e).message }),
      });
    this.loadSales();
  }

  setRange(r: Range): void {
    this.range.set(r);
    this.loadSales();
  }

  rangeLabel(): string {
    return { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' }[this.range()];
  }

  loadSales(): void {
    if (!this.canReports) return;
    const to = dhakaBusinessDate();
    const from = this.range() === 'today' ? to : addDays(to, this.range() === '7d' ? -6 : -29);
    this.loadingSales.set(true);
    this.api
      .outletSalesSummary(from, to)
      .pipe(
        catchError((e) => {
          this.toast.add({ severity: 'error', summary: 'Could not load sales', detail: toApiError(e).message });
          return of(null);
        }),
        finalize(() => this.loadingSales.set(false)),
      )
      .subscribe((s) => this.summary.set(s));
  }

  typeLabel(t: string): string {
    return this.types.find((x) => x.value === t)?.label ?? t;
  }

  share(outletId: number): number {
    return Math.round(((this.salesById().get(outletId)?.grandTotal ?? 0) / this.topSales()) * 100);
  }

  // ----- Create / edit -----
  private blank(): Form {
    return { name: '', outletType: 'Restaurant', openTime: '11:00', closeTime: '23:00', avgDiningMinutes: 90, address: '', phone: '', copySettings: true };
  }

  openNew(): void {
    this.form = this.blank();
    this.editing.set('new');
  }

  open(o: OutletListItem): void {
    if (!this.canAdmin) return;
    this.form = {
      name: o.name,
      outletType: o.outletType,
      openTime: toTimeInput(o.openTime),
      closeTime: toTimeInput(o.closeTime),
      avgDiningMinutes: o.avgDiningMinutes,
      address: o.address ?? '',
      phone: o.phone ?? '',
      copySettings: false,
    };
    this.editing.set(o);
  }

  close(): void {
    this.editing.set(null);
  }

  current(): OutletListItem | null {
    const e = this.editing();
    return e && e !== 'new' ? e : null;
  }

  error(): string | null {
    const f = this.form;
    if (!f.name.trim()) return 'Enter the outlet name.';
    const clash = this.outlets().find((o) => o.name.trim().toLowerCase() === f.name.trim().toLowerCase() && o.outletId !== this.current()?.outletId);
    if (clash) return `An outlet called ${clash.name} already exists.`;
    if (!f.openTime || !f.closeTime) return 'Enter opening and closing time.';
    if (f.openTime === f.closeTime) return 'Opening and closing time cannot be the same.';
    if (!(f.avgDiningMinutes >= 15 && f.avgDiningMinutes <= 480)) return 'Average dining time must be 15–480 minutes.';
    if (f.phone.trim() && !BD_MOBILE.test(f.phone.replace(/[\s-]/g, ''))) return 'Use a Bangladesh mobile number, e.g. 01712345678.';
    return null;
  }

  save(): void {
    if (this.error() || this.saving()) return;
    const f = this.form;
    const body = {
      name: f.name.trim(),
      outletType: f.outletType,
      openTime: fromTimeInput(f.openTime),
      closeTime: fromTimeInput(f.closeTime),
      avgDiningMinutes: f.avgDiningMinutes,
      address: f.address.trim() || null,
      phone: f.phone.replace(/[\s-]/g, '') || null,
    };
    const existing = this.current();
    this.saving.set(true);
    const call = existing ? this.api.updateOutletById(existing.outletId, body) : this.api.createOutlet({ ...body, copySettingsFromCurrent: f.copySettings });
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => {
        this.toast.add({
          severity: 'success',
          summary: existing ? 'Outlet saved' : `${saved.name} opened`,
          detail: existing ? undefined : 'Switch to it from the top bar to set up its floor, menu and staff.',
          life: 6000,
        });
        this.close();
        this.load();
        this.auth.reloadOutlets().pipe(catchError(() => of([]))).subscribe();
      },
      error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
    });
  }

  // ----- Close / re-open -----
  askClose(o: OutletListItem): void {
    this.confirmClose.set(o);
  }

  setActive(o: OutletListItem, active: boolean): void {
    this.saving.set(true);
    this.api
      .setOutletActive(o.outletId, active)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.confirmClose.set(null);
          this.toast.add({ severity: 'success', summary: active ? `${o.name} re-opened` : `${o.name} closed`, life: 4000 });
          this.load();
          this.auth.reloadOutlets().pipe(catchError(() => of([]))).subscribe();
        },
        error: (e) => this.toast.add({ severity: 'error', summary: active ? 'Not re-opened' : 'Not closed', detail: toApiError(e).message, life: 6000 }),
      });
  }
}
