import { Alert, AlertSeverity, AlertType, BillSummary, RestaurantTable, SalesReport } from '../../core/api/api.models';
import { addDays, formatDhaka, parseUtc } from '../../core/time/business-time';
import { eachDay, previousRange, rangeDays } from '../reports/report-utils';

// ---------------------------------------------------------------------------
// Date range (kept in the URL: ?range=today|7d|month|custom&from=…&to=…)
// ---------------------------------------------------------------------------

export type DashRange = 'today' | '7d' | 'month' | 'custom';

export interface RangeState {
  range: DashRange;
  from: string;
  to: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Longest custom range; keeps the per-day sparkline requests bounded. */
export const MAX_CUSTOM_DAYS = 92;

/** Reads the range from query params; anything invalid falls back to today. */
export function parseRange(params: Record<string, string | undefined>, today: string): RangeState {
  const range = params['range'] as DashRange | undefined;
  if (range === '7d') return { range, from: addDays(today, -6), to: today };
  if (range === 'month') return { range, from: `${today.slice(0, 8)}01`, to: today };
  if (range === 'custom') {
    const from = params['from'] ?? '';
    const to = params['to'] ?? '';
    if (DATE.test(from) && DATE.test(to) && from <= to && to <= today && rangeDays(from, to) <= MAX_CUSTOM_DAYS) {
      return { range, from, to };
    }
  }
  return { range: 'today', from: today, to: today };
}

/** The period the KPI deltas compare against. */
export function comparisonLabel(s: RangeState): string {
  if (s.range === 'today') return 'vs same time yesterday';
  if (s.from === s.to) return 'vs day before';
  return `vs previous ${rangeDays(s.from, s.to)} days`;
}

export { previousRange };

/** Days drawn in the sparklines: the last 7 days for a single day, otherwise every day of the range. */
export function sparkDays(s: RangeState): string[] {
  return s.from === s.to ? eachDay(addDays(s.to, -6), s.to) : eachDay(s.from, s.to);
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

export interface Delta {
  /** Rounded % change, or null with no base to compare against. */
  pct: number | null;
  dir: 'up' | 'down' | 'flat';
}

export function delta(current: number, previous: number): Delta {
  if (!previous) return { pct: null, dir: current > 0 ? 'up' : 'flat' };
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return { pct, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

/** Paid bills created up to `cutoffMs` (UTC ms): their total and count. */
export function billsUpTo(bills: BillSummary[], cutoffMs: number): { total: number; count: number } {
  let total = 0;
  let count = 0;
  for (const b of bills) {
    if (b.status === 'Paid' && parseUtc(b.createdAt).getTime() <= cutoffMs) {
      total += b.totalAmount;
      count++;
    }
  }
  return { total, count };
}

// ---------------------------------------------------------------------------
// Sales by hour (business day runs 04:00 → 03:59, Dhaka time)
// ---------------------------------------------------------------------------

export interface HourBucket {
  /** 4..27, so the hours after midnight sort after the evening. */
  slot: number;
  label: string;
  value: number;
  bills: number;
  compare: number;
}

export function hourLabel(slot: number): string {
  const h = slot % 24;
  return h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`;
}

function slotOf(iso: string): number {
  const h = Number(formatDhaka(iso, 'H'));
  return h < 4 ? h + 24 : h;
}

/**
 * Paid-bill totals per hour for one business day, with a comparison day overlaid.
 * The axis is trimmed to the hours that have sales, widened to at least 10:00–22:00
 * and to the current hour while the day is still running.
 */
export function hourlySales(bills: BillSummary[], compareBills: BillSummary[], currentSlot: number | null): HourBucket[] {
  const val = new Map<number, number>();
  const cnt = new Map<number, number>();
  const cmp = new Map<number, number>();
  for (const b of bills) {
    if (b.status !== 'Paid') continue;
    const s = slotOf(b.createdAt);
    val.set(s, (val.get(s) ?? 0) + b.totalAmount);
    cnt.set(s, (cnt.get(s) ?? 0) + 1);
  }
  for (const b of compareBills) {
    if (b.status !== 'Paid') continue;
    const s = slotOf(b.createdAt);
    cmp.set(s, (cmp.get(s) ?? 0) + b.totalAmount);
  }
  const used = [...val.keys(), ...cmp.keys()];
  let lo = Math.min(10, ...used);
  let hi = Math.max(22, ...used);
  if (currentSlot !== null) hi = Math.max(hi, currentSlot);
  lo = Math.max(4, lo);
  hi = Math.min(27, hi);
  const out: HourBucket[] = [];
  for (let s = lo; s <= hi; s++) {
    out.push({ slot: s, label: hourLabel(s), value: val.get(s) ?? 0, bills: cnt.get(s) ?? 0, compare: cmp.get(s) ?? 0 });
  }
  return out;
}

/** Business-day hour slot (4..27) for an instant. */
export function currentSlot(nowMs: number): number {
  return slotOf(new Date(nowMs).toISOString());
}

// ---------------------------------------------------------------------------
// Sparkline
// ---------------------------------------------------------------------------

/** SVG path for a sparkline in a `w`×`h` box, with 2px padding so the stroke is not clipped. */
export function sparkPath(values: number[], w: number, h: number): { line: string; area: string; last: { x: number; y: number } | null } {
  if (values.length < 2) return { line: '', area: '', last: null };
  const max = Math.max(...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const pad = 2;
  const pts = values.map((v, i) => ({
    x: pad + (i / (values.length - 1)) * (w - pad * 2),
    y: pad + (1 - (v - min) / span) * (h - pad * 2),
  }));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${h} L${pts[0].x.toFixed(1)},${h} Z`;
  return { line, area, last: pts[pts.length - 1] };
}

// ---------------------------------------------------------------------------
// Donut
// ---------------------------------------------------------------------------

export interface DonutSlice<T> {
  item: T;
  /** SVG arc path. */
  d: string;
  pct: number;
}

/** Ring segments with a small gap between them (2px surface gap at the default size). */
export function donutSlices<T>(items: T[], value: (t: T) => number, r = 52, thickness = 16, gapDeg = 1.6): DonutSlice<T>[] {
  const total = items.reduce((s, t) => s + Math.max(0, value(t)), 0);
  if (!total) return [];
  const inner = r - thickness;
  const pt = (rad: number, deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(rad * Math.cos(a)).toFixed(2)},${(rad * Math.sin(a)).toFixed(2)}`;
  };
  const many = items.filter((t) => value(t) > 0).length > 1;
  let start = 0;
  return items
    .filter((t) => value(t) > 0)
    .map((item) => {
      const sweep = (value(item) / total) * 360;
      const gap = many ? Math.min(gapDeg, sweep / 3) : 0;
      const a0 = start + gap / 2;
      // An arc cannot start and end at the same point, so a lone full ring stops just short of 360°.
      const a1 = Math.min(start + sweep - gap / 2, start + 359.99);
      start += sweep;
      const large = a1 - a0 > 180 ? 1 : 0;
      const d = `M${pt(r, a0)} A${r},${r} 0 ${large} 1 ${pt(r, a1)} L${pt(inner, a1)} A${inner},${inner} 0 ${large} 0 ${pt(inner, a0)} Z`;
      return { item, d, pct: (value(item) / total) * 100 };
    });
}

// ---------------------------------------------------------------------------
// Needs attention
// ---------------------------------------------------------------------------

const SEVERITY_RANK: Record<AlertSeverity, number> = { Critical: 0, Warning: 1, Info: 2 };

export interface AlertAction {
  label: string;
  route: string;
  queryParams?: Record<string, string>;
}

/** Where an alert is dealt with. Only existing pages; no query a page does not read. */
export const ALERT_ACTION: Partial<Record<AlertType, AlertAction>> = {
  LowStock: { label: 'Reorder', route: '/purchasing' },
  ExpiryNear: { label: 'Check stock', route: '/stock' },
  KitchenDelay: { label: 'View tickets', route: '/kitchen' },
  OrderCancelled: { label: 'Open orders', route: '/orders' },
  PaymentFailed: { label: 'Open bills', route: '/bills' },
  GuestOrder: { label: 'Open orders', route: '/orders' },
  GuestRequest: { label: 'Open floor', route: '/floor' },
  OfflineSaleMismatch: { label: 'Review', route: '/offline-sales' },
  OfflineLateSale: { label: 'Review', route: '/offline-sales' },
  DeliveryPayoutMismatch: { label: 'Review', route: '/delivery-apps' },
  ComplianceExpiry: { label: 'Open settings', route: '/settings' },
};

export interface AlertGroup {
  type: AlertType;
  severity: AlertSeverity;
  /** Newest alert of the group; its message is shown. */
  latest: Alert;
  count: number;
  ids: number[];
}

/** Repeated alerts of the same type fold into one row; worst severity first, then newest. */
export function groupAlerts(alerts: Alert[]): AlertGroup[] {
  const map = new Map<AlertType, AlertGroup>();
  for (const a of alerts) {
    const g = map.get(a.alertType);
    if (!g) {
      map.set(a.alertType, { type: a.alertType, severity: a.severity, latest: a, count: 1, ids: [a.alertId] });
      continue;
    }
    g.count++;
    g.ids.push(a.alertId);
    if (SEVERITY_RANK[a.severity] < SEVERITY_RANK[g.severity]) g.severity = a.severity;
    if (a.createdAt > g.latest.createdAt) g.latest = a;
  }
  return [...map.values()].sort(
    (x, y) => SEVERITY_RANK[x.severity] - SEVERITY_RANK[y.severity] || y.latest.createdAt.localeCompare(x.latest.createdAt),
  );
}

// ---------------------------------------------------------------------------
// Profit / loss pie
// ---------------------------------------------------------------------------

export interface ProfitPieInput {
  netRevenue: number;
  ingredientCost: number;
  wasteCost: number;
  operatingExpenses: number;
  netProfit: number;
}

export interface ProfitPie {
  /** Profit: the slices add up to net revenue (where each taka went). Loss: they are the costs, which exceed revenue. */
  slices: { key: string; label: string; color: string; amount: number }[];
  loss: boolean;
  /** Net profit (or loss, as a positive number) as a share of net revenue; null without revenue. */
  marginPct: number | null;
}

/**
 * Splits the P&L into pie slices. A pie cannot show a negative slice, so on a loss the pie shows what the costs
 * were made of and the loss itself is stated beside it. Null when there is nothing to draw.
 */
export function profitPie(p: ProfitPieInput): ProfitPie | null {
  const loss = p.netProfit < 0;
  const all = [
    { key: 'ingredients', label: 'Ingredients', color: '#e8a089', amount: p.ingredientCost },
    { key: 'waste', label: 'Waste', color: '#d97706', amount: p.wasteCost },
    { key: 'expenses', label: 'Operating expenses', color: '#64748b', amount: p.operatingExpenses },
    { key: 'profit', label: 'Net profit', color: '#10b981', amount: loss ? 0 : p.netProfit },
  ];
  const slices = all.filter((s) => s.amount > 0);
  if (!slices.length) return null;
  const marginPct = p.netRevenue > 0 ? (Math.abs(p.netProfit) / p.netRevenue) * 100 : null;
  return { slices, loss, marginPct };
}

// ---------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------

/** Long-seated tables are flagged after this many minutes. */
export const LONG_SEATED_MIN = 60;

/** An occupied table seated for an hour or more. */
export function isLongSeated(t: RestaurantTable, minutesSince: (iso: string) => number): boolean {
  return t.status === 'Occupied' && !!t.seatedSince && minutesSince(t.seatedSince) >= LONG_SEATED_MIN;
}

/** One row of the "Needs attention" panel. */
export interface AttentionItem {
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

/** Today's attendance in numbers, for the "Staff today" panel. */
export interface StaffToday {
  total: number;
  present: number;
  late: number;
  away: number;
  off: number;
  unmarked: number;
  onDuty: number;
  lateNames: string[];
  holiday: string | null;
}

export type SellerSort = 'quantitySold' | 'revenue' | 'profit';
export type TopItem = SalesReport['topItems'][number];

/** The six best sellers by the chosen measure, each with its bar length (0–100) against the leader. */
export function rankTopItems(items: TopItem[], key: SellerSort): (TopItem & { pct: number })[] {
  const top = [...items].sort((a, b) => b[key] - a[key]).slice(0, 6);
  const max = Math.max(1, ...top.map((i) => i[key]));
  return top.map((i) => ({ ...i, pct: (Math.max(0, i[key]) / max) * 100 }));
}
