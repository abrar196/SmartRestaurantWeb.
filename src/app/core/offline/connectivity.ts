import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { isNetworkFailure } from '../http/network';

/** Whether the API can be reached right now, learned from every API call (no extra traffic) and the browser's online events. */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  private readonly _reachable = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly reachable = this._reachable.asReadonly();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', () => this._reachable.set(false));
    }
  }

  set(reachable: boolean): void {
    if (this._reachable() !== reachable) this._reachable.set(reachable);
  }
}

/** Marks the API reachable on any answer from it, and unreachable when a call gets no answer (offline billing). */
export const connectivityInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiBaseUrl)) return next(req);
  const connectivity = inject(ConnectivityService);
  return next(req).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) connectivity.set(true);
      },
      error: (err: unknown) => connectivity.set(!isNetworkFailure(err)),
    }),
  );
};
