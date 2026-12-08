# 01: Startup, routes and sign-in

## `app.config.ts`

`appConfig` is the list of global services passed to `bootstrapApplication`. It replaces the old `AppModule`.

```ts
provideBrowserGlobalErrorListeners(),
```
Sends uncaught window errors and unhandled promise rejections to Angular's `ErrorHandler`. Otherwise they only reach the console.

```ts
provideRouter(routes, withComponentInputBinding(), withViewTransitions()),
```
- `withComponentInputBinding()` lets route params, query params and `data` flow into a component's `input()` signals. `t/:token` arrives as an input named `token`. **Why:** no need to inject `ActivatedRoute` and subscribe by hand.
- `withViewTransitions()` animates page changes with the browser View Transitions API. Browsers without support just navigate normally.

```ts
provideHttpClient(withInterceptors([connectivityInterceptor, authInterceptor])),
```
- **Order matters.** The first interceptor wraps the others, so it is the last to see the response.
- `connectivityInterceptor` therefore sees the final result *after* `authInterceptor` has done any refresh-and-retry.
- **Why:** a 401 that was silently fixed by a refresh must not be mistaken for a server problem.

```ts
{ provide: MAT_TOOLTIP_DEFAULT_OPTIONS, useValue: {...} satisfies MatTooltipDefaultOptions }
```
Global tooltip delays. `satisfies` type-checks the object against the interface without widening its type.

```ts
provideAppInitializer(() => inject(AuthService).restoreSession()),
provideAppInitializer(() => inject(OfflineService).start()),
```
- Run before the first route renders. Angular waits for any returned Promise.
- `restoreSession` turns the stored refresh token into a fresh in-memory access token, so a reload keeps the user signed in. Without it, the first API call after a reload would get a 401.
- `OfflineService.start` starts the menu-pack refresh and offline-sale sync.
- **Note:** both initializers run at the same time, so `start()` may send requests before the token is restored. That's safe only because `refresh()` is shared (see below).
- **Note:** `restoreSession` has no timeout. If the network hangs, startup could stall.

```ts
provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' })
```
PWA service worker. Off in dev (caching would confuse live-reload). Registers when the app is stable, or after 30 s at the latest.

---

## `app.routes.ts`

### Placeholder generation
```ts
const BUILT = ['/dashboard', '/orders', ...];
const placeholderRoutes = NAV_GROUPS.flatMap(g => g.items)
  .filter(i => !BUILT.includes(i.route))
  .map(i => ({ path: i.route.slice(1), canMatch: [permissionGuard],
               data: { permissions: i.permissions, title: i.label },
               loadComponent: () => import('./features/placeholder/placeholder')... }));
```
- Takes every sidebar item, drops those with a real page, and makes a "coming soon" route for the rest, with the same permissions as the menu item.
- **Why:** a menu link never leads to a 404.
- **Weakness:** `BUILT` is a hand-maintained copy of the route list. If they drift apart you get duplicate paths or a menu item with no page.

### Top-level routes
- `login` and `mfa-setup` use `canActivate: [guestGuard]`. `mfa-setup` is a guest route because enrolment happens before full sign-in (credentials are held in `pendingMfaEnrollment`).
- `t/:token`: public guest QR menu. No guard, outside the staff shell. The token is the table's secret.
- Shell route: `path: ''`, `canActivate: [authGuard]`, `children: [...]`. One `authGuard` check covers every staff page, and the sidebar is drawn once.
- `{ path: '', pathMatch: 'full', redirectTo: 'dashboard' }`: `/` lands on the dashboard.
- `{ path: '**', redirectTo: '' }`: unknown URLs go to `/`; if not signed in, `authGuard` then sends them to login.

### The repeated pattern (about 20 child routes)
```ts
{
  path: 'reports',
  canMatch: [permissionGuard],
  data: { permissions: [Permission.ReportView] },
  loadComponent: () => import('./features/reports/reports-page').then(m => m.ReportsPage),
}
```
- `loadComponent` + dynamic `import()` = **lazy loading**: a separate bundle, downloaded on first visit.
- `data.permissions`: the user needs **any one** of them.
- `canMatch` runs *before* the code is downloaded, so a user without permission never fetches the page.
- `dashboard` and `account` have no permission guard: every signed-in user can open them.
- `forbidden` reuses the Placeholder component with `data.title` / `data.message`.
- **Gotcha:** a route that forgets `data.permissions` opens for everyone in the UI (`hasAnyPermission([])` is true). The API still protects the data.

---

## `core/auth/auth.service.ts`

### Constants
```ts
const REFRESH_KEY = 'srm.refreshToken'; const USER_KEY = 'srm.user'; const LAST_OUTLET_KEY = 'srm.lastOutlet';
```
- Access token (15 min) lives **in memory only**. Refresh token (30 days) is in **localStorage**, because the API takes it in the request body.
- **Why:** a short-lived token in memory can't be stolen by reading storage. The refresh token has to survive a reload.
- **Weakness:** XSS could read the refresh token. The code's own comment says an HttpOnly cookie would be safer but needs an API change.

### Fields
```ts
private accessToken: string | null = null;
private refreshInFlight$: Observable<string> | null = null;
private readonly _user = signal<CurrentUser | null>(readUser());
readonly user = this._user.asReadonly();
readonly isLoggedIn = computed(() => this._user() !== null);
pendingMfaEnrollment: MfaCredentialsRequest | null = null;
```
| Line | What | Why |
|---|---|---|
| `accessToken` (plain field) | Kept in memory only | Nothing on screen needs to react to it; not exposed as a signal |
| `_user = signal(readUser())` | Filled from localStorage straight away | After a reload the UI knows who you are at once, even offline. `readUser()` tolerates corrupt JSON. |
| `user = asReadonly()` | Read-only view | Only the service can change the user |
| `isLoggedIn = computed(...)` | Based on the **stored user, not on having a token** | On purpose: offline billing has to stay "signed in" with no token |
| `pendingMfaEnrollment` | Credentials kept in memory between login and MFA setup | Never stored; cleared after a successful login |

**Gotcha:** the stored user (including `permissions`) can be edited in localStorage. Harmless because the API re-checks every call; it only affects what the UI shows.

### Permission helpers
```ts
hasPermission(code) { return this._user()?.permissions.includes(code) ?? false; }
hasAnyPermission(codes) { return codes.length === 0 || codes.some(c => this.hasPermission(c)); }
```
They read the `_user` signal, so any `computed`/`effect` that calls them re-runs when the user changes. Empty list = "no requirement" = true.

### `login`
```ts
const outletId = request.outletId ?? (Number(localStorage.getItem(LAST_OUTLET_KEY)) || null);
```
Multi-outlet: if no outlet was picked, send the last outlet used on this device. `Number(null)` is 0, and `0 || null` turns that into `null` = "let the server choose".

### `switchOutlet`, `reloadOutlets`, `outlets`
- `switchOutlet` posts `{ outletId, refreshToken }`. The server rotates the refresh token and returns a token for the new outlet. **The caller must reload the app** so no old-outlet data stays on screen (a manual contract, not enforced).
- `throwError(() => new Error(...))`: the factory form is the correct RxJS 7+ style.
- `reloadOutlets` refreshes the list after an outlet is opened, closed or renamed. `tap` = side effect that doesn't change the value.

### `applySession` / `saveUser`
The only places that write the session. Access token → memory, refresh token → localStorage, user → localStorage + signal. localStorage and the signal never get out of step.

### `refresh()`: the key method
```ts
if (this.refreshInFlight$) return this.refreshInFlight$;
const refreshToken = localStorage.getItem(REFRESH_KEY);
if (!refreshToken) return throwError(() => new Error('No refresh token'));
this.refreshInFlight$ = this.http.post<RefreshResponse>(`${this.api}/refresh`, { refreshToken }).pipe(
  tap(r => { ...store tokens; handle outlet fallback... }),
  map(r => r.token),
  finalize(() => (this.refreshInFlight$ = null)),
  shareReplay({ bufferSize: 1, refCount: false }),
);
```
- **Problem:** a dashboard fires 5 requests, the token has expired, all 5 get 401. The API **rotates** refresh tokens (each works once). 5 refreshes would mean 4 fail and the user is signed out.
- **Solution:** store the observable in `refreshInFlight$`; every concurrent caller gets that same one.
- `shareReplay({bufferSize:1, refCount:false})`: one real HTTP call, result shared with every subscriber (even late ones). `refCount:false`: if one caller cancels, the refresh still runs for the others.
- `finalize` runs on complete, error or unsubscribe. Placed **before** `shareReplay`, so it runs once and clears the cache; the next expiry starts a fresh refresh instead of replaying an old token.
- The `tap` also handles "outlet access taken away": if the server moved the session to the home outlet, the user object is updated.
- **Gotchas:**
  - After that fallback nothing reloads the app; old-outlet data may stay on screen.
  - Two **browser tabs** each have their own shared refresh, but they read the same localStorage token and can race; the loser gets signed out.

### `restoreSession`
```ts
if (!localStorage.getItem(REFRESH_KEY) || !this._user()) { this.clearLocal(); return; }
try { await firstValueFrom(this.refresh()); }
catch (err) { if (!isNetworkFailure(err)) this.clearLocal(); }
```
- Token or user missing → wipe both, so there's never a half-signed-in state.
- `firstValueFrom` turns the Observable into the Promise an app initializer needs.
- Server unreachable → stay signed in (offline billing). Only a real rejection signs out.

### `logout`, `sessionExpired`, `clearLocal`
- `logout` asks the server to revoke the token, but `catchError(() => of(undefined))` means the user is always signed out locally.
- **Gotcha:** with no access token (e.g. after an offline restore) the server call is skipped, so the refresh token is not revoked server-side.
- `sessionExpired` (called by the interceptor) → `/login?expired=1`.
- `clearLocal` removes tokens and user but **keeps `LAST_OUTLET_KEY`**, so the next login defaults to the same outlet.

---

## `core/http/auth.interceptor.ts`

An **`HttpInterceptorFn`** is a function `(req, next) => Observable` that sits between `HttpClient` and the network for every call.

```ts
const ANONYMOUS = ['/auth/login', '/auth/refresh', '/auth/mfa/setup', '/auth/mfa/enable', '/guest/'];
const isApi = url => url.startsWith(environment.apiBaseUrl);
const isAnonymous = url => ANONYMOUS.some(p => url.includes(p));
```
- Non-API URLs never get the token (can't leak to other sites).
- Anonymous endpoints are skipped:
  - `/auth/refresh` must not trigger itself on a 401 (infinite loop).
  - Login and MFA setup happen before there is a token.
  - `/guest/` must never send a staff token from a guest's phone.

```ts
const withToken = (req, token) => token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
```
Requests are immutable, so `clone` makes a copy with the header. No token → request goes out unchanged (offline case).

```ts
return next(withToken(req, auth.getAccessToken())).pipe(catchError(err => {
  if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);
  return auth.refresh().pipe(
    catchError(refreshErr => {
      if (!isNetworkFailure(refreshErr)) auth.sessionExpired();
      return throwError(() => refreshErr);
    }),
    switchMap(token => next(withToken(req, token))),
  );
}));
```
1. Send with the current token.
2. Any error other than 401 → re-thrown untouched.
3. 401 → shared `refresh()`.
4. Refresh rejected → sign out. Refresh couldn't reach the server → stay signed in.
5. Refresh OK → `switchMap` resends the original request with the new token.
- **Retries only once:** the retry goes out after this `catchError`, so a second 401 goes back to the caller and can't loop.
- **Why retrying a POST is safe:** a 401 means the server rejected the request before processing it.

---

## `core/http/network.ts`

```ts
export function isNetworkFailure(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504);
}
```
- Status 0 = no connection / DNS / CORS / aborted. 502–504 = the proxy says the API is down.
- **Why:** a server that can't be reached hasn't said "no", so it must never sign anyone out. Signing out a cashier mid-shift because Wi-Fi dropped would be a serious failure.
- 500 is left out on purpose: it is a real answer from the server.
- **Gotcha:** a CORS misconfiguration also gives status 0, so a broken deployment looks like "offline".

---

## `core/auth/auth.guards.ts`

Guards return `true`, `false` or a **`UrlTree`** (a redirect target). A `UrlTree` is preferred over calling `navigate()` inside a guard because the router can cancel the current navigation cleanly.

```ts
export const authGuard: CanActivateFn = (_route, state) =>
  auth.isLoggedIn() ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
```
Signed-in users only; `returnUrl` brings them back to the same page after sign-in. Checks the user signal, not the token (consistent with offline design).

```ts
export const guestGuard: CanActivateFn = () => isLoggedIn() ? createUrlTree(['/']) : true;
```
The reverse: signed-in users don't see login / MFA setup.

```ts
export const permissionGuard: CanMatchFn = (route) => {
  const required = (route.data?.['permissions'] as string[] | undefined) ?? [];
  return hasAnyPermission(required) ? true : createUrlTree(['/forbidden']);
};
```
**`canMatch` vs `canActivate`:**
- `canActivate` runs *after* the route is matched (the lazy bundle may already be loading).
- `canMatch` runs *during* matching. If it fails, the route counts as not matching and its code is never downloaded.
- The shell uses `canActivate`, which is enough for a simple "are you signed in?" check.

**Gotchas:** a typo like `permission:` silently gives an empty list → page opens for everyone (UI only). Guards run only at navigation; if permissions change mid-session the open page stays until the next navigation.

---

## `core/auth/has-permission.directive.ts`

```html
<button *appHasPermission="'bill.discount'">Discount</button>
```
A **structural directive** (used with `*`) gets:
- **`TemplateRef`**: the wrapped HTML, not drawn yet.
- **`ViewContainerRef`**: the spot in the page where it can be added or removed.
This is how `@if` works inside.

```ts
constructor() {
  effect(() => {
    const value = this.appHasPermission();
    this.auth.user(); // re-run when the user changes
    const allowed = this.auth.hasAnyPermission(typeof value === 'string' ? [value] : value);
    if (allowed && !this.shown) { this.container.createEmbeddedView(this.template); this.shown = true; }
    else if (!allowed && this.shown) { this.container.clear(); this.shown = false; }
  });
}
```
- `input.required`: a missing value is a compile error.
- **Why `effect()` instead of `ngOnInit`:** permissions can change at runtime (outlet switch, refresh). The effect re-runs on its own.
- The `shown` flag stops it re-creating an element that is already there (which would reset that element's state).
- The `this.auth.user()` line makes the dependency obvious (technically `hasPermission` already reads it).
- Hiding is not security: the API checks every permission again.

---

## Cross-file flow summary

1. **Startup:** `restoreSession` turns the refresh token into an access token. The user signal was already filled from localStorage.
2. **Navigation:** `authGuard` checks the user, then `permissionGuard` (`canMatch`) checks permissions before the lazy page loads.
3. **API calls:** `authInterceptor` adds the token. On a 401 it makes one shared `refresh()` and retries once. It signs out only if the refresh was truly rejected; `isNetworkFailure` keeps offline billing working.
4. **Templates:** `*appHasPermission` hides individual buttons and sections.
5. **Real enforcement:** always the API.
