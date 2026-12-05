import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { isNetworkFailure } from './network';

// Endpoints that do not take a bearer token and must never trigger a refresh-and-retry.
// '/guest/' is the public table QR page: never send a staff token from a guest's phone.
const ANONYMOUS = ['/auth/login', '/auth/refresh', '/auth/mfa/setup', '/auth/mfa/enable', '/guest/'];

const isApi = (url: string) => url.startsWith(environment.apiBaseUrl);
const isAnonymous = (url: string) => ANONYMOUS.some((p) => url.includes(p));

const withToken = (req: HttpRequest<unknown>, token: string | null) =>
  token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

/**
 * Adds the access token to API calls. On 401 it renews the token once and retries;
 * if renewal fails the user is sent to the login page.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApi(req.url) || isAnonymous(req.url)) return next(req);

  const auth = inject(AuthService);

  return next(withToken(req, auth.getAccessToken())).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);

      return auth.refresh().pipe(
        catchError((refreshErr) => {
          // A refresh that could not reach the server is not a rejected session: keep the user signed in (offline billing).
          if (!isNetworkFailure(refreshErr)) auth.sessionExpired();
          return throwError(() => refreshErr);
        }),
        switchMap((token) => next(withToken(req, token))),
      );
    }),
  );
};
