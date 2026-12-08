import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Signed-in users only. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.isLoggedIn()
    ? true
    : inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** Login pages: a signed-in user goes straight to the app. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() ? inject(Router).createUrlTree(['/']) : true;

/**
 * Route needs at least one of the listed permissions: `data: { permissions: [Permission.ReportView] }`.
 * This only hides screens; the API still checks every request.
 */
export const permissionGuard: CanMatchFn = (route) => {
  const required = (route.data?.['permissions'] as string[] | undefined) ?? [];
  return inject(AuthService).hasAnyPermission(required) ? true : inject(Router).createUrlTree(['/forbidden']);
};

/** Like permissionGuard, but a user without the permissions falls through to the next route with the same path. */
export const permissionMatch: CanMatchFn = (route) =>
  inject(AuthService).hasAnyPermission((route.data?.['permissions'] as string[] | undefined) ?? []);
