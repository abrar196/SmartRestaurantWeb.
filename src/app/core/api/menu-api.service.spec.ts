import { formatWeekDays, parseWeekDays } from './menu-api.service';

describe('WeekDays flags', () => {
  it('parses the API flag names', () => {
    expect(parseWeekDays('All')).toHaveLength(7);
    expect(parseWeekDays('Friday, Saturday')).toEqual(['Saturday', 'Friday']);
    expect(parseWeekDays('None')).toEqual([]);
    expect(parseWeekDays(null)).toEqual([]);
  });

  it('formats days back for the API', () => {
    expect(formatWeekDays(['Friday', 'Saturday'])).toBe('Saturday, Friday');
    expect(formatWeekDays(['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])).toBe('All');
    expect(formatWeekDays([])).toBe('None');
  });
});
