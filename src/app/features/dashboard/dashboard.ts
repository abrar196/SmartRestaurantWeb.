import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, forkJoin, map, Observable, of, switchMap, tap } from 'rxjs';
import {
  Alert, AttendanceRegister, BillSummary, Floor, GuestSession, KitchenTicket, PaymentMethod, ProfitLoss, RestaurantTable, SalesReport,
} from '../../core/api/api.models';
import { BillingApiService } from '../../core/api/billing-api.service';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { OpsApiService } from '../../core/api/ops-api.service';
import { PosApiService } from '../../core/api/pos-api.service';
import { ReportsApiService } from '../../core/api/reports-api.service';
import { StaffApiService } from '../../core/api/staff-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ClockService } from '../../core/live/clock.service';
import { LiveHubService } from '../../core/live/live-hub.service';
import { createPoller } from '../../core/live/poller';
import { addDays, formatDhaka } from '../../core/time/business-time';
import { BarChart, BarDatum } from '../../shared/components/bar-chart';
import { CountUp } from '../../shared/components/count-up';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { AppSkeleton } from '../../shared/ui';
import { MyAttendanceCard } from '../staff/my-attendance-card';
import { MatTooltip } from '@angular/material/tooltip';
import { DonutItem, HourlyChart, PaymentDonut, Sparkline } from './dash-charts';
import {
  ALERT_ACTION, AlertAction, AlertGroup, DashRange, MAX_CUSTOM_DAYS, RangeState, billsUpTo, comparisonLabel, currentSlot, delta,
  groupAlerts, hourlySales, parseRange, previousRange, sparkDays,
} from './dashboard-utils';

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  Cash: 'Cash', Card: 'Card', Bkash: 'bKash', Nagad: 'Nagad', Rocket: 'Rocket', Upay: 'Upay',
  OnlineGateway: 'Online', RoomCharge: 'Room charge', Voucher: 'Voucher', DeliveryApp: 'Delivery app',
};

/**
 * Payment methods with their own colour, in the fixed order the donut draws them (colour follows the method,
 * never its rank). Validated as adjacent pairs for colour-blind separation; every other method folds into grey "Other".
 */
const PAYMENT_SLOTS: { method: PaymentMethod; color: string }[] = [
  { method: 'Card', color: '#257de0' },
  { method: 'Nagad', color: '#f47230' },
  { method: 'Cash', color: '#00b894' },
  { method: 'DeliveryApp', color: '#f2a600' },
  { method: 'Bkash', color: '#ee7fac' },
];

/** Long-seated tables are flagged after this many minutes. */
const LONG_SEATED_MIN = 60;

interface AttentionItem {
  key: string;
  severity: 'Critical' | 'Warning' | 'Info';
  icon: string;
  title: string;
  detail: string;
  count: number;
  action: AlertAction | null;
  /** Alert ids to mark read on dismiss; none for items worked out on this screen. */
  ids: number[];
}

/**
 * Management dashboard. Sales, profit and charts follow the date range in the URL;
 * the floor, kitchen and "needs attention" panels are always live. Each widget appears
 * only if the user may load its data (the API enforces the same permissions).
 */
@Component({
  selector: 'app-dashboard',
  imports: [NgTemplateOutlet, RouterLink, AppSkeleton, MatTooltip, CountUp, LiveIndicator, TakaPipe, MyAttendanceCard, BarChart, HourlyChart, PaymentDonut, Sparkline],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly auth = inject(AuthService);
  private readonly pos = inject(PosApiService);
  private readonly ops = inject(OpsApiService);
  private readonly reports = inject(ReportsApiService);
  private readonly billing = inject(BillingApiService);
  private readonly finance = inject(FinanceApiService);
  private readonly staff = inject(StaffApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly clock = inject(ClockService);

  readonly user = this.auth.user;
  readonly can = {
    sales: this.auth.hasPermission(Permission.ReportView),
    sessions: this.auth.hasAnyPermission([Permission.SessionManage, Permission.OrderCreate, Permission.BillCreate, Permission.ReservationManage, Permission.TableChangeStatus]),
    kitchen: this.auth.hasAnyPermission([Permission.KitchenWork, Permission.KitchenManage]),
    alerts: this.auth.hasPermission(Permission.AlertsView),
    dismiss: this.auth.hasPermission(Permission.AlertsManage),
    attendance: this.auth.hasPermission(Permission.AttendanceSelf),
    staff: this.auth.hasPermission(Permission.AttendanceManage),
    cash: this.auth.hasPermission(Permission.CashCloseView),
    floorPage: this.auth.hasAnyPermission([Permission.FloorManage, Permission.TableChangeStatus, Permission.SessionManage]),
    billsPage: this.auth.hasAnyPermission([Permission.BillCreate, Permission.PaymentTake]),
    pos: this.auth.hasPermission(Permission.OrderCreate),
  };

  // ----- Date range (in the URL, so a view can be shared and survives refresh / back) -----
  private readonly query = toSignal(this.route.queryParams, { initialValue: this.route.snapshot.queryParams });
  readonly state = computed<RangeState>(() => parseRange(this.query() as Record<string, string>, this.clock.businessDate()));
  readonly isToday = computed(() => this.state().range === 'today');
  readonly singleDay = computed(() => this.state().from === this.state().to);
  readonly compareText = computed(() => comparisonLabel(this.state()));
  readonly maxDate = computed(() => this.clock.businessDate());
  readonly maxCustomDays = MAX_CUSTOM_DAYS;
  readonly ranges: { id: Exclude<DashRange, 'custom'>; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: '7d', label: 'Last 7 days' },
    { id: 'month', label: 'This month' },
  ];
  readonly rangeLabel = computed(() => {
    const { from, to } = this.state();
    const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return from === to ? f(from) : `${f(from)} – ${f(to)}`;
  });
  /** Query params for links to the reports page, so it opens on the same range. */
  reportLink(tab: string): Record<string, string> {
    return { tab, from: this.state().from, to: this.state().to };
  }

  setRange(range: Exclude<DashRange, 'custom'>): void {
    this.navigate(range === 'today' ? {} : { range });
  }

  setCustom(which: 'from' | 'to', value: string): void {
    if (!value) return;
    let { from, to } = this.state();
    if (which === 'from') from = value;
    else to = value;
    if (from > to) [from, to] = which === 'from' ? [from, from] : [to, to];
    // Keep the range inside the limit by moving the other end.
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > MAX_CUSTOM_DAYS) {
      if (which === 'from') to = addDays(from, MAX_CUSTOM_DAYS - 1);
      else from = addDays(to, -(MAX_CUSTOM_DAYS - 1));
    }
    if (to > this.maxDate()) to = this.maxDate();
    this.navigate({ range: 'custom', from, to });
  }

  readonly showCustom = signal(false);

  private navigate(queryParams: Record<string, string>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }

  // ----- Data -----
  readonly floor = signal<Floor | null>(null);
  readonly sessions = signal<GuestSession[]>([]);
  readonly tickets = signal<KitchenTicket[]>([]);
  readonly alerts = signal<Alert[]>([]);
  readonly liveLoaded = signal(false);

  /** Range data. `null` = loading for the current range. */
  readonly sales = signal<SalesReport | null>(null);
  readonly prevSales = signal<SalesReport | null>(null);
  readonly pl = signal<ProfitLoss | null>(null);
  readonly prevPl = signal<ProfitLoss | null>(null);
  readonly daily = signal<{ day: string; sales: number; bills: number }[]>([]);
  /** Paid bills of the chosen day (single-day ranges) and of the comparison days. */
  readonly dayBills = signal<BillSummary[] | null>(null);
  readonly lastWeekBills = signal<BillSummary[]>([]);
  readonly yesterdayBills = signal<BillSummary[] | null>(null);
  readonly register = signal<AttendanceRegister | null>(null);
  readonly cashClosedYesterday = signal<boolean | null>(null);

  /** Floor, kitchen, alerts and the headline sales total. */
  readonly poller = createPoller(() => this.loadLive(), 20_000);
  /** Sales, tables and orders changing on the floor refresh the live numbers sooner than the 20-second poll. */
  private readonly liveHints = inject(LiveHubService)
    .on('payments', 'floor', 'orders')
    .pipe(debounceTime(2_000), takeUntilDestroyed())
    .subscribe(() => this.poller.refresh());
  /** Comparisons, profit, trends and staff: heavier, slower to change. */
  readonly insights = createPoller(() => this.loadInsights(), 60_000);

  constructor() {
    // A new range: drop old numbers (skeletons show) and fetch straight away.
    let first = true;
    effect(() => {
      const key = `${this.state().from}|${this.state().to}`;
      if (first) {
        first = false;
        return;
      }
      untracked(() => {
        void key;
        this.sales.set(null);
        this.prevSales.set(null);
        this.pl.set(null);
        this.prevPl.set(null);
        this.daily.set([]);
        this.dayBills.set(null);
        this.lastWeekBills.set([]);
        this.yesterdayBills.set(null);
        this.poller.refresh();
        this.insights.refresh();
      });
    });
  }

  private safe<T>(obs: Observable<T>, fallback: T): Observable<T> {
    return obs.pipe(catchError(() => of(fallback)));
  }

  /** Every paid bill of one business day (pages of 100, at most 1,000). */
  private paidBills(day: string): Observable<BillSummary[]> {
    const page = (n: number): Observable<BillSummary[]> =>
      this.billing.listBills({ status: 'Paid', from: day, to: day, page: n, pageSize: 100 }).pipe(
        switchMap((r) => (r.items.length === 100 && n < 10 ? page(n + 1).pipe(map((rest) => [...r.items, ...rest])) : of(r.items))),
      );
    return page(1);
  }

  private loadLive(): Observable<unknown> {
    const { from, to } = this.state();
    const today = this.isToday();
    return forkJoin({
      floor: this.safe(this.pos.getFloor(), this.floor()),
      sessions: this.can.sessions ? this.safe(this.pos.listSessions().pipe(map((r) => r.items)), this.sessions()) : of([]),
      tickets: this.can.kitchen ? this.safe(this.ops.listTickets(), this.tickets()) : of([]),
      alerts: this.can.alerts ? this.safe(this.ops.listAlerts(true, 40).pipe(map((r) => r.items)), this.alerts()) : of([]),
      sales: this.can.sales ? this.safe(this.reports.sales(from, to), this.sales()) : of(null),
      // Today's bills drive the hourly chart and the "same time yesterday" comparison, so they stay live.
      bills: this.can.sales && today ? this.safe(this.paidBills(from), this.dayBills()) : of(undefined),
    }).pipe(
      tap((r) => {
        // Ignore a response for a range the user has already left.
        if (from !== this.state().from || to !== this.state().to) return;
        this.floor.set(r.floor);
        this.sessions.set(r.sessions);
        this.tickets.set(r.tickets);
        this.alerts.set(r.alerts);
        this.sales.set(r.sales);
        if (r.bills !== undefined) this.dayBills.set(r.bills);
        this.liveLoaded.set(true);
      }),
    );
  }

  private loadInsights(): Observable<unknown> {
    const s = this.state();
    const { from, to } = s;
    const prev = previousRange(from, to);
    const today = this.clock.businessDate();
    const yesterday = addDays(today, -1);
    const days = sparkDays(s);
    const single = from === to;
    const sales = this.can.sales;

    return forkJoin({
      prevSales: sales && !this.isToday() ? this.safe(this.reports.sales(prev.from, prev.to), null) : of(null),
      pl: sales ? this.safe(this.reports.profitLoss(from, to), null) : of(null),
      prevPl: sales && !this.isToday() ? this.safe(this.reports.profitLoss(prev.from, prev.to), null) : of(null),
      daily: sales
        ? forkJoin(days.map((d) => this.safe(this.reports.sales(d, d).pipe(map((r) => ({ day: d, sales: r.grandTotal, bills: r.billCount }))), { day: d, sales: 0, bills: 0 })))
        : of([]),
      dayBills: sales && single && !this.isToday() ? this.safe(this.paidBills(from), []) : of(undefined),
      lastWeek: sales && single ? this.safe(this.paidBills(addDays(from, -7)), []) : of([]),
      yesterday: sales && this.isToday() ? this.safe(this.paidBills(yesterday), []) : of(null),
      register: this.can.staff ? this.safe(this.staff.register(today), null) : of(null),
      cash: this.can.cash ? this.safe(this.finance.listCloses(yesterday, yesterday).pipe(map((r) => r.items.length > 0)), null) : of(null),
    }).pipe(
      tap((r) => {
        if (from !== this.state().from || to !== this.state().to) return;
        this.prevSales.set(r.prevSales);
        this.pl.set(r.pl);
        this.prevPl.set(r.prevPl);
        this.daily.set(r.daily);
        if (r.dayBills !== undefined) this.dayBills.set(r.dayBills);
        this.lastWeekBills.set(r.lastWeek);
        this.yesterdayBills.set(r.yesterday);
        this.register.set(r.register);
        this.cashClosedYesterday.set(r.cash);
      }),
    );
  }

  // ----- Greeting -----
  readonly greeting = computed(() => {
    const h = Number(formatDhaka(new Date(this.clock.now()), 'H'));
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  });
  readonly firstName = computed(() => (this.user()?.fullName ?? '').split(' ')[0]);

  // ----- KPIs -----
  /** Sales and bill deltas: same time yesterday for today (both sides from paid bills), else the previous period. */
  readonly salesDelta = computed(() => {
    if (this.isToday()) {
      const t = this.dayBills();
      const y = this.yesterdayBills();
      if (!t || !y) return null;
      const cutoff = this.clock.now() - 86_400_000;
      const now = billsUpTo(t, Number.MAX_SAFE_INTEGER);
      const then = billsUpTo(y, cutoff);
      return { sales: delta(now.total, then.total), bills: delta(now.count, then.count) };
    }
    const c = this.sales();
    const p = this.prevSales();
    if (!c || !p) return null;
    return { sales: delta(c.grandTotal, p.grandTotal), bills: delta(c.billCount, p.billCount) };
  });
  readonly profitDelta = computed(() => {
    const c = this.pl();
    const p = this.prevPl();
    return c && p ? delta(c.grossProfit, p.grossProfit) : null;
  });
  readonly salesSpark = computed(() => this.daily().map((d) => d.sales));
  readonly billsSpark = computed(() => this.daily().map((d) => d.bills));
  readonly sparkCaption = computed(() => (this.singleDay() ? 'last 7 days' : `${this.daily().length} days`));

  // ----- Floor -----
  readonly allTables = computed(() => (this.floor()?.sections ?? []).filter((s) => s.isActive).flatMap((s) => s.tables));
  readonly occupied = computed(() => this.allTables().filter((t) => t.status === 'Occupied').length);
  readonly usableTables = computed(() => this.allTables().filter((t) => t.status !== 'OutOfService').length);
  readonly occupancy = computed(() => (this.usableTables() ? Math.round((this.occupied() / this.usableTables()) * 100) : 0));
  readonly guestsSeated = computed(() => this.sessions().reduce((s, x) => s + x.guestCount, 0));
  readonly statusCounts = computed(() => {
    const c: Record<string, number> = { Available: 0, Occupied: 0, Reserved: 0, Cleaning: 0 };
    for (const t of this.allTables()) if (t.status in c) c[t.status]++;
    return c;
  });
  readonly longSeated = computed(() => this.allTables().filter((t) => this.isLong(t)));

  isLong(t: RestaurantTable): boolean {
    return t.status === 'Occupied' && !!t.seatedSince && this.clock.minutesSince(t.seatedSince) >= LONG_SEATED_MIN;
  }

  tableTip(t: RestaurantTable): string {
    if (t.status === 'Occupied' && t.seatedSince) {
      return `Table ${t.tableNumber} · ${t.currentGuestCount ?? 0} guest(s) · seated ${this.clock.elapsed(t.seatedSince)}${this.isLong(t) ? ' · over an hour' : ''}`;
    }
    const label = t.status === 'Available' ? 'Free' : t.status === 'OutOfService' ? 'Out of service' : t.status;
    return `Table ${t.tableNumber} · ${label} · seats ${t.capacity}`;
  }

  openTable(): void {
    if (this.can.floorPage) void this.router.navigateByUrl('/floor');
  }

  // ----- Kitchen -----
  readonly queue = computed(() => [...this.tickets()].sort((a, b) => Number(b.isLate) - Number(a.isLate) || a.createdAt.localeCompare(b.createdAt)));
  readonly lateCount = computed(() => this.tickets().filter((t) => t.isLate).length);
  readonly newCount = computed(() => this.tickets().filter((t) => t.status === 'Received').length);
  readonly cookingCount = computed(() => this.tickets().filter((t) => t.status !== 'Received').length);

  progress(t: KitchenTicket): number {
    return Math.min(100, (this.clock.minutesSince(t.createdAt) / Math.max(1, t.targetPrepMinutes)) * 100);
  }

  // ----- Charts -----
  readonly hourly = computed(() => {
    const bills = this.dayBills();
    if (!bills || !this.singleDay()) return [];
    return hourlySales(bills, this.lastWeekBills(), this.nowSlot());
  });
  readonly nowSlot = computed(() => (this.isToday() ? currentSlot(this.clock.now()) : null));
  readonly hourlyHasData = computed(() => this.hourly().some((b) => b.value > 0 || b.compare > 0));
  readonly compareDayLabel = computed(() => `Last ${formatDhaka(`${addDays(this.state().from, -7)}T06:00:00Z`, 'EEEE')}`);
  readonly dailyBars = computed<BarDatum[]>(() =>
    this.daily().map((d) => ({
      key: d.day,
      label: new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      value: d.sales,
      detail: `${d.bills} bill${d.bills === 1 ? '' : 's'}`,
    })),
  );
  readonly bestDay = computed(() => this.daily().reduce<{ day: string; sales: number } | null>((b, d) => (!b || d.sales > b.sales ? d : b), null));

  readonly paymentItems = computed<DonutItem[]>(() => {
    const list = (this.sales()?.byPaymentMethod ?? []).filter((p) => p.amount > 0);
    const items: DonutItem[] = [];
    for (const slot of PAYMENT_SLOTS) {
      const p = list.find((x) => x.method === slot.method);
      if (p) items.push({ key: p.method, label: PAYMENT_LABEL[p.method], color: slot.color, amount: p.amount, count: p.paymentCount });
    }
    const rest = list.filter((p) => !PAYMENT_SLOTS.some((s) => s.method === p.method));
    if (rest.length) {
      items.push({
        key: 'other', label: rest.length === 1 ? PAYMENT_LABEL[rest[0].method] : `Other (${rest.map((p) => PAYMENT_LABEL[p.method]).join(', ')})`,
        color: '#94a3b8', amount: rest.reduce((t, p) => t + p.amount, 0), count: rest.reduce((t, p) => t + p.paymentCount, 0),
      });
    }
    return items;
  });
  readonly orderTypes = computed(() => {
    const order = ['DineIn', 'Takeaway', 'Delivery', 'RoomService'];
    const list = [...(this.sales()?.byOrderType ?? [])].sort((a, b) => order.indexOf(a.orderType) - order.indexOf(b.orderType));
    const total = list.reduce((s, o) => s + o.amount, 0) || 1;
    return list.map((o) => ({ ...o, pct: (o.amount / total) * 100 }));
  });

  readonly sellerSort = signal<'quantitySold' | 'revenue' | 'profit'>('quantitySold');
  readonly topItems = computed(() => {
    const key = this.sellerSort();
    const items = [...(this.sales()?.topItems ?? [])].sort((a, b) => b[key] - a[key]).slice(0, 6);
    const max = Math.max(1, ...items.map((i) => i[key]));
    return items.map((i) => ({ ...i, pct: (Math.max(0, i[key]) / max) * 100 }));
  });

  // ----- Profit -----
  readonly profitRows = computed(() => {
    const p = this.pl();
    if (!p) return [];
    const base = Math.max(1, p.netRevenue);
    const row = (label: string, value: number, kind: 'in' | 'out' | 'result', hint?: string) => ({ label, value, kind, hint, pct: Math.min(100, (Math.abs(value) / base) * 100) });
    return [
      row('Net revenue', p.netRevenue, 'in', 'after discounts & refunds, before VAT'),
      row('Cost of goods', p.costOfGoods, 'out', `ingredients ${Math.round(p.ingredientCost)} + waste ${Math.round(p.wasteCost)}`),
      row('Gross profit', p.grossProfit, 'result', `${p.grossMarginPercent.toFixed(1)}% margin`),
      row('Operating expenses', p.operatingExpenses, 'out'),
      row('Net profit', p.netProfit, 'result', `${p.netMarginPercent.toFixed(1)}% margin`),
    ];
  });
  readonly foodCostPct = computed(() => {
    const p = this.pl();
    return p && p.netRevenue > 0 ? (p.costOfGoods / p.netRevenue) * 100 : null;
  });

  // ----- Staff today -----
  readonly staffToday = computed(() => {
    const r = this.register();
    if (!r) return null;
    const rows = r.rows.filter((x) => x.isActive);
    const by = (pred: (s: string | undefined) => boolean) => rows.filter((x) => pred(x.record?.status)).length;
    const onDuty = rows.filter((x) => x.record?.checkInAt && !x.record.checkOutAt).length;
    return {
      total: rows.length,
      present: by((s) => s === 'Present' || s === 'Late' || s === 'HalfDay'),
      late: by((s) => s === 'Late'),
      away: by((s) => s === 'Absent' || s === 'Leave'),
      off: by((s) => s === 'WeeklyOff' || s === 'Holiday'),
      unmarked: rows.filter((x) => !x.record).length,
      onDuty,
      lateNames: rows.filter((x) => x.record?.status === 'Late').map((x) => x.fullName.split(' ')[0]).slice(0, 3),
      holiday: r.isHoliday ? r.holidayName ?? 'Holiday' : null,
    };
  });

  // ----- Needs attention -----
  readonly attention = computed<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    if (this.lateCount() > 0) {
      items.push({ key: 'late-tickets', severity: 'Critical', icon: 'mi mi-timer', title: `${this.lateCount()} kitchen ticket${this.lateCount() === 1 ? '' : 's'} running late`,
        detail: 'Past target prep time', count: 1, action: { label: 'View tickets', route: '/kitchen' }, ids: [] });
    }
    const long = this.longSeated();
    if (long.length) {
      items.push({ key: 'long-tables', severity: 'Warning', icon: 'mi mi-hourglass_empty', title: `${long.length} table${long.length === 1 ? '' : 's'} seated over an hour`,
        detail: long.slice(0, 5).map((t) => t.tableNumber).join(', '), count: 1, action: this.can.floorPage ? { label: 'Open floor', route: '/floor' } : null, ids: [] });
    }
    const y = this.yesterdayBills();
    if (this.cashClosedYesterday() === false && (y === null || y.length > 0)) {
      items.push({ key: 'cash-close', severity: 'Warning', icon: 'mi mi-account_balance_wallet', title: "Yesterday's cash isn't closed",
        detail: 'Count the drawer and close the day', count: 1, action: { label: 'Close cash', route: '/cash-close' }, ids: [] });
    }
    for (const g of groupAlerts(this.alerts())) items.push(this.fromGroup(g));
    const rank = { Critical: 0, Warning: 1, Info: 2 };
    return items.sort((a, b) => rank[a.severity] - rank[b.severity]);
  });

  private fromGroup(g: AlertGroup): AttentionItem {
    const icon: Record<string, string> = {
      LowStock: 'mi mi-inventory_2', ExpiryNear: 'mi mi-event_upcoming', ComplianceExpiry: 'mi mi-task', KitchenDelay: 'mi mi-timer',
      OrderCancelled: 'mi mi-cancel', PaymentFailed: 'mi mi-credit_card', GuestOrder: 'mi mi-room_service', GuestRequest: 'mi mi-campaign',
    };
    return {
      key: 'alert-' + g.type, severity: g.severity, icon: icon[g.type] ?? 'mi mi-notifications', title: g.latest.message,
      detail: formatDhaka(g.latest.createdAt, 'h:mm a, d MMM'), count: g.count, action: ALERT_ACTION[g.type] ?? null, ids: g.ids,
    };
  }

  readonly dismissing = signal<string | null>(null);

  dismiss(item: AttentionItem): void {
    if (!item.ids.length || this.dismissing()) return;
    this.dismissing.set(item.key);
    this.ops.markAlertsRead(item.ids).subscribe({
      next: () => {
        this.alerts.update((list) => list.filter((a) => !item.ids.includes(a.alertId)));
        this.dismissing.set(null);
      },
      error: () => this.dismissing.set(null),
    });
  }

  orderTypeLabel(t: string): string {
    return t === 'DineIn' ? 'Dine-in' : t === 'RoomService' ? 'Room service' : t;
  }

  refreshAll(): void {
    this.poller.refresh();
    this.insights.refresh();
  }
}
