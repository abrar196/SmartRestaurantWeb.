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
  OutletOption,
  RefreshResponse,
} from './auth.models';

const REFRESH_KEY = 'srm.refreshToken';
const USER_KEY = 'srm.user';
/** Multi-outlet: the outlet last worked in on this device, sent with the next login. */
const LAST_OUTLET_KEY = 'srm.lastOutlet';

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
    const outletId = request.outletId ?? (Number(localStorage.getItem(LAST_OUTLET_KEY)) || null);
    return this.http.post<LoginResponse>(`${this.api}/login`, { ...request, outletId }).pipe(
      map((r) => {
        const user = this.applySession(r);
        this.pendingMfaEnrollment = null;
        return user;
      }),
    );
  }

  /** Outlets this user may work in (from the last sign-in or switch). */
  outlets(): OutletOption[] {
    return this._user()?.outlets ?? [];
  }

  /**
   * Multi-outlet: moves this session to another outlet. The API rotates the refresh token and returns a token
   * for the new outlet. The caller should reload the app afterwards so no data from the old outlet stays on screen.
   */
  switchOutlet(outletId: number): Observable<CurrentUser> {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return throwError(() => new Error('No refresh token'));
    return this.http.post<LoginResponse>(`${this.api}/switch-outlet`, { outletId, refreshToken }).pipe(map((r) => this.applySession(r)));
  }

  /** Re-reads the outlet list (after an outlet is opened, closed or renamed). */
  reloadOutlets(): Observable<OutletOption[]> {
    return this.http.get<OutletOption[]>(`${this.api}/outlets`).pipe(
      tap((outlets) => {
        const u = this._user();
        if (!u) return;
        this.saveUser({ ...u, outlets, outletName: outlets.find((o) => o.outletId === u.outletId)?.name ?? u.outletName });
      }),
    );
  }

  private applySession(r: LoginResponse): CurrentUser {
    const user: CurrentUser = {
      employeeId: r.employeeId,
      fullName: r.fullName,
      outletId: r.outletId,
      outletName: r.outletName,
      homeOutletId: r.homeOutletId,
      outlets: r.outlets ?? [],
      roleName: r.roleName,
      permissions: r.permissions ?? [],
    };
    this.accessToken = r.token;
    localStorage.setItem(REFRESH_KEY, r.refreshToken);
    this.saveUser(user);
    return user;
  }

  private saveUser(user: CurrentUser): void {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem(LAST_OUTLET_KEY, String(user.outletId));
    this._user.set(user);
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
        // Access to the outlet was taken away: the API moved the session back to the home outlet.
        const u = this._user();
        if (u && r.outletId && r.outletId !== u.outletId) {
          const outlets = (u.outlets ?? []).filter((o) => o.outletId !== u.outletId);
          this.saveUser({ ...u, outletId: r.outletId, outlets, outletName: outlets.find((o) => o.outletId === r.outletId)?.name });
        }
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
