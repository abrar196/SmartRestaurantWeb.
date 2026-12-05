import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, map, of, shareReplay, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { isNetworkFailure } from '../http/network';
import {
  CurrentUser,
  LoginRequest,
  LoginResponse,
  MfaCredentialsRequest,
  MfaEnableRequest,
  MfaRecoveryCodesResponse,
  MfaSetupResponse,
  RefreshResponse,
} from './auth.models';

const REFRESH_KEY = 'srm.refreshToken';
const USER_KEY = 'srm.user';

/**
 * Token handling:
 * - Access token (15 min) lives in memory only.
 * - Refresh token (30 days) is in localStorage, because the API takes it in the request body.
 *   Moving it to an HttpOnly cookie would be safer against XSS but needs an API change.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = `${environment.apiBaseUrl}/auth`;

  private accessToken: string | null = null;
  private refreshInFlight$: Observable<string> | null = null;

  private readonly _user = signal<CurrentUser | null>(readUser());
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);

  /** Credentials kept in memory only while a user goes from login to two-step setup. Never stored. */
  pendingMfaEnrollment: MfaCredentialsRequest | null = null;

  getAccessToken(): string | null {
    return this.accessToken;
  }

  hasPermission(code: string): boolean {
    return this._user()?.permissions.includes(code) ?? false;
  }

  hasAnyPermission(codes: readonly string[]): boolean {
    return codes.length === 0 || codes.some((c) => this.hasPermission(c));
  }

  login(request: LoginRequest): Observable<CurrentUser> {
    return this.http.post<LoginResponse>(`${this.api}/login`, request).pipe(
      map((r) => {
        const user: CurrentUser = {
          employeeId: r.employeeId,
          fullName: r.fullName,
          outletId: r.outletId,
          roleName: r.roleName,
          permissions: r.permissions ?? [],
        };
        this.accessToken = r.token;
        localStorage.setItem(REFRESH_KEY, r.refreshToken);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        this._user.set(user);
        this.pendingMfaEnrollment = null;
        return user;
      }),
    );
  }

  /**
   * Gets a new access token. Concurrent callers share one request, because the API rotates
   * the refresh token and a second parallel refresh with the old token would fail.
   */
  refresh(): Observable<string> {
    if (this.refreshInFlight$) return this.refreshInFlight$;

    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return throwError(() => new Error('No refresh token'));

    this.refreshInFlight$ = this.http.post<RefreshResponse>(`${this.api}/refresh`, { refreshToken }).pipe(
      tap((r) => {
        this.accessToken = r.token;
        localStorage.setItem(REFRESH_KEY, r.refreshToken);
      }),
      map((r) => r.token),
      finalize(() => (this.refreshInFlight$ = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refreshInFlight$;
  }

  /** Runs once at startup: if a refresh token is stored, get an access token so a reload keeps the user signed in. */
  async restoreSession(): Promise<void> {
    if (!localStorage.getItem(REFRESH_KEY) || !this._user()) {
      this.clearLocal();
      return;
    }
    try {
      await firstValueFrom(this.refresh());
    } catch (err) {
      // No connection (offline billing): stay signed in on this device; the token is renewed when the server is back.
      if (!isNetworkFailure(err)) this.clearLocal();
    }
  }

  logout(): void {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    const done = () => {
      this.clearLocal();
      void this.router.navigate(['/login']);
    };
    if (!refreshToken || !this.accessToken) {
      done();
      return;
    }
    this.http
      .post<void>(`${this.api}/logout`, { refreshToken })
      .pipe(catchError(() => of(undefined)))
      .subscribe(done);
  }

  /** Called by the interceptor when the session cannot be renewed. */
  sessionExpired(): void {
    this.clearLocal();
    void this.router.navigate(['/login'], { queryParams: { expired: 1 } });
  }

  setupMfa(request: MfaCredentialsRequest): Observable<MfaSetupResponse> {
    return this.http.post<MfaSetupResponse>(`${this.api}/mfa/setup`, request);
  }

  enableMfa(request: MfaEnableRequest): Observable<MfaRecoveryCodesResponse> {
    return this.http.post<MfaRecoveryCodesResponse>(`${this.api}/mfa/enable`, request);
  }

  private clearLocal(): void {
    this.accessToken = null;
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    this._user.set(null);
  }
}

function readUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}
