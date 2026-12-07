import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of, tap } from 'rxjs';
import { Alert, Floor, GuestSession, KitchenTicket, PaymentMethod, SalesReport } from '../../core/api/api.models';
import { OpsApiService } from '../../core/api/ops-api.service';
import { PosApiService } from '../../core/api/pos-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ClockService } from '../../core/live/clock.service';
import { createPoller } from '../../core/live/poller';
import { formatDhaka } from '../../core/time/business-time';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppSkeleton } from '../../shared/ui';
import { MyAttendanceCard } from '../staff/my-attendance-card';
import { MatTooltip } from '@angular/material/tooltip';

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  Cash: 'Cash',
  Card: 'Card',
  Bkash: 'bKash',
  Nagad: 'Nagad',
  Rocket: 'Rocket',
  Upay: 'Upay',
  OnlineGateway: 'Online',
  RoomCharge: 'Room charge',
  Voucher: 'Voucher',
  DeliveryApp: 'Delivery app',
};

const PAYMENT_COLOR: Record<PaymentMethod, string> = {
  Cash: '#10b981',
  Card: '#3b82f6',
  Bkash: '#e2136e',
  Nagad: '#f7941d',
  Rocket: '#8c3494',
  Upay: '#0ea5e9',
  OnlineGateway: '#6366f1',
  RoomCharge: '#64748b',
  Voucher: '#a855f7',
  DeliveryApp: '#d70f64',
};

/** Live management dashboard. Each widget appears only if the user's role may load its data. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, AppSkeleton, MatTooltip, CountUp, LiveIndicator, DhakaPipe, TakaPipe, MyAttendanceCard],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly auth = inject(AuthService);
  private readonly pos = inject(PosApiService);
  private readonly ops = inject(OpsApiService);
  readonly clock = inject(ClockService);

  readonly user = this.auth.user;
  readonly can = {
    sales: this.auth.hasPermission(Permission.ReportView),
    sessions: this.auth.hasAnyPermission([Permission.SessionManage, Permission.OrderCreate, Permission.BillCreate, Permission.ReservationManage, Permission.TableChangeStatus]),
    kitchen: this.auth.hasAnyPermission([Permission.KitchenWork, Permission.KitchenManage]),
    alerts: this.auth.hasPermission(Permission.AlertsView),
    pos: this.auth.hasPermission(Permission.OrderCreate),
    attendance: this.auth.hasPermission(Permission.AttendanceSelf),
  };

  readonly sales = signal<SalesReport | null>(null);
  readonly floor = signal<Floor | null>(null);
  readonly sessions = signal<GuestSession[]>([]);
  readonly tickets = signal<KitchenTicket[]>([]);
  readonly alerts = signal<Alert[]>([]);
  readonly loaded = signal(false);

  readonly poller = createPoller(() => this.load(), 15_000);

  readonly greeting = computed(() => {
    const h = Number(formatDhaka(new Date(this.clock.now()), 'H'));
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  });
  readonly firstName = computed(() => (this.user()?.fullName ?? '').split(' ')[0]);

  // ----- Floor -----
  readonly allTables = computed(() => (this.floor()?.sections ?? []).filter((s) => s.isActive).flatMap((s) => s.tables));
  readonly occupied = computed(() => this.allTables().filter((t) => t.status === 'Occupied').length);
  readonly usableTables = computed(() => this.allTables().filter((t) => t.status !== 'OutOfService').length);
  readonly occupancy = computed(() => (this.usableTables() ? Math.round((this.occupied() / this.usableTables()) * 100) : 0));
  readonly guestsSeated = computed(() => this.sessions().reduce((s, x) => s + x.guestCount, 0));
  readonly takeawayOpen = computed(() => this.sessions().filter((s) => s.tables.every((t) => t.releasedAt !== null)).length);

  // ----- Kitchen -----
  readonly queue = computed(() =>
    [...this.tickets()].sort((a, b) => Number(b.isLate) - Number(a.isLate) || a.createdAt.localeCompare(b.createdAt)),
  );
  readonly lateCount = computed(() => this.tickets().filter((t) => t.isLate).length);
  readonly newCount = computed(() => this.tickets().filter((t) => t.status === 'Received').length);
  readonly cookingCount = computed(() => this.tickets().filter((t) => t.status !== 'Received').length);

  // ----- Sales mix -----
  readonly payments = computed(() => {
    const list = this.sales()?.byPaymentMethod ?? [];
    const total = list.reduce((s, p) => s + p.amount, 0) || 1;
    return [...list]
      .sort((a, b) => b.amount - a.amount)
      .map((p) => ({ ...p, label: PAYMENT_LABEL[p.method] ?? p.method, color: PAYMENT_COLOR[p.method] ?? '#64748b', pct: (p.amount / total) * 100 }));
  });
  readonly topItems = computed(() => {
    const items = (this.sales()?.topItems ?? []).slice(0, 5);
    const max = Math.max(1, ...items.map((i) => i.quantitySold));
    return items.map((i) => ({ ...i, pct: (i.quantitySold / max) * 100 }));
  });
  readonly orderTypes = computed(() => this.sales()?.byOrderType ?? []);

  /** Loads every widget the user may see. One failing source does not blank the others. */
  private load(): Observable<unknown> {
    const day = this.clock.businessDate();
    const safe = <T>(obs: Observable<T>, fallback: T) => obs.pipe(catchError(() => of(fallback)));

    return forkJoin({
      floor: safe(this.pos.getFloor(), this.floor()),
      sales: this.can.sales ? safe(this.ops.salesReport(day, day), this.sales()) : of(null),
      sessions: this.can.sessions ? safe(this.pos.listSessions().pipe(map((r) => r.items)), this.sessions()) : of([]),
      tickets: this.can.kitchen ? safe(this.ops.listTickets(), this.tickets()) : of([]),
      alerts: this.can.alerts ? safe(this.ops.listAlerts(false, 5).pipe(map((r) => r.items)), this.alerts()) : of([]),
    }).pipe(
      tap((r) => {
        this.floor.set(r.floor);
        this.sales.set(r.sales);
        this.sessions.set(r.sessions);
        this.tickets.set(r.tickets);
        this.alerts.set(r.alerts);
        this.loaded.set(true);
      }),
    );
  }

  orderTypeLabel(t: string): string {
    return t === 'DineIn' ? 'Dine-in' : t === 'RoomService' ? 'Room service' : t;
  }

  progress(t: KitchenTicket): number {
    const target = Math.max(1, t.targetPrepMinutes);
    return Math.min(100, (this.clock.minutesSince(t.createdAt) / target) * 100);
  }
}
