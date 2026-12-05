import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, finalize, tap } from 'rxjs';
import { Reservation, ReservationSource, ReservationStatus, RestaurantTable } from '../../core/api/api.models';
import { ReservationsApiService } from '../../core/api/reservations-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { BD_MOBILE, addDays, dhakaWallClock, formatDhaka, splitWallClock, wallClockLabel } from '../../core/time/business-time';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { TakaPipe } from '../../shared/pipes/taka.pipe';

interface BookingForm {
  id: number;
  /** Saved customer this booking belongs to (create only). */
  customerId: number | null;
  contactName: string;
  contactPhone: string;
  partySize: number;
  date: string;
  time: string;
  source: ReservationSource;
  advanceDeposit: number;
  specialRequest: string;
  tableIds: number[];
}

const SOURCE_ICON: Record<ReservationSource, string> = {
  Phone: 'pi pi-phone',
  Online: 'pi pi-globe',
  WalkIn: 'pi pi-user',
  Facebook: 'pi pi-facebook',
  WhatsApp: 'pi pi-whatsapp',
};

/** Reservations for one business day: timeline, booking, confirm, seat, cancel / no-show. */
@Component({
  selector: 'app-reservations-page',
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
    TooltipModule,
    LiveIndicator,
    TakaPipe,
  ],
  templateUrl: './reservations-page.html',
  styleUrl: './reservations-page.scss',
})
export class ReservationsPage {
  private readonly api = inject(ReservationsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly clock = inject(ClockService);

  readonly canSeat = this.auth.hasPermission(Permission.SessionManage);
  readonly sourceIcon = SOURCE_ICON;
  readonly timeLabel = wallClockLabel;

  readonly day = signal(this.clock.businessDate());
  readonly search = signal('');
  readonly statusFilter = signal<ReservationStatus | 'Active' | null>('Active');
  readonly reservations = signal<Reservation[]>([]);
  readonly loaded = signal(false);
  readonly busy = signal(false);

  readonly poller = createPoller(() => this.load(), 20_000);

  readonly statusOptions: { label: string; value: ReservationStatus | 'Active' | null }[] = [
    { label: 'Upcoming & seated', value: 'Active' },
    { label: 'All', value: null },
    { label: 'Pending', value: 'Pending' },
    { label: 'Confirmed', value: 'Confirmed' },
    { label: 'Seated', value: 'Seated' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Cancelled', value: 'Cancelled' },
    { label: 'No-show', value: 'NoShow' },
  ];
  readonly sourceOptions: { label: string; value: ReservationSource }[] = [
    { label: 'Phone', value: 'Phone' },
    { label: 'Facebook', value: 'Facebook' },
    { label: 'WhatsApp', value: 'WhatsApp' },
    { label: 'Online', value: 'Online' },
    { label: 'Walk-in', value: 'WalkIn' },
  ];

  readonly isToday = computed(() => this.day() === this.clock.businessDate());
  readonly dayLabel = computed(() => {
    const d = new Date(`${this.day()}T12:00:00Z`);
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  });
  /** Dhaka "now" as a wall-clock string, to compare with reservation times. */
  private readonly nowWall = computed(() => formatDhaka(new Date(this.clock.now()), "yyyy-MM-dd'T'HH:mm:ss"));

  readonly visible = computed(() => {
    const f = this.statusFilter();
    const q = this.search().trim().toLowerCase();
    return this.reservations()
      .filter((r) => (f === null ? true : f === 'Active' ? ['Pending', 'Confirmed', 'Seated'].includes(r.status) : r.status === f))
      .filter((r) => !q || r.contactName.toLowerCase().includes(q) || r.contactPhone.includes(q))
      .sort((a, b) => a.reserveTime.localeCompare(b.reserveTime));
  });

  /** Grouped by hour for the timeline. */
  readonly groups = computed(() => {
    const out: { hour: string; label: string; items: Reservation[]; isNow: boolean }[] = [];
    const nowHour = this.isToday() ? this.nowWall().slice(0, 13) : null;
    for (const r of this.visible()) {
      const hour = r.reserveTime.slice(0, 13);
      let g = out.find((x) => x.hour === hour);
      if (!g) {
        g = { hour, label: wallClockLabel(`${hour}:00:00`).replace(':00 ', ' '), items: [], isNow: hour === nowHour };
        out.push(g);
      }
      g.items.push(r);
    }
    return out;
  });

  readonly summary = computed(() => {
    const live = this.reservations().filter((r) => r.status !== 'Cancelled' && r.status !== 'NoShow');
    return {
      bookings: live.length,
      guests: live.reduce((s, r) => s + r.partySize, 0),
      pending: this.reservations().filter((r) => r.status === 'Pending').length,
      seated: this.reservations().filter((r) => r.status === 'Seated').length,
      deposits: live.reduce((s, r) => s + r.advanceDeposit, 0),
    };
  });

  constructor() {
    // Reload when the day changes.
    effect(() => {
      this.day();
      untracked(() => {
        this.loaded.set(false);
        this.poller.refresh();
      });
    });
    this.openFromCustomer();
  }

  /** /reservations?customerId=..&name=..&phone=.. (from the Customers page) opens a prefilled booking. */
  private openFromCustomer(): void {
    const p = this.route.snapshot.queryParamMap;
    const id = Number(p.get('customerId'));
    if (!id) return;
    this.form = { ...this.emptyForm(), customerId: id, contactName: p.get('name') ?? '', contactPhone: p.get('phone') ?? '' };
    this.formOpen.set(true);
    this.loadFreeTables();
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  private load(): Observable<unknown> {
    const day = this.day();
    return this.api.list(day, day).pipe(
      tap((r) => {
        if (this.day() !== day) return;
        this.reservations.set(r.items);
        this.loaded.set(true);
      }),
    );
  }

  shiftDay(n: number): void {
    this.day.update((d) => addDays(d, n));
  }

  // ----- Timing -----
  /** Minutes until the booking (negative = past its time). */
  minutesUntil(r: Reservation): number {
    return Math.round((Date.parse(`${r.reserveTime}Z`) - Date.parse(`${this.nowWall()}Z`)) / 60000);
  }

  timing(r: Reservation): { text: string; cls: string } | null {
    if (r.status !== 'Pending' && r.status !== 'Confirmed') return null;
    const m = this.minutesUntil(r);
    if (m < -10) return { text: `Late ${-m} min`, cls: 'late' };
    if (m <= 30) return { text: m <= 0 ? 'Due now' : `In ${m} min`, cls: 'soon' };
    return null;
  }

  // ----- Status actions -----
  confirm(r: Reservation): void {
    this.run(this.api.changeStatus(r.reservationId, 'Confirmed'), `${r.contactName}'s booking confirmed.`);
  }

  complete(r: Reservation): void {
    this.run(this.api.changeStatus(r.reservationId, 'Completed'), 'Reservation completed.');
  }

  seat(r: Reservation): void {
    if (!r.tables.length) {
      this.openTables(r, true);
      return;
    }
    this.run(this.api.seat(r.reservationId, r.partySize), `${r.contactName} seated at ${this.tableList(r)}.`, () =>
      this.offerPos(),
    );
  }

  private offerPos(): void {
    this.toast.add({ severity: 'info', summary: 'Ready for orders', detail: 'Open the POS to take their order.', life: 4000 });
  }

  goPos(): void {
    void this.router.navigate(['/orders']);
  }

  // Cancel / no-show
  readonly reasonFor = signal<{ r: Reservation; status: 'Cancelled' | 'NoShow' } | null>(null);
  reason = '';

  askReason(r: Reservation, status: 'Cancelled' | 'NoShow'): void {
    this.reason = '';
    this.reasonFor.set({ r, status });
  }

  confirmReason(): void {
    const x = this.reasonFor();
    if (!x || !this.reason.trim()) return;
    this.run(this.api.changeStatus(x.r.reservationId, x.status, this.reason.trim()), x.status === 'NoShow' ? 'Marked as no-show.' : 'Reservation cancelled.', () =>
      this.reasonFor.set(null),
    );
  }

  // ----- Booking form -----
  readonly formOpen = signal(false);
  form: BookingForm = this.emptyForm();
  readonly freeTables = signal<RestaurantTable[]>([]);
  readonly tablesLoading = signal(false);

  private emptyForm(): BookingForm {
    const now = formatDhaka(new Date(this.clock.now()), 'HH:mm');
    const [h] = now.split(':').map(Number);
    const time = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:00`;
    return { id: 0, customerId: null, contactName: '', contactPhone: '', partySize: 2, date: this.day(), time, source: 'Phone', advanceDeposit: 0, specialRequest: '', tableIds: [] };
  }

  openNew(): void {
    this.form = this.emptyForm();
    this.formOpen.set(true);
    this.loadFreeTables();
  }

  openEdit(r: Reservation): void {
    const { date, time } = splitWallClock(r.reserveTime);
    this.form = {
      id: r.reservationId,
      customerId: r.customerId,
      contactName: r.contactName,
      contactPhone: r.contactPhone,
      partySize: r.partySize,
      date,
      time,
      source: r.source,
      advanceDeposit: r.advanceDeposit,
      specialRequest: r.specialRequest ?? '',
      tableIds: r.tables.map((t) => t.restaurantTableId),
    };
    this.formOpen.set(true);
  }

  phoneValid(): boolean {
    return BD_MOBILE.test(this.form.contactPhone.replace(/[\s-]/g, ''));
  }

  formValid(): boolean {
    return !!this.form.contactName.trim() && this.phoneValid() && this.form.partySize >= 1 && !!this.form.date && !!this.form.time;
  }

  /** Free tables for the chosen time and party size (new bookings only). */
  loadFreeTables(): void {
    if (this.form.id || !this.form.date || !this.form.time || this.form.partySize < 1) return;
    this.tablesLoading.set(true);
    this.api
      .availableTables(dhakaWallClock(this.form.date, this.form.time), this.form.partySize)
      .pipe(finalize(() => this.tablesLoading.set(false)))
      .subscribe({
        next: (t) => {
          this.freeTables.set(t);
          this.form.tableIds = this.form.tableIds.filter((id) => t.some((x) => x.restaurantTableId === id));
        },
        error: () => this.freeTables.set([]),
      });
  }

  toggleTable(id: number): void {
    this.form.tableIds = this.form.tableIds.includes(id) ? this.form.tableIds.filter((x) => x !== id) : [...this.form.tableIds, id];
  }

  seatsChosen(): number {
    return this.freeTables().filter((t) => this.form.tableIds.includes(t.restaurantTableId)).reduce((s, t) => s + t.capacity, 0);
  }

  save(): void {
    if (!this.formValid()) return;
    const f = this.form;
    const body = {
      contactName: f.contactName.trim(),
      contactPhone: f.contactPhone.replace(/[\s-]/g, ''),
      partySize: f.partySize,
      reserveTime: dhakaWallClock(f.date, f.time),
      specialRequest: f.specialRequest.trim() || null,
    };
    const call = f.id
      ? this.api.update(f.id, body)
      : this.api.create({ ...body, customerId: f.customerId, source: f.source, advanceDeposit: f.advanceDeposit || 0, tableIds: f.tableIds });
    this.run(call, f.id ? 'Booking updated.' : `Booked ${f.contactName.trim()} for ${wallClockLabel(body.reserveTime)}.`, () => {
      this.formOpen.set(false);
      if (!f.id && f.date !== this.day()) this.day.set(f.date);
    });
  }

  // ----- Assign tables (existing booking, or before seating) -----
  readonly tablesFor = signal<{ r: Reservation; thenSeat: boolean } | null>(null);
  pickIds: number[] = [];

  openTables(r: Reservation, thenSeat = false): void {
    this.pickIds = r.tables.map((t) => t.restaurantTableId);
    this.tablesFor.set({ r, thenSeat });
    this.tablesLoading.set(true);
    this.api
      .availableTables(r.reserveTime, r.partySize, r.reservationId)
      .pipe(finalize(() => this.tablesLoading.set(false)))
      .subscribe({ next: (t) => this.freeTables.set(t), error: () => this.freeTables.set([]) });
  }

  togglePick(id: number): void {
    this.pickIds = this.pickIds.includes(id) ? this.pickIds.filter((x) => x !== id) : [...this.pickIds, id];
  }

  confirmTables(): void {
    const x = this.tablesFor();
    if (!x || !this.pickIds.length) return;
    if (x.thenSeat) {
      this.run(this.api.seat(x.r.reservationId, x.r.partySize, this.pickIds), `${x.r.contactName} seated.`, () => {
        this.tablesFor.set(null);
        this.offerPos();
      });
    } else {
      this.run(this.api.assignTables(x.r.reservationId, this.pickIds), 'Tables assigned.', () => this.tablesFor.set(null));
    }
  }

  // ----- Helpers -----
  tableList(r: Reservation): string {
    return r.tables.map((t) => t.tableNumber).join(', ');
  }

  statusLabel(s: ReservationStatus): string {
    return s === 'NoShow' ? 'No-show' : s;
  }

  private run<T>(call: Observable<T>, ok: string, after?: () => void): void {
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
        next: () => {
          this.toast.add({ severity: 'success', summary: 'Done', detail: ok, life: 3500 });
          after?.();
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Could not complete', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
