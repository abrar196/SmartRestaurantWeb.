# 00: Overview: stack, structure, and the big picture

## 1. Tech stack (from `package.json`)

| Library | What it does | Why it's used |
|---|---|---|
| **Angular 22** (standalone components) | The framework | A large business app with many screens. Angular has routing, forms, HTTP and dependency injection built in, so no extra libraries need to be put together. Standalone components mean no `NgModule` files to maintain. |
| **Angular Material + CDK** | Ready-made UI parts (dialogs, menus, tooltips, badges) | Accessible and tested. Wrapped once in `shared/ui` so every page looks the same. |
| **RxJS** | Streams for async work | `HttpClient` returns Observables. Helpers like `forkJoin`, `switchMap` and `shareReplay` handle "several calls at once" and "retry after a token refresh". |
| **Signals** (`signal`, `computed`, `effect`) | Holds state | Simpler than RxJS for screen state. `computed` updates itself (for example `cartTotal`), and Angular only redraws what changed. |
| **date-fns / date-fns-tz** | Date handling | The business runs on **Dhaka time**, whatever time zone the browser is in. The plain JS `Date` can't do that reliably. |
| **@angular/service-worker** | Makes it an installable app (PWA) | Caches the app files so the POS loads fast and still opens without internet. |
| **angularx-qrcode** | Draws QR codes | QR codes for tables, so guests can order from their phones. |
| **Noto Sans Bengali / Inter / Playfair fonts** | Fonts | Bengali menu names need a Bengali font. The other two are the brand fonts. Bundling them means no dependency on Google Fonts at runtime. |
| **Vitest + jsdom** | Unit tests | Faster than Karma/Jasmine. |

## 2. Folder structure

```
src/app/
  core/       → app-wide services that exist once (auth, http, api, offline, time, live)
  features/   → one folder per business area (orders, billing, kitchen, inventory…)
  shared/     → reusable UI parts, pipes, charts
  layout/     → the shell (sidebar + top bar) around signed-in pages
```

**Why:** `core` holds the plumbing, `features` holds the screens, and `shared` holds building blocks. A feature can use `core` and `shared`, but features don't import from each other. That keeps each business area independent, so a change in Billing can't break the Kitchen screen.

## 3. Startup: `main.ts` → `app.config.ts`

- **`provideRouter(... withComponentInputBinding(), withViewTransitions())`**: route parameters (like `:token`) arrive directly as component inputs, and page changes animate smoothly.
- **`provideHttpClient(withInterceptors([connectivityInterceptor, authInterceptor]))`**: the order matters. The connectivity interceptor is first, so it sees the **final** result of each call, after any token refresh.
- **`provideAppInitializer(() => AuthService.restoreSession())`**: runs **before** the first route. If a refresh token is saved, it gets a new access token, so reloading the page doesn't sign the user out.
- **`provideAppInitializer(() => OfflineService.start())`**: starts the offline billing engine right away.
- **`provideServiceWorker(... enabled: !isDevMode(), 'registerWhenStable:30000')`**: off during development (otherwise caching gets in the way while you code). In production it registers only after the app has settled, so the first load isn't slowed down. API data is **never** cached, only the app files (see `ngsw-config.json`).

## 4. Routing (`app.routes.ts`)

- **`loadComponent: () => import(...)`** on every route: **lazy loading**. A cashier doesn't need the code for Reports or Purchasing. Each page downloads only when it's opened, so the first load stays small.
- **`guestGuard`** on `/login` and `/mfa-setup`: a user who is already signed in is sent straight into the app.
- **`authGuard`** on the shell: users who aren't signed in go to `/login?returnUrl=...`.
- **`permissionGuard`** with `canMatch` plus `data: { permissions: [...] }`. If the check fails, the route doesn't match at all, so its code is never even downloaded.
- **`t/:token`**: the public guest QR menu, outside the shell, with no login.
- **`placeholderRoutes`**: menu items that haven't been built yet get a protected "coming soon" page, so the sidebar never leads to a broken link.

> **Guards only hide screens. The API checks every permission again.** Frontend permission checks are for user experience, not security.

## 5. Dev proxy and environments

- `environment.apiBaseUrl = '/api'` + `proxy.conf.json`: in development `ng serve` forwards `/api` to `http://localhost:5078`. The browser sees the same origin, so there are **no CORS problems**. In production a reverse proxy does the same job.

## 6. Components and templates (general style)

- **Inline `template:` and `styles:`** in most pages: everything for a screen is in one file.
- **New control flow (`@if`, `@for`)** instead of `*ngIf` / `*ngFor`. Reads better, runs faster, needs no imports.
- **`inject()`** instead of constructor parameters. Shorter, and it works in field initializers (that's why `createPoller(...)` can be a class field).
- **`shared/ui`** (`AppButton`, `AppDialog`, `AppSelect`, `ToastService`…) wraps Material. One consistent look; if the UI library changes again, only these wrappers need rewriting.
- **The Shell** (`layout/shell`): sidebar built from `nav-items.ts` (filtered by permission), outlet switcher, clock, alerts poller and offline indicator, all around `<router-outlet>`.

## 7. Time and money helpers (short)

- **`parseUtc()`**: the API sends UTC times without a "Z"; this adds it so the time is correct.
- **`dhakaBusinessDate()`**: the business day starts at **04:00**.
- **`TakaPipe`**: `৳1,25,000.00` (lakh/crore grouping with `en-IN`).
- **`DhakaPipe`**: shows any timestamp in Dhaka time.

Details for each of these are in files 01–03.
