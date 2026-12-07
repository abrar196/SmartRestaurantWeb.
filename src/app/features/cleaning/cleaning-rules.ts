import { CleaningFrequency, CleaningLog, CleaningTaskState } from '../../core/api/api.models';
import { addDays } from '../../core/time/business-time';

export const FREQUENCIES: { label: string; value: CleaningFrequency }[] = [
  { label: 'Daily', value: 'Daily' },
  { label: 'Weekly (Sat–Fri)', value: 'Weekly' },
  { label: 'Monthly', value: 'Monthly' },
];

export const STATE_META: Record<CleaningTaskState, { label: string; color: string; icon: string }> = {
  Done: { label: 'Done', color: '#059669', icon: 'mi mi-task_alt' },
  Partly: { label: 'In progress', color: '#d97706', icon: 'mi mi-timelapse' },
  Due: { label: 'Due', color: '#dc2626', icon: 'mi mi-cleaning_services' },
};

/** "3× a day", "Once a day", "Weekly", "Monthly". */
export function frequencyLabel(frequency: CleaningFrequency, timesPerDay: number): string {
  if (frequency === 'Weekly') return 'Weekly';
  if (frequency === 'Monthly') return 'Monthly';
  return timesPerDay > 1 ? `${timesPerDay}× a day` : 'Once a day';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "7 Dec" */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** What period a weekly or monthly task is due in: "5–11 Dec", "December". Daily tasks: empty. */
export function periodLabel(frequency: CleaningFrequency, from: string, to: string): string {
  if (frequency === 'Daily') return '';
  if (frequency === 'Monthly') return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(from.slice(5, 7)) - 1];
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return sameMonth ? `${Number(from.slice(8))}–${shortDate(to)}` : `${shortDate(from)} – ${shortDate(to)}`;
}

/** Green from 90 %, amber from 60 %, red below. */
export function scoreColor(percent: number): string {
  return percent >= 90 ? '#059669' : percent >= 60 ? '#d97706' : '#dc2626';
}

/** Same rule as the API: your own entry, today, not yet inspected. Managers may void any entry. */
export function canVoid(log: CleaningLog, myEmployeeId: number | null | undefined, recordedByMe: boolean, today: string, isManager: boolean): boolean {
  if (log.isVoided) return false;
  if (isManager) return true;
  return !!myEmployeeId && recordedByMe && log.businessDate === today && log.inspection === null;
}

/** An entry is "mine" when I did it and nobody else typed it in for me. */
export function recordedByMe(log: CleaningLog, myEmployeeId: number | null | undefined): boolean {
  return !!myEmployeeId && log.doneById === myEmployeeId && log.recordedByName === null;
}

/** Report range for a preset, ending today. */
export function presetRange(preset: '7d' | '30d' | 'month', today: string): { from: string; to: string } {
  if (preset === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: addDays(today, preset === '7d' ? -6 : -29), to: today };
}
