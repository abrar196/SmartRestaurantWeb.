import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltipDefaultOptions } from '@angular/material/tooltip';
import { provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { authInterceptor } from './core/http/auth.interceptor';
import { connectivityInterceptor } from './core/offline/connectivity';
import { OfflineService } from './core/offline/offline.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withViewTransitions()),
    // connectivity first: it sees the final outcome of each API call (after any token refresh) to tell when the server is unreachable.
    provideHttpClient(withInterceptors([connectivityInterceptor, authInterceptor])),
    // Tooltips: short delay, like the previous library.
    {
      provide: MAT_TOOLTIP_DEFAULT_OPTIONS,
      useValue: { showDelay: 300, hideDelay: 0, touchendHideDelay: 1000 } satisfies MatTooltipDefaultOptions,
    },
    // Before the first route runs, turn a stored refresh token into an access token so a reload stays signed in.
    provideAppInitializer(() => inject(AuthService).restoreSession()),
    // Offline billing: keeps the menu pack fresh and sends sales made while the server was unreachable.
    provideAppInitializer(() => inject(OfflineService).start()),
    // Installable app (PWA): caches the app files for fast loading. API data (orders, bills) is never cached.
    // Off on the dev server; registered once the app is stable so it never slows the first load.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
