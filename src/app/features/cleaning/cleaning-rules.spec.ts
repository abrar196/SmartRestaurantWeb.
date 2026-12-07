import { CleaningLog } from '../../core/api/api.models';
import { canVoid, frequencyLabel, periodLabel, presetRange, recordedByMe, scoreColor, shortDate } from './cleaning-rules';

const log = (over: Partial<CleaningLog> = {}): CleaningLog => ({
  cleaningLogId: 1, cleaningTaskId: 1, businessDate: '2026-12-07', doneAt: '2026-12-07T06:00:00Z', doneById: 5, doneByName: 'WT',
  recordedByName: null, note: null, inspection: null, inspectedByName: null, inspectedAt: null, inspectionNote: null,
  isVoided: false, voidReason: null, counts: true, ...over,
});

describe('cleaning rules', () => {
  it('labels how often a task is due', () => {
    expect(frequencyLabel('Daily', 3)).toBe('3× a day');
    expect(frequencyLabel('Daily', 1)).toBe('Once a day');
    expect(frequencyLabel('Weekly', 1)).toBe('Weekly');
  });

  it('labels the period of weekly and monthly tasks', () => {
    expect(periodLabel('Weekly', '2026-12-05', '2026-12-11')).toBe('5–11 Dec');
    expect(periodLabel('Weekly', '2026-11-28', '2026-12-04')).toBe('28 Nov – 4 Dec');
    expect(periodLabel('Monthly', '2026-12-01', '2026-12-31')).toBe('December');
    expect(periodLabel('Daily', '2026-12-07', '2026-12-07')).toBe('');
    expect(shortDate('2026-01-09')).toBe('9 Jan');
  });

  it('colours the score', () => {
    expect(scoreColor(95)).toBe('#059669');
    expect(scoreColor(70)).toBe('#d97706');
    expect(scoreColor(10)).toBe('#dc2626');
  });

  it('lets staff take back only their own uninspected entry from today', () => {
    const today = '2026-12-07';
    expect(canVoid(log(), 5, recordedByMe(log(), 5), today, false)).toBe(true);
    expect(canVoid(log(), 6, recordedByMe(log(), 6), today, false)).toBe(false);
    expect(canVoid(log({ inspection: 'Passed' }), 5, true, today, false)).toBe(false);
    expect(canVoid(log({ businessDate: '2026-12-06' }), 5, true, today, false)).toBe(false);
    expect(canVoid(log({ isVoided: true }), 5, true, today, true)).toBe(false);
    expect(canVoid(log({ inspection: 'Passed' }), 9, false, today, true)).toBe(true);
    expect(recordedByMe(log({ recordedByName: 'MG' }), 5)).toBe(false);
  });

  it('makes report ranges ending today', () => {
    expect(presetRange('7d', '2026-12-07')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(presetRange('month', '2026-12-07')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(presetRange('30d', '2026-12-07')).toEqual({ from: '2026-11-08', to: '2026-12-07' });
  });
});
