import { MARKABLE, STATUS_META, addMonths, dayHead, dhakaTimeInput, minutesLabel, monthLabel, monthOf } from './attendance-rules';

describe('attendance rules', () => {
  it('formats minutes as hours and minutes', () => {
    expect(minutesLabel(0)).toBe('0m');
    expect(minutesLabel(40)).toBe('40m');
    expect(minutesLabel(120)).toBe('2h');
    expect(minutesLabel(135)).toBe('2h 15m');
    expect(minutesLabel(null)).toBe('0m');
  });

  it('moves between months across the year end', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-05', 0)).toBe('2026-05');
    expect(monthOf('2026-12-07')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('December 2026');
  });

  it('shows UTC times as Dhaka wall-clock time', () => {
    expect(dhakaTimeInput('2026-12-07T05:10:00Z')).toBe('11:10');
    expect(dhakaTimeInput(null)).toBe('');
  });

  it('marks Fridays in the month sheet', () => {
    expect(dayHead('2026-12-04')).toEqual({ day: 4, weekday: 'Fr', friday: true });
    expect(dayHead('2026-12-07').friday).toBe(false);
  });

  it('never offers Late as a button: the server decides it', () => {
    expect(MARKABLE).not.toContain('Late');
    expect(STATUS_META.Late.worked).toBe(true);
    expect(STATUS_META.Absent.worked).toBe(false);
  });
});
