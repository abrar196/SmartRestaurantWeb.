import { dhakaBusinessDate } from './business-time';

describe('dhakaBusinessDate', () => {
  it('uses Dhaka time (UTC+6)', () => {
    // 2026-12-04 10:00 UTC = 16:00 Dhaka
    expect(dhakaBusinessDate(new Date('2026-12-04T10:00:00Z'))).toBe('2026-12-04');
  });

  it('counts sales before 04:00 Dhaka as the previous business day', () => {
    // 2026-12-04 03:59 Dhaka = 2026-12-03 21:59 UTC
    expect(dhakaBusinessDate(new Date('2026-12-03T21:59:00Z'))).toBe('2026-12-03');
  });

  it('starts the new business day at 04:00 Dhaka', () => {
    // 2026-12-04 04:00 Dhaka = 2026-12-03 22:00 UTC
    expect(dhakaBusinessDate(new Date('2026-12-03T22:00:00Z'))).toBe('2026-12-04');
  });
});

import { formatDhaka, parseUtc } from './business-time';

describe('parseUtc', () => {
  it('treats API timestamps without an offset as UTC', () => {
    expect(parseUtc('2026-12-04T10:00:00').toISOString()).toBe('2026-12-04T10:00:00.000Z');
  });

  it('keeps an explicit offset', () => {
    expect(parseUtc('2026-12-04T16:00:00+06:00').toISOString()).toBe('2026-12-04T10:00:00.000Z');
    expect(parseUtc('2026-12-04T10:00:00Z').toISOString()).toBe('2026-12-04T10:00:00.000Z');
  });

  it('shows API times in Dhaka time', () => {
    expect(formatDhaka('2026-12-04T10:00:00', 'HH:mm')).toBe('16:00');
  });
});

import { BD_MOBILE, addDays, dhakaWallClock, splitWallClock, wallClockLabel } from './business-time';

describe('reservation wall-clock helpers', () => {
  it('builds a Dhaka wall-clock string with no offset', () => {
    expect(dhakaWallClock('2026-12-04', '19:30')).toBe('2026-12-04T19:30:00');
  });

  it('reads the API value without timezone conversion', () => {
    expect(splitWallClock('2026-12-04T19:30:00')).toEqual({ date: '2026-12-04', time: '19:30', minutes: 1170 });
    expect(wallClockLabel('2026-12-04T19:30:00')).toBe('7:30 PM');
    expect(wallClockLabel('2026-12-04T00:05:00')).toBe('12:05 AM');
    expect(wallClockLabel('2026-12-04T12:00:00')).toBe('12:00 PM');
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('accepts Bangladesh mobile numbers like the API', () => {
    for (const ok of ['01712345678', '+8801712345678', '8801912345678']) expect(BD_MOBILE.test(ok)).toBe(true);
    for (const bad of ['0171234567', '01212345678', '1712345678']) expect(BD_MOBILE.test(bad)).toBe(false);
  });
});
