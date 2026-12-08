import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, of } from 'rxjs';
import { AdminApiService } from '../../core/api/admin-api.service';
import { Feature, Holiday, Outlet, Setting } from '../../core/api/api.models';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { addDays } from '../../core/time/business-time';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { FEATURE_KEYS, SETTINGS, SettingMeta, businessDayStartUtc, fromTimeInput, openHours, timeLabel, toTimeInput, validateSetting } from './admin-rules';
import { AppButton, AppDialog, AppInput, AppNumber, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';

type Tab = 'outlet' | 'holidays' | 'rules' | 'features';

interface SettingRow extends SettingMeta {
  current: Setting | null;
}

interface PendingChange {
  row: SettingRow;
  value: string;
  when: 'now' | 'date';
  date: string;
}

/** Outlet details & hours, holidays, and the bill/order rules (VAT, service charge, time limits). */
@Component({
  selector: 'app-settings-page',
  imports: [FormsModule, AppButton, AppDialog, AppNumber, AppInput, MatSlideToggle, MatTooltip, DhakaPipe],
  templateUrl: './settings-page.html',
  styleUrls: ['./admin-shared.scss', './settings-page.scss'],
})
export class SettingsPage {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  readonly clock = inject(ClockService);

  readonly canOutlet = this.auth.hasPermission(Permission.OutletManage);
  readonly canSettings = this.auth.hasPermission(Permission.SettingsManage);
  readonly canFeatures = this.auth.hasPermission(Permission.FeaturesManage);
  readonly showFeatures = this.canFeatures || this.canSettings;
  readonly tab = signal<Tab>(this.canOutlet ? 'outlet' : this.canSettings ? 'rules' : 'features');

  // ----- Optional features -----
  readonly features = signal<Feature[]>([]);
  readonly featureBusy = signal<string | null>(null);
  readonly availableFeatures = computed(() => this.features().filter((f) => f.status === 'Available'));
  readonly plannedFeatures = computed(() => this.features().filter((f) => f.status === 'NotBuilt'));

  // ----- Outlet -----
  readonly outlet = signal<Outlet | null>(null);
  outletForm = { name: '', openTime: '', closeTime: '', avgDiningMinutes: 90, address: '', phone: '' };
  readonly savingOutlet = signal(false);
  readonly todayHours = signal<{ isClosed: boolean; reason: string | null; open: string; close: string } | null>(null);

  // ----- Holidays -----
  readonly year = signal(+this.clock.businessDate().slice(0, 4));
  readonly holidays = signal<Holiday[]>([]);
  readonly holidayEdit = signal<Holiday | 'new' | null>(null);
  readonly confirmDelete = signal<Holiday | null>(null);
  readonly savingHoliday = signal(false);
  holidayForm = { holidayDate: '', name: '', isClosed: true, openTime: '', closeTime: '' };
  readonly upcoming = computed(() => this.holidays().filter((h) => h.holidayDate >= this.clock.businessDate()));

  // ----- Rules -----
  readonly settings = signal<Setting[]>([]);
  readonly editingKey = signal<string | null>(null);
  editValue = '';
  readonly pending = signal<PendingChange | null>(null);
  readonly savingSetting = signal(false);

  readonly rows = computed(() => {
    const byKey = new Map(this.settings().map((s) => [s.settingKey, s]));
    const known: SettingRow[] = SETTINGS.map((m) => ({ ...m, current: byKey.get(m.key) ?? null }));
    const other: SettingRow[] = this.settings()
      .filter((s) => !SETTINGS.some((m) => m.key === s.settingKey) && !FEATURE_KEYS.includes(s.settingKey))
      .map((s) => ({ key: s.settingKey, label: s.settingKey, hint: '', kind: 'text', group: 'Guests & alerts', current: s }));
    const all = [...known, ...other];
    return (['Bill', 'Orders', 'Guests & alerts', 'Staff'] as const).map((g) => ({ group: g, rows: all.filter((r) => r.group === g) }));
  });

  readonly tomorrow = computed(() => addDays(this.clock.businessDate(), 1));

  constructor() {
    this.loadOutlet();
    this.loadHolidays();
    this.api.settings().pipe(catchError(() => of([] as Setting[]))).subscribe((s) => this.settings.set(s));
    if (this.showFeatures) this.loadFeatures();
  }

  // ===== Optional features =====
  loadFeatures(): void {
    this.api.features().subscribe({
      next: (list) => this.features.set(list),
      error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load features', detail: toApiError(e).message }),
    });
  }

  setFeature(f: Feature, enabled: boolean): void {
    if (!this.canFeatures || f.status !== 'Available' || this.featureBusy()) return;
    this.featureBusy.set(f.key);
    this.api
      .setFeature(f.key, enabled)
      .pipe(finalize(() => this.featureBusy.set(null)))
      .subscribe({
        next: (saved) => {
          this.features.update((list) => list.map((x) => (x.key === saved.key ? saved : x)));
          this.toast.add({ severity: 'success', summary: `${saved.name} ${saved.enabled ? 'switched on' : 'switched off'}`, life: 3000 });
        },
        error: (e) => {
          this.features.update((list) => [...list]); // put the toggle back
          this.toast.add({ severity: 'error', summary: 'Not changed', detail: toApiError(e).message, life: 6000 });
        },
      });
  }

  // ===== Outlet =====
  loadOutlet(): void {
    this.api.outlet().subscribe({
      next: (o) => {
        this.outlet.set(o);
        this.outletForm = { name: o.name, openTime: toTimeInput(o.openTime), closeTime: toTimeInput(o.closeTime), avgDiningMinutes: o.avgDiningMinutes, address: o.address ?? '', phone: o.phone ?? '' };
      },
      error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load outlet', detail: toApiError(e).message }),
    });
    this.loadTodayHours();
  }

  private loadTodayHours(): void {
    this.api.outletHours(this.clock.businessDate()).pipe(catchError(() => of(null))).subscribe((h) => this.todayHours.set(h));
  }

  outletError(): string | null {
    const f = this.outletForm;
    if (!f.name.trim()) return 'Enter the outlet name.';
    if (!f.openTime || !f.closeTime) return 'Enter opening and closing time.';
    if (f.openTime === f.closeTime) return 'Opening and closing time cannot be the same.';
    if (!(f.avgDiningMinutes >= 15 && f.avgDiningMinutes <= 480)) return 'Average dining time must be 15–480 minutes.';
    return null;
  }

  outletDirty(): boolean {
    const o = this.outlet();
    const f = this.outletForm;
    return !!o && (f.name !== o.name || f.openTime !== toTimeInput(o.openTime) || f.closeTime !== toTimeInput(o.closeTime) || f.avgDiningMinutes !== o.avgDiningMinutes || f.address !== (o.address ?? '') || f.phone !== (o.phone ?? ''));
  }

  saveOutlet(): void {
    if (this.outletError() || this.savingOutlet()) return;
    const f = this.outletForm;
    this.savingOutlet.set(true);
    this.api
      .updateOutlet({ name: f.name.trim(), openTime: fromTimeInput(f.openTime), closeTime: fromTimeInput(f.closeTime), avgDiningMinutes: f.avgDiningMinutes, address: f.address.trim() || null, phone: f.phone.trim() || null })
      .pipe(finalize(() => this.savingOutlet.set(false)))
      .subscribe({
        next: (o) => {
          this.outlet.set(o);
          this.loadTodayHours();
          this.toast.add({ severity: 'success', summary: 'Outlet saved', life: 3000 });
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
      });
  }

  resetOutlet(): void {
    const o = this.outlet();
    if (o) this.outletForm = { name: o.name, openTime: toTimeInput(o.openTime), closeTime: toTimeInput(o.closeTime), avgDiningMinutes: o.avgDiningMinutes, address: o.address ?? '', phone: o.phone ?? '' };
  }

  hoursLabel(open: string, close: string): string {
    if (!open || !close) return '';
    const h = openHours(open, close);
    const late = close < open ? ' (closes after midnight)' : '';
    return `${timeLabel(open)} – ${timeLabel(close)} · ${h % 1 ? h.toFixed(1) : h} hours${late}`;
  }

  // ===== Holidays =====
  loadHolidays(): void {
    this.api.holidays(this.year()).subscribe({
      next: (h) => this.holidays.set([...h].sort((a, b) => a.holidayDate.localeCompare(b.holidayDate))),
      error: (e) => this.toast.add({ severity: 'error', summary: 'Could not load holidays', detail: toApiError(e).message }),
    });
  }

  shiftYear(d: number): void {
    this.year.update((y) => y + d);
    this.loadHolidays();
  }

  openHoliday(h: Holiday | null): void {
    this.holidayForm = h
      ? { holidayDate: h.holidayDate, name: h.name, isClosed: h.isClosed, openTime: toTimeInput(h.openTime), closeTime: toTimeInput(h.closeTime) }
      : { holidayDate: this.tomorrow(), name: '', isClosed: true, openTime: toTimeInput(this.outlet()?.openTime), closeTime: toTimeInput(this.outlet()?.closeTime) };
    this.holidayEdit.set(h ?? 'new');
  }

  holidayError(): string | null {
    const f = this.holidayForm;
    if (!f.holidayDate) return 'Choose the date.';
    if (!f.name.trim()) return 'Enter a name, e.g. Eid ul-Fitr.';
    if (!f.isClosed && (!f.openTime || !f.closeTime)) return 'Enter the special opening and closing time.';
    return null;
  }

  saveHoliday(): void {
    if (this.holidayError() || this.savingHoliday()) return;
    const f = this.holidayForm;
    const body = { holidayDate: f.holidayDate, name: f.name.trim(), isClosed: f.isClosed, openTime: f.isClosed ? null : fromTimeInput(f.openTime), closeTime: f.isClosed ? null : fromTimeInput(f.closeTime) };
    const ed = this.holidayEdit();
    this.savingHoliday.set(true);
    (ed && ed !== 'new' ? this.api.updateHoliday(ed.outletHolidayId, body) : this.api.createHoliday(body))
      .pipe(finalize(() => this.savingHoliday.set(false)))
      .subscribe({
        next: () => {
          this.holidayEdit.set(null);
          if (+f.holidayDate.slice(0, 4) !== this.year()) this.year.set(+f.holidayDate.slice(0, 4));
          this.loadHolidays();
          this.loadTodayHours();
          this.toast.add({ severity: 'success', summary: 'Holiday saved', detail: 'Reservations and the floor follow these hours.', life: 4000 });
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
      });
  }

  deleteHoliday(): void {
    const h = this.confirmDelete();
    if (!h) return;
    this.api.deleteHoliday(h.outletHolidayId).subscribe({
      next: () => {
        this.confirmDelete.set(null);
        this.holidays.update((l) => l.filter((x) => x.outletHolidayId !== h.outletHolidayId));
        this.loadTodayHours();
        this.toast.add({ severity: 'success', summary: `${h.name} removed`, life: 3000 });
      },
      error: (e) => this.toast.add({ severity: 'error', summary: 'Not removed', detail: toApiError(e).message }),
    });
  }

  holidayDay(d: string): { day: string; month: string; weekday: string; inDays: number } {
    const dt = new Date(`${d}T12:00:00Z`);
    const inDays = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${this.clock.businessDate()}T00:00:00Z`)) / 86_400_000);
    return {
      day: String(dt.getUTCDate()),
      month: dt.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
      weekday: dt.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }),
      inDays,
    };
  }

  timeLabel = timeLabel;

  // ===== Rules =====
  display(r: SettingRow): string {
    if (!r.current) return 'Not set (built-in default)';
    const v = r.current.value;
    switch (r.kind) {
      case 'percent': return `${v}%`;
      case 'bool': return v === 'true' ? 'On' : 'Off';
      case 'minutes': return `${v} min`;
      case 'taka': return `৳${v}`;
      case 'days': return v.split(',').map((x) => x.trim()).join(', ') + ' days';
      default: return v;
    }
  }

  startEdit(r: SettingRow): void {
    this.editingKey.set(r.key);
    this.editValue = r.current?.value ?? (r.kind === 'bool' ? 'false' : '');
  }

  editError(r: SettingRow): string | null {
    return validateSetting(r.kind, this.editValue);
  }

  /** Toggles save straight away (non-money) or ask first (money). */
  toggleBool(r: SettingRow, on: boolean): void {
    this.submit(r, on ? 'true' : 'false');
  }

  submit(r: SettingRow, value = this.editValue): void {
    const v = value.trim();
    if (validateSetting(r.kind, v)) return;
    if (v === r.current?.value) {
      this.editingKey.set(null);
      return;
    }
    if (r.money) this.pending.set({ row: r, value: v, when: 'now', date: this.tomorrow() });
    else this.saveSetting(r, v, null);
  }

  setWhen(when: 'now' | 'date', date?: string): void {
    this.pending.update((p) => (p ? { ...p, when, date: date || p.date || this.tomorrow() } : p));
  }

  confirmPending(): void {
    const p = this.pending();
    if (!p) return;
    this.saveSetting(p.row, p.value, p.when === 'date' ? businessDayStartUtc(p.date) : null);
  }

  private saveSetting(r: SettingRow, value: string, effectiveFrom: string | null): void {
    this.savingSetting.set(true);
    this.api
      .updateSetting(r.key, value, effectiveFrom)
      .pipe(finalize(() => this.savingSetting.set(false)))
      .subscribe({
        next: (s) => {
          this.pending.set(null);
          this.editingKey.set(null);
          if (effectiveFrom) {
            this.toast.add({ severity: 'success', summary: `${r.label} scheduled`, detail: `Starts ${this.pendingDateLabel(effectiveFrom)}. It shows here from that day; the audit log has the change now.`, life: 7000 });
          } else {
            this.settings.update((list) => [...list.filter((x) => x.settingKey !== s.settingKey), s]);
            this.toast.add({ severity: 'success', summary: `${r.label}: ${this.display({ ...r, current: s })}`, detail: r.money ? 'New bills use it from now. Bills already created keep their old amounts.' : undefined, life: 5000 });
          }
        },
        error: (e) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(e).message, life: 6000 }),
      });
  }

  private pendingDateLabel(utc: string): string {
    return new Date(utc).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
  }

  pendingDisplay(p: PendingChange): string {
    return this.display({ ...p.row, current: { settingKey: p.row.key, value: p.value, effectiveFrom: '' } });
  }
}
