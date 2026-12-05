import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { Observable, finalize } from 'rxjs';

export type LiveStatus = 'connecting' | 'live' | 'paused' | 'error';

export interface Poller {
  /** connecting → live; paused while the tab is hidden; error after a failed refresh (keeps retrying). */
  readonly status: Signal<LiveStatus>;
  readonly lastUpdated: Signal<number | null>;
  /** Refresh now (also resets the timer). */
  refresh(): void;
}

/**
 * Runs `task` now and then every `intervalMs` while the browser tab is visible.
 * - Never overlaps: a slow request delays the next one instead of piling up.
 * - Pauses when the tab is hidden and refreshes as soon as it is shown again.
 * - Stops when the calling component/service is destroyed.
 * Must be called in an injection context (constructor or field initializer).
 *
 * The API has no push channel yet, so this is how screens stay live. If SignalR is added later,
 * a push message can simply call `refresh()`.
 */
export function createPoller(task: () => Observable<unknown>, intervalMs: number): Poller {
  const status = signal<LiveStatus>('connecting');
  const lastUpdated = signal<number | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let destroyed = false;

  const schedule = () => {
    if (timer) clearTimeout(timer);
    if (!destroyed) timer = setTimeout(run, intervalMs);
  };

  const run = () => {
    if (destroyed) return;
    if (document.visibilityState !== 'visible') {
      status.set('paused');
      return; // resumed by the visibilitychange listener
    }
    if (inFlight) return;
    inFlight = true;
    task()
      .pipe(
        finalize(() => {
          inFlight = false;
          schedule();
        }),
      )
      .subscribe({
        next: () => {
          status.set('live');
          lastUpdated.set(Date.now());
        },
        error: () => status.set('error'),
      });
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') run();
  };
  document.addEventListener('visibilitychange', onVisibility);

  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  queueMicrotask(run);

  return {
    status: status.asReadonly(),
    lastUpdated: lastUpdated.asReadonly(),
    refresh: () => {
      if (timer) clearTimeout(timer);
      run();
    },
  };
}
