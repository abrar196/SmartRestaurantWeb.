# 04: Weak points and gotchas (worth knowing, not urgent)

Found while reading the code. None of these were fixed; they are notes for later.

## Auth and routing

| # | Where | Issue |
|---|---|---|
| 1 | `core/auth/auth.service.ts` | The 30-day refresh token is in localStorage, so an XSS attack could steal it. The code's own comment says an HttpOnly cookie would be safer (needs an API change). |
| 2 | Multiple browser tabs | Each tab shares its own refreshes, but two tabs can race on the same rotating refresh token; the loser gets signed out. |
| 3 | `auth.service.ts` `refresh()` outlet fallback | When the server moves the user back to the home outlet, the app doesn't reload, so the old outlet's data may stay on screen. `outletName` may become `undefined`. |
| 4 | `auth.service.ts` `logout()` | With no access token (e.g. after an offline restore) the server revoke call is skipped; the refresh token is not revoked server-side. |
| 5 | `permissionGuard`, `*appHasPermission` | A forgotten or misspelled permission list (empty list) means the page/button shows for everyone in the UI. The API still protects the data. |
| 6 | `app.routes.ts` | The `BUILT` list duplicates the route list by hand; the two can drift apart. |
| 7 | `app.config.ts` | `restoreSession` has no timeout; a hanging network could stall startup. |
| 8 | `network.ts` | A CORS misconfiguration also gives status 0, so a broken deployment looks like "offline". |

## API and POS

| # | Where | Issue |
|---|---|---|
| 9 | `features/orders/pos/pos.store.ts:128` | Only the first 100 active sessions are loaded (`sessions.items` of page 1). `fetchAllPages` exists for this. |
| 10 | `pos.store.ts:210, 222, 233` | The browser's `confirm()` is repeated 3 times; it blocks the page and doesn't match the app's dialogs. |
| 11 | `pos.store.ts` `run()` | A second action while another save is running is silently ignored (no message). |
| 12 | `pos.store.ts` `appPrice`, `cartTotal` | Price formulas exist on both client and server; if they drift, the shown price won't match the billed price. |
| 13 | `pos.store.ts` `setOrders` | The "order ready" alert only fires for the selected session's orders. |
| 14 | `pos-ticket.ts` | Uses `MatCheckbox` and `MatButtonToggle` directly instead of `shared/ui` wrappers. |
| 15 | `core/api/*` | `http.get<T>` types are compile-time only; a backend DTO change breaks the frontend silently. |

## Offline billing

| # | Where | Issue |
|---|---|---|
| 16 | `core/offline/offline.service.ts:318` | The receipt counter is in localStorage, so **two tabs on the same device can print the same provisional number**. `clientSaleId` still prevents a duplicate sale. |
| 17 | `core/offline/offline-store.ts` | In private windows it silently falls back to memory; **unsynced sales are lost on reload** with no warning. |
| 18 | `offline-store.ts` | No `navigator.storage.persist()`; browser may evict data under storage pressure. `onblocked` / `onversionchange` not handled. |
| 19 | `offline-bill.ts`, `appPrice` | Bill formulas in both C# and TypeScript, with no shared test cases seen. |
| 20 | `features/orders/pos/offline-pos.ts:124` | Fixed 50 ms before printing could print a blank receipt on a slow device; `afterNextRender` is more reliable. |
| 21 | `offline.service.ts` `sync()` | If the user switches outlet while the sync loop runs, a later sale could be sent with the new outlet's token (narrow race). |
| 22 | Server side (not checked) | Unknown how the server handles a resent sale with the same `clientSaleId` but a changed `cancelled` flag. |
| 23 | `poller.ts`, `tick()` | No back-off: during a long outage each device keeps retrying at the same interval. |
| 24 | `business-time.ts` | Two time models (UTC vs Dhaka wall-clock) in one file; using the wrong helper gives a silent 6-hour error. |

## Billing, kitchen, cash close

| # | Where | Issue |
|---|---|---|
| 25 | `features/billing/billing.store.ts:217` | `refund` makes a **new idempotency key on every call**, so a retry after a timeout could refund twice (only `busy` protects a double click). |
| 26 | `billing.store.ts:71` | Today's bills fetched with `pageSize: 100` and never paged, so `todayTotal` is too low on a day with more than 100 bills. |
| 27 | `features/billing/delivery-apps-page.ts:207` | `recordPayout` has no idempotency key; preview not re-checked against the current period; zero payouts allowed. |
| 28 | `features/finance/cash-close-page.ts` | `closeDay` has no idempotency key (a retry probably gets "already closed", a safe failure). `useExpected` lets a cashier accept the expected figure without counting. |
| 29 | `features/kitchen/kitchen-display.ts` | The 6 s highlight `setTimeout` is never cleared; one global `busyId` serialises actions; a reject can be silently lost while busy. |
| 30 | `features/kitchen/stations-page.ts` | `toggleActive` has no busy guard; reorder (`move`) is several PUTs, not atomic; no version check between admins. |

## Layout and shared UI

| # | Where | Issue |
|---|---|---|
| 31 | `shared/ui/number-input.ts:169` | With no `min` set, **negative numbers are allowed**; `round()` has the float `1.005 → 1` problem. |
| 32 | `core/live/sound.service.ts` | No `AudioContext.resume()`; a kitchen tablet never clicked stays silent while the UI says "Sound on". |
| 33 | `core/offline/offline-indicator.ts:50` | Failed offline sales are hidden from the pill while another sale is syncing. |
| 34 | `layout/shell/shell.ts` | Outlet switch reloads without warning about unsaved work (e.g. POS cart). Permission flags computed once. |
| 35 | Several `shared/ui` files, charts, indicator | Hard-coded hex colours instead of `--app-*` tokens. |

## Guest, auth, admin, CRUD pages

| # | Where | Issue |
|---|---|---|
| 36 | `features/floor/table-qr-dialog.ts` | A printed QR stays valid until manually regenerated (no automatic rotation); ordering is gated only by this token + an IP rate limit. |
| 37 | `features/auth/mfa-setup/mfa-setup.ts` | `navigator.clipboard` has no try/catch; the password stays in memory if the user abandons setup. |
| 38 | `features/auth/login/login.ts` | After a session expiry the old page isn't remembered (`returnUrl` not passed), so the user lands on home. |
| 39 | `features/admin/settings-page.ts` | A scheduled money-setting change shows no "pending" marker; outlet validation has drifted from `outlets-page.ts` (no phone check). |
| 40 | `features/menu/menu-page.ts:16`, `recipes-page.ts:112` | Item state is derived from the server message string `'Not on the menu.'`; a text change on the server breaks it. |
| 41 | `features/reports/reports-page.ts:233` | Daily bill count parsed back out of a display string. |
| 42 | `admin-rules.ts` | `isSuperAdmin` / `usesTwoStep` hard-code role names. |
| 43 | Several pages | `run()` copied into each page; `error: () => {}` handlers hide failures silently (e.g. `menu-page.ts:191`, `:290`). |

## Remaining POS parts, customers, reservations

| # | Where | Issue |
|---|---|---|
| 44 | `features/orders/pos/offline-receipt.ts:22, 38`, `offline-sales-list.ts:22` | Printed times use the browser's time zone, not Dhaka. |
| 45 | `offline-sales-list.ts:43` | `offline.retry(...)` promise not handled; a `waiting` sale's stored error (e.g. 403) isn't shown. |
| 46 | `features/reservations/reservations-page.ts` | One `freeTables` signal shared by two dialogs; no client check against booking in the past; deposit has no cap. |
| 47 | `features/customers/customers-page.ts` | Edits patch local state without refetching. |

## Admin, inventory, expenses

| # | Where | Issue |
|---|---|---|
| 48 | `features/admin/employees-page.ts` | Update + set-outlets are two non-atomic calls; role guards use role name strings; failures swallowed silently. |
| 49 | `features/admin/audit-page.ts` | Day headings use calendar day, not 04:00 business day; only page 1 polled. |
| 50 | `features/inventory/units.ts:17–20` | Comment says whole numbers for count units, code allows 2 decimals. |
| 51 | `features/inventory/stock-page.ts` | No warning for a very large adjustment. |
| 52 | `features/finance/expenses-page.ts` | **No idempotency key**: a retry after a timeout can duplicate an expense and reduce expected cash twice. Backdating into a closed day allowed. |
| 53 | `waste-page.ts:153`, `expenses-page.ts:206` | `toLocaleString + ' BDT'` instead of `TakaPipe`. |

## API layer

| # | Where | Issue |
|---|---|---|
| 54 | `core/api/*` | Duplicate endpoints (`/kitchen/stations`, `/reports/sales`, `/suppliers`, `/employees`); three hand-written paging loops; four copies of the query-param helper. |
| 55 | `core/api/*` | Silent truncation: reservations 100, cash closes 100, alerts 10, stock transactions 50, offline list, delivery orders, floor employees 100. |
| 56 | `core/api/*` | Missing idempotency keys: delivery payouts, PO receiving (would add stock twice), stock adjust, waste, expenses, cash close. |
