import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { LoginResponse } from './auth.models';
import { AuthService } from './auth.service';

const api = `${environment.apiBaseUrl}/auth`;

function session(outletId: number, refreshToken: string): LoginResponse {
  return {
    token: 'access-' + outletId,
    expiresAt: '2030-01-01T00:00:00Z',
    employeeId: 7,
    fullName: 'Rahim Uddin',
    outletId,
    outletName: outletId === 1 ? 'Gulshan' : 'Banani',
    homeOutletId: 1,
    outlets: [
      { outletId: 1, name: 'Gulshan', outletType: 'Restaurant', isHome: true, isActive: true },
      { outletId: 2, name: 'Banani', outletType: 'Cafe', isHome: false, isActive: true },
    ],
    roleName: 'Manager',
    permissions: [],
    refreshToken,
    refreshTokenExpiresAt: '2030-01-01T00:00:00Z',
  };
}

describe('AuthService multi-outlet', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('sends the last outlet with the next login and keeps the outlet list', () => {
    localStorage.setItem('srm.lastOutlet', '2');
    auth.login({ userName: 'EMP-1', password: 'x' }).subscribe();
    const req = http.expectOne(`${api}/login`);
    expect(req.request.body.outletId).toBe(2);
    req.flush(session(2, 'r1'));

    expect(auth.user()?.outletId).toBe(2);
    expect(auth.user()?.outletName).toBe('Banani');
    expect(auth.outlets()).toHaveLength(2);
  });

  it('switches outlet with the stored refresh token and stores the rotated one', () => {
    auth.login({ userName: 'EMP-1', password: 'x' }).subscribe();
    http.expectOne(`${api}/login`).flush(session(1, 'r1'));

    auth.switchOutlet(2).subscribe();
    const req = http.expectOne(`${api}/switch-outlet`);
    expect(req.request.body).toEqual({ outletId: 2, refreshToken: 'r1' });
    req.flush(session(2, 'r2'));

    expect(auth.user()?.outletId).toBe(2);
    expect(auth.getAccessToken()).toBe('access-2');
    expect(localStorage.getItem('srm.refreshToken')).toBe('r2');
    expect(localStorage.getItem('srm.lastOutlet')).toBe('2');
  });

  it('follows the API back to the home outlet when access was taken away', () => {
    auth.login({ userName: 'EMP-1', password: 'x', outletId: 2 }).subscribe();
    http.expectOne(`${api}/login`).flush(session(2, 'r1'));

    auth.refresh().subscribe();
    http.expectOne(`${api}/refresh`).flush({ outletId: 1, token: 't', expiresAt: '', refreshToken: 'r2', refreshTokenExpiresAt: '' });

    expect(auth.user()?.outletId).toBe(1);
    expect(auth.user()?.outletName).toBe('Gulshan');
    expect(auth.outlets().map((o) => o.outletId)).toEqual([1]);
  });
});
