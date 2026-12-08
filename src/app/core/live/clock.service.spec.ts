import { TestBed } from '@angular/core/testing';
import { ClockService } from './clock.service';

describe('ClockService.since', () => {
  let clock: ClockService;
  const now = Date.parse('2026-12-08T12:00:00Z');
  const before = (minutes: number) => new Date(now - minutes * 60000).toISOString();

  beforeEach(() => {
    clock = TestBed.inject(ClockService);
    clock.now.set(now);
  });

  it('keeps short ages short and long ages readable', () => {
    expect(clock.since(before(0))).toBe('just now');
    expect(clock.since(before(25))).toBe('25m');
    expect(clock.since(before(125))).toBe('2h 05m');
    expect(clock.since(before(359 * 60 + 13))).toBe('14d 23h');
  });
});
