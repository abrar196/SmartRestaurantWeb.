import { Injectable, computed, signal } from '@angular/core';
import { dhakaBusinessDate, formatDhaka, parseUtc } from '../time/business-time';

/** One shared one-second tick for clocks, timers and "updated 5s ago" labels. */
@Injectable({ providedIn: 'root' })
export class ClockService {
  readonly now = signal(Date.now());

  readonly dhakaTime = computed(() => formatDhaka(new Date(this.now()), 'hh:mm:ss a'));
  readonly dhakaDate = computed(() => formatDhaka(new Date(this.now()), 'EEE, dd MMM yyyy'));
  readonly businessDate = computed(() => dhakaBusinessDate(new Date(this.now())));

  constructor() {
    setInterval(() => this.now.set(Date.now()), 1000);
  }

  /** "just now", "12s ago", "3m ago". */
  ago(timestamp: number | null): string {
    if (!timestamp) return 'never';
    const s = Math.max(0, Math.round((this.now() - timestamp) / 1000));
    if (s < 3) return 'just now';
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
  }

  /** Minutes since a UTC API timestamp, updated every second. */
  minutesSince(iso: string): number {
    return Math.max(0, Math.floor((this.now() - parseUtc(iso).getTime()) / 60000));
  }

  /** "mm:ss" (or "h:mm:ss") since a UTC API timestamp. */
  elapsed(iso: string): string {
    const total = Math.max(0, Math.floor((this.now() - parseUtc(iso).getTime()) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  /** Short age for lists: "just now", "25m", "2h 05m", "14d 23h". Readable even for tickets left open for days. */
  since(iso: string): string {
    const mins = this.minutesSince(iso);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    if (h < 24) return `${h}h ${String(mins % 60).padStart(2, '0')}m`;
    return `${Math.floor(h / 24)}d ${h % 24}h`;
  }
}
