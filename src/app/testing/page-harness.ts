import { HttpErrorResponse } from '@angular/common/http';
import { Provider, Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { ClockService } from '../core/live/clock.service';
import { ToastService } from '../shared/ui';

/** Fixed business date for page tests. */
export const TODAY = '2026-12-08';

/**
 * Creates a page component's class without rendering its template, with every permission granted,
 * a fixed clock and a recording toast. Pass mocks for the page's API services in `providers`.
 */
export function createPage<T>(page: Type<T>, providers: Provider[]): { page: T; toast: { add: ReturnType<typeof vi.fn> } } {
  const toast = { add: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { hasPermission: () => true, hasAnyPermission: () => true } },
      { provide: ClockService, useValue: { businessDate: signal(TODAY), now: signal(Date.parse(`${TODAY}T06:00:00Z`)) } },
      { provide: ToastService, useValue: toast },
      ...providers,
    ],
  });
  return { page: TestBed.runInInjectionContext(() => new page()), toast };
}

/** A request that timed out or lost its reply: the server may or may not have saved it. */
export const lostReply = () => throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }));

/** The idempotency key of each call made to a mocked API method, read from the given argument. */
export function keysSent(fn: ReturnType<typeof vi.fn>, read: (args: unknown[]) => string | null | undefined): (string | null | undefined)[] {
  return fn.mock.calls.map((args) => read(args));
}
