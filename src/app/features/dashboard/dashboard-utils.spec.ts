import { Alert, BillSummary } from '../../core/api/api.models';
import { billsUpTo, comparisonLabel, delta, donutSlices, groupAlerts, hourlySales, parseRange, profitPie, sparkDays, sparkPath } from './dashboard-utils';

const TODAY = '2026-12-07';

// Dhaka is UTC+6: 13:30 Dhaka = 07:30 UTC.
const bill = (createdAt: string, totalAmount: number, status: BillSummary['status'] = 'Paid'): BillSummary => ({
  billId: Math.random(), invoiceNumber: 'X', status, tableNumbers: null, totalAmount, balanceDue: 0, createdAt,
});

const alert = (alertId: number, alertType: Alert['alertType'], severity: Alert['severity'], createdAt: string): Alert => ({
  alertId, alertType, severity, refType: null, refId: null, message: `${alertType} ${alertId}`, isRead: false, createdAt,
});

describe('dashboard range', () => {
  it('reads presets and falls back to today for anything invalid', () => {
    expect(parseRange({}, TODAY)).toEqual({ range: 'today', from: TODAY, to: TODAY });
    expect(parseRange({ range: '7d' }, TODAY)).toEqual({ range: '7d', from: '2026-12-01', to: TODAY });
    expect(parseRange({ range: 'month' }, TODAY)).toEqual({ range: 'month', from: '2026-12-01', to: TODAY });
    expect(parseRange({ range: 'custom', from: '2026-11-01', to: '2026-11-10' }, TODAY)).toEqual({ range: 'custom', from: '2026-11-01', to: '2026-11-10' });
    // Reversed, in the future, malformed or too long → today.
    expect(parseRange({ range: 'custom', from: '2026-11-10', to: '2026-11-01' }, TODAY).range).toBe('today');
    expect(parseRange({ range: 'custom', from: '2026-12-01', to: '2026-12-09' }, TODAY).range).toBe('today');
    expect(parseRange({ range: 'custom', from: 'x', to: '2026-12-01' }, TODAY).range).toBe('today');
    expect(parseRange({ range: 'custom', from: '2026-01-01', to: '2026-12-01' }, TODAY).range).toBe('today');
    expect(parseRange({ range: 'bogus' }, TODAY).range).toBe('today');
  });

  it('labels the comparison and picks sparkline days', () => {
    expect(comparisonLabel({ range: 'today', from: TODAY, to: TODAY })).toBe('vs same time yesterday');
    expect(comparisonLabel({ range: '7d', from: '2026-12-01', to: TODAY })).toBe('vs previous 7 days');
    expect(sparkDays({ range: 'today', from: TODAY, to: TODAY })).toHaveLength(7);
    expect(sparkDays({ range: 'month', from: '2026-12-01', to: TODAY })).toEqual(
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'],
    );
  });
});

describe('dashboard numbers', () => {
  it('computes rounded deltas and handles a zero base', () => {
    expect(delta(112, 100)).toEqual({ pct: 12, dir: 'up' });
    expect(delta(80, 100)).toEqual({ pct: -20, dir: 'down' });
    expect(delta(100, 100)).toEqual({ pct: 0, dir: 'flat' });
    expect(delta(50, 0)).toEqual({ pct: null, dir: 'up' });
  });

  it('counts only paid bills up to the cut-off', () => {
    const bills = [bill('2026-12-06T05:00:00Z', 100), bill('2026-12-06T09:00:00Z', 200), bill('2026-12-06T06:00:00Z', 999, 'Void')];
    expect(billsUpTo(bills, Date.parse('2026-12-06T07:00:00Z'))).toEqual({ total: 100, count: 1 });
  });
});

describe('sales by hour', () => {
  it('buckets by Dhaka hour, puts after-midnight hours last and overlays the comparison day', () => {
    const today = [bill('2026-12-07T07:30:00Z', 500), bill('2026-12-07T07:45:00Z', 300), bill('2026-12-07T19:10:00Z', 200)];
    const lastWeek = [bill('2026-11-30T07:10:00Z', 400)];
    const out = hourlySales(today, lastWeek, null);
    const at = (slot: number) => out.find((b) => b.slot === slot)!;
    expect(at(13)).toMatchObject({ label: '1p', value: 800, bills: 2, compare: 400 });
    // 19:10 UTC = 01:10 Dhaka, still the same business day → slot 25.
    expect(at(25)).toMatchObject({ label: '1a', value: 200 });
    expect(out[0].slot).toBe(10);
    expect(out[out.length - 1].slot).toBe(25);
  });

  it('shows at least 10:00–22:00 and reaches the current hour', () => {
    const out = hourlySales([], [], 23);
    expect(out[0].slot).toBe(10);
    expect(out[out.length - 1].slot).toBe(23);
  });
});

describe('chart geometry', () => {
  it('builds a sparkline path and needs two points', () => {
    expect(sparkPath([5], 120, 30).line).toBe('');
    const p = sparkPath([0, 10, 5], 120, 30);
    expect(p.line.startsWith('M2.0,28.0')).toBe(true);
    expect(p.last).toEqual({ x: 118, y: 15 });
  });

  it('splits the donut by share and skips zero slices', () => {
    const s = donutSlices([{ v: 75 }, { v: 25 }, { v: 0 }], (x) => x.v);
    expect(s.map((x) => x.pct)).toEqual([75, 25]);
    expect(donutSlices([{ v: 0 }], (x) => x.v)).toEqual([]);
    expect(donutSlices([{ v: 10 }], (x) => x.v)[0].d).toContain('A');
  });
});

describe('needs attention', () => {
  it('groups repeats, keeps the worst severity and sorts critical first', () => {
    const groups = groupAlerts([
      alert(1, 'LowStock', 'Warning', '2026-12-07T05:00:00Z'),
      alert(2, 'LowStock', 'Critical', '2026-12-07T06:00:00Z'),
      alert(3, 'PaymentFailed', 'Warning', '2026-12-07T07:00:00Z'),
      alert(4, 'GuestRequest', 'Info', '2026-12-07T08:00:00Z'),
    ]);
    expect(groups.map((g) => g.type)).toEqual(['LowStock', 'PaymentFailed', 'GuestRequest']);
    expect(groups[0]).toMatchObject({ severity: 'Critical', count: 2, ids: [1, 2] });
    expect(groups[0].latest.alertId).toBe(2);
  });
});

describe('profitPie', () => {
  const base = { netRevenue: 10000, ingredientCost: 3000, wasteCost: 200, operatingExpenses: 4000, netProfit: 2800 };

  it('on a profit, slices add up to net revenue and include the profit', () => {
    const pie = profitPie(base)!;
    expect(pie.loss).toBe(false);
    expect(pie.slices.map((s) => s.key)).toEqual(['ingredients', 'waste', 'expenses', 'profit']);
    expect(pie.slices.reduce((t, s) => t + s.amount, 0)).toBe(10000);
    expect(pie.marginPct).toBeCloseTo(28);
  });

  it('on a loss, shows only the costs and flags the loss', () => {
    const pie = profitPie({ ...base, operatingExpenses: 9000, netProfit: -2200 })!;
    expect(pie.loss).toBe(true);
    expect(pie.slices.some((s) => s.key === 'profit')).toBe(false);
    expect(pie.marginPct).toBeCloseTo(22);
  });

  it('leaves out empty slices and returns null when there is nothing to draw', () => {
    expect(profitPie({ ...base, wasteCost: 0 })!.slices.some((s) => s.key === 'waste')).toBe(false);
    expect(profitPie({ netRevenue: 0, ingredientCost: 0, wasteCost: 0, operatingExpenses: 0, netProfit: 0 })).toBeNull();
  });

  it('has no margin without revenue', () => {
    expect(profitPie({ netRevenue: 0, ingredientCost: 0, wasteCost: 0, operatingExpenses: 500, netProfit: -500 })!.marginPct).toBeNull();
  });
});
