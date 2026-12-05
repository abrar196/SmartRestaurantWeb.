import { eachDay, percentChange, presetRange, previousRange, rangeDays, toCsv } from './report-utils';

describe('report utils', () => {
  it('builds preset ranges from the business date', () => {
    expect(presetRange('7d', '2026-12-04')).toEqual({ from: '2026-11-28', to: '2026-12-04' });
    expect(presetRange('month', '2026-12-04')).toEqual({ from: '2026-12-01', to: '2026-12-04' });
    expect(presetRange('lastMonth', '2026-03-15')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetRange('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('compares with the period just before', () => {
    expect(rangeDays('2026-12-01', '2026-12-07')).toBe(7);
    expect(previousRange('2026-12-01', '2026-12-07')).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(5, 0)).toBeNull();
  });

  it('lists every day so empty days show as zero', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('keeps negative numbers numeric', () => {
    expect(toCsv(['Variance'], [[-50]])).toBe('﻿Variance\r\n-50');
  });

  it('writes safe CSV', () => {
    const csv = toCsv(['Item', 'Amount'], [['Kacchi, full', 450], ['=HYPERLINK()', null]]);
    expect(csv).toBe('\uFEFFItem,Amount\r\n"Kacchi, full",450\r\n"\'=HYPERLINK()",');
  });
});
