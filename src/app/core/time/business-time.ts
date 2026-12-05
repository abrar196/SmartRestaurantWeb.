import { formatInTimeZone } from 'date-fns-tz';

/** All outlets run on Dhaka time; a business day starts at 04:00 (a 02:00 sale belongs to the previous day). */
export const BUSINESS_TIME_ZONE = 'Asia/Dhaka';
export const BUSINESS_DAY_START_HOUR = 4;

const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Parses a UTC timestamp from the API. The API stores UTC but sends it without a "Z"
 * (e.g. "2026-12-04T10:15:00"), which browsers would read as local time.
 * Do NOT use this for reservation ReserveTime: that field is Dhaka wall-clock time.
 */
export function parseUtc(value: string | Date): Date {
  if (value instanceof Date) return value;
  return new Date(HAS_OFFSET.test(value) ? value : `${value}Z`);
}

/** Business date (yyyy-MM-dd) for an instant, by Dhaka time with the 04:00 cut-off. */
export function dhakaBusinessDate(at: Date = new Date()): string {
  const shifted = new Date(at.getTime() - BUSINESS_DAY_START_HOUR * 60 * 60 * 1000);
  return formatInTimeZone(shifted, BUSINESS_TIME_ZONE, 'yyyy-MM-dd');
}

/** Show a UTC timestamp from the API in Dhaka time. */
export function formatDhaka(utc: string | Date, pattern = 'dd MMM yyyy, hh:mm a'): string {
  return formatInTimeZone(parseUtc(utc), BUSINESS_TIME_ZONE, pattern);
}

/** Bangladesh mobile number, same rule as the API (BdPatterns.MobilePhone). */
export const BD_MOBILE = /^(?:\+?88)?01[3-9]\d{8}$/;

/** Dhaka wall-clock "yyyy-MM-ddTHH:mm:00" from a date ("yyyy-MM-dd") and time ("HH:mm"). No offset: the API treats it as Dhaka time. */
export function dhakaWallClock(date: string, time: string): string {
  return `${date}T${time.length === 5 ? time : time.slice(0, 5)}:00`;
}

/** Splits a Dhaka wall-clock string from the API into its date and "HH:mm" parts, without any timezone conversion. */
export function splitWallClock(value: string): { date: string; time: string; minutes: number } {
  const [date, rest = '00:00'] = value.split('T');
  const time = rest.slice(0, 5);
  const [h, m] = time.split(':').map(Number);
  return { date, time, minutes: h * 60 + m };
}

/** "7:30 PM" from a Dhaka wall-clock string. */
export function wallClockLabel(value: string): string {
  const { time } = splitWallClock(value);
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Adds days to a "yyyy-MM-dd" date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
