import { AttendanceStatus } from '../../core/api/api.models';
import { formatDhaka } from '../../core/time/business-time';

export interface StatusMeta {
  label: string;
  short: string;
  color: string;
  icon: string;
  /** A day the employee worked: may carry check-in/out times. */
  worked: boolean;
}

/** Shared by the register, the month sheet and the dashboard card. */
export const STATUS_META: Record<AttendanceStatus, StatusMeta> = {
  Present: { label: 'Present', short: 'P', color: '#10b981', icon: 'mi mi-check_circle', worked: true },
  Late: { label: 'Late', short: 'L', color: '#f59e0b', icon: 'mi mi-schedule', worked: true },
  HalfDay: { label: 'Half day', short: '½', color: '#06b6d4', icon: 'mi mi-timelapse', worked: true },
  Absent: { label: 'Absent', short: 'A', color: '#ef4444', icon: 'mi mi-cancel', worked: false },
  Leave: { label: 'Leave', short: 'Lv', color: '#8b5cf6', icon: 'mi mi-beach_access', worked: false },
  WeeklyOff: { label: 'Weekly off', short: 'O', color: '#94a3b8', icon: 'mi mi-weekend', worked: false },
  Holiday: { label: 'Holiday', short: 'H', color: '#64748b', icon: 'mi mi-celebration', worked: false },
};

/** Buttons on the register. "Late" is not offered: the server decides it from the check-in time. */
export const MARKABLE: AttendanceStatus[] = ['Present', 'HalfDay', 'Absent', 'Leave', 'WeeklyOff', 'Holiday'];

/** 135 → "2h 15m", 40 → "40m", 0 → "0m". */
export function minutesLabel(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes ?? 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

/** UTC timestamp → "HH:mm" Dhaka time, for <input type="time">. */
export function dhakaTimeInput(utc: string | null | undefined): string {
  return utc ? formatDhaka(utc, 'HH:mm') : '';
}

/** "yyyy-MM-dd" → "yyyy-MM". */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** "2026-12" + 1 → "2027-01". */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** "2026-12" → "December 2026". */
export function monthLabel(month: string): string {
  return new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "2026-12-07" → { day: 7, weekday: "Mo", weekend: false }. Friday is the weekly holiday in Bangladesh. */
export function dayHead(date: string): { day: number; weekday: string; friday: boolean } {
  const d = new Date(`${date}T12:00:00Z`);
  return {
    day: d.getUTCDate(),
    weekday: d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2),
    friday: d.getUTCDay() === 5,
  };
}
