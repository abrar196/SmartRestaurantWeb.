# 08: Guest QR page, floor, login/MFA, admin pages and the CRUD pattern

## Forms: template-driven vs reactive (which is used and why)

- **Template-driven** (`FormsModule` + `[(ngModel)]`): form data is a plain object (`form = {name:'', ...}`); validation is a hand-written method like `formError()` returning a message or `null`.
  Used by floor, outlets, settings, menu, ingredients, purchasing, recipes, reports. **Why:** many small dialogs with business rules that don't fit `Validators` ("code already used", "end after start", "payment exceeds due").
- **Reactive** (`ReactiveFormsModule` + `FormBuilder`): a `FormGroup` built in TypeScript with `Validators`.
  Used only by `login.ts` and `mfa-setup.ts`. **Why:** short fixed forms where `invalid`, `markAllAsTouched()` and `reset()` come for free.
- Common idiom: `[disabled]="formError() !== null"` on Save, and the same check repeated inside `save()` as a guard.
- **Gotcha:** plain form objects aren't signals, so validation can't be a `computed`; it's a method called on every change detection (cheap here).

---

## `features/guest/guest-page.ts`: public QR ordering

### Why there is no login, and what the token is
- Route `t/:token` has no guard and sits outside the staff shell.
- The QR on the table encodes `https://<site>/t/<token>`. The token is a **secret per table**, the only thing the guest sends.
- Server (`GuestController.cs`): `[AllowAnonymous]`, rate-limited per IP; "the secret table token decides the outlet and table; nothing else from the request is trusted."
- **Why no login:** a guest won't create an account; having the physical QR means they're at the table; the unguessable token is the "authentication".
- **Rejected:** SMS OTP (cost, friction); a plain table number in the URL (anyone could order for any table).
- The interceptor never sends a staff token to `/guest/` (a staff member scanning on their own phone stays anonymous).

### Block by block
- **Token:** `inject(ActivatedRoute).snapshot.paramMap.get('token')`. A snapshot is enough: a new QR means a new navigation.
- **Language:** `lang` signal from localStorage (`'bn'` or `'en'`); survives reloads on the guest's phone.
- **State:** `menu`, `orders`, `cart`, `badLink` (404 = QR regenerated or table deleted), `sending`. Template order: badLink → loadError → spinner → menu.
- **Idempotency key:** UUID created at first send and reused on retry (`??=`); any cart edit resets it. **Why:** on flaky 4G a timed-out POST may have succeeded; resending with the same key returns the same order instead of a duplicate.
- **Prices:** `cartTotal` uses `item.price` for **display only**. The request has only `menuItemId`, `quantity`, `note`; **the API decides prices** and whether ordering is open (`canOrder`).
- **Search:** English matched case-insensitively; Bangla with plain `includes` (Bengali has no case).
- **Pollers:** menu every 60 s (availability/stock); orders every 15 s, only when `menu().isSeated` (staff opened a session). **Why 15 s:** public endpoint, rate-limited per IP. Order-poll errors are silent.
- **`loadMenu$`:** 404 → `badLink`; other errors shown only if there's no menu yet, otherwise the old menu stays (graceful degradation).
- **Text helpers:** `t(key)`, `name(x)` (Bangla name when `bn`), `taka()` / `num()` with `Intl.NumberFormat('en-IN')` + Bengali digits. Doesn't use `TakaPipe` because it needs Bengali numerals.
- **Cart:** refuses unavailable items; quantity capped at 20; cart lives in memory only.
- **`send()`, how a phone order reaches the waiter:** POST `{idempotencyKey, note, lines}` to `/api/guest/{token}/orders` → the server creates an order on the table's session in stage `WaitingForWaiter` → the POS shows it as a guest order (`guestPending`, phone badge on the table; see `pos.store.ts`) → the waiter checks it and sends it to the kitchen. On success: show "My orders" + toast. On error: toast + refresh the menu (an item may have run out).
- **`ask()`:** "Call waiter" / "Ask for the bill" → POST `{type}` to `/requests` (creates a staff alert).
- **`flash()`:** toast on a timer (errors 7 s, success 4 s); clears the previous timer so toasts don't stack.

### `guest-i18n.ts`
- **Why a custom dictionary, not `@angular/localize`:** only the guest page is bilingual, and Angular's built-in i18n makes one build per language; it can't switch live. The guest must flip the language instantly.
- `TEXT` is an `as const` object `{en, bn}` per key; `TextKey = keyof typeof TEXT` makes a missing/misspelled key a **compile error**.
- `STAGE` is a `Record<GuestStage, ...>`: a new backend stage without a translation fails to compile. `step` drives the progress bar.
- `digits()` replaces 0–9 with Bengali numerals when `bn` (`৳১২০`).
- Menu names come from the API (`name` / `nameBn`), not this file.

---

## `features/floor/floor-page.ts`: live table map

- **`can`** = `{ layout, status, sessions, staff, pos, listSessions }` from permissions; hides buttons (API enforces). Computed once.
- **`manualStatuses`** = only `Available`, `Cleaning`, `OutOfService`. `Occupied` / `Reserved` come from sessions and reservations, never by hand. **Why:** a table can't show "Occupied" with no session.
- **`poller` every 10 s** so every waiter's screen stays in step.
- **`load()`:** `forkJoin({floor, sessions})` so map and sessions never disagree in one render (sessions only with permission, else `of([])`). If either fails, neither is applied.
- **Derived:** `sections` (hide inactive unless editing), `counts`, `seats` (out-of-service excluded), `sessionById` Map, `freeTables`.
- **`selected`** is computed from `selectedId`: store only the id, compute the object, so the drawer shows fresh data after each poll.
- **One `dialog` signal** (`'section'|'table'|'seat'|'move'|'join'|'waiter'|null`) instead of six booleans: only one dialog can be open.
- **Actions:** `setStatus`, `seat` (open a session), `confirmMove` (move to a free table, or **join** tables for a big party), assign waiter (waiter list loaded lazily only when the picker opens), `cancelSession` (native `confirm()`), section/table create/update from one form (`f.id` 0 = create).
- **`run()` helper:** busy guard → subscribe → toast → `finalize` clears busy + `poller.refresh()`. **"Server is the source of truth"**: no optimistic updates, which could show wrong state when two waiters act at once. (Copied into several pages, not shared.)

## `features/floor/table-qr-dialog.ts`: printable QR card

- `input()` / `output()`; `tableId() !== null` = visible; emits `closed`.
- An **`effect`** watches `tableId`: resets and fetches `getTableQr(id)`.
- `link(q)` = `${location.origin}/t/${q.token}`. **`onLocalhost` warning:** a QR made on `localhost` won't work on a phone, so staff are told to open the app via the network address first.
- `angularx-qrcode`, error correction `M`, 220px; card with logo, table number, bilingual hint.
- **`regenerate()`:** confirm ("printed cards stop working") → new token on the server. This is how a leaked QR is **revoked**.
- `print()` → `window.print()`.
- **Note:** a printed QR stays valid until regenerated (no automatic rotation).

---

## `features/auth/login/login.ts`

- Reactive form `fb.nonNullable.group({userName, password, mfaCode})`. `nonNullable` makes `reset()` give `''` instead of `null`.
- **`sessionExpired`** = `queryParamMap.has('expired')`, set by `auth.sessionExpired()` → shows "your session expired".
- **`returnUrl`:** `authGuard` adds it; after login `navigateByUrl(returnUrl || '/')` brings the user back to the page they wanted (bookmarks and deep links work). `navigateByUrl` only resolves in-app routes.
- **`submit()`:** guards `invalid || loading`, trims user name, sends `mfaCode` only when `needCode()`.
- **MFA state machine** driven by the API error `code` (keeps the API stateless: each attempt resends username + password + optional code):

| Error code | Meaning | UI |
|---|---|---|
| `mfa_required` | Password OK, code needed | Show the code field |
| `mfa_invalid` | Wrong code | Clear code, show message |
| `mfa_enrollment_required` | Role must use MFA but hasn't set it up | Keep credentials in `auth.pendingMfaEnrollment`, go to `/mfa-setup` |
| other | Bad password, lockout… | Show message |

- `toggleRecovery()` switches between 6-digit code and a recovery code (same control).
- The password is kept only in memory for the second attempt.

## `features/auth/mfa-setup/mfa-setup.ts`

Flow: `POST mfa/setup` (secret + otpauth URI) → scan QR → `POST mfa/enable` with the first code → show recovery codes → sign in.
- `ngOnInit`: reads `auth.pendingMfaEnrollment`; if missing (e.g. after reload) → back to `/login`. **On purpose:** the password is never stored in localStorage.
- **Why resend the password instead of a token:** the user has no session yet. That's why `/auth/mfa/setup` and `/enable` are in the interceptor's anonymous list.
- `enable()`: 6-digit code; success shows **single-use recovery codes** (doesn't log in).
- `copyCodes()`: `navigator.clipboard` (no try/catch; fails on non-HTTPS).
- `finish()`: clears pending credentials → `/login`, where the user now gets `mfa_required`.
- Both pages use `guestGuard`.

---

## `features/admin/admin-rules.ts` (pure functions)

- **Permission grouping:** `AREA` maps a code prefix (`order.`, `bill.`…) to a section; unknown prefixes go to "Other", so a new backend permission always appears. `permissionLabel('bill.discount_any')` → "Discount any".
- `RESERVED_PERMISSIONS = ['role.manage']` (never grantable from the UI; API refuses too). `SENSITIVE_PERMISSIONS` flagged in the UI.
- `isSuperAdmin`, `usesTwoStep`: hard-code role names (renaming a role would break them).
- **`SETTINGS` metadata table** `{key, label, hint, kind, group, money?}`: one generic UI renders every setting. `money: true` = changes bill amounts (VAT, service charge, rounding…).
- **`validateSetting(kind, raw)`:** percent 0–100, bool, minutes, taka ≥ 0, days list, text 1–500. Adds checks the API skips (the API silently falls back to a default).
- **`businessDayStartUtc(date)`** = `${previousDay}T22:00:00Z` (line 138): 04:00 Dhaka = 22:00 UTC the day before. Used to schedule money-setting changes from the start of a business day.
- Time helpers: `toTimeInput` / `fromTimeInput` (`HH:mm` ↔ `HH:mm:00`), `timeLabel`, `openHours` (closing after midnight; equal open/close = 24 h).
- Audit helpers: `auditChanges` (field-by-field diff), `actionTone` (regex: danger / money / security).

## `features/admin/outlets-page.ts`

- Lists every outlet side by side with sales; `outlet.admin` can create, edit, close, re-open. Daily work still happens one outlet at a time via the switcher.
- `loadSales()`: today / 7d / 30d in Dhaka business dates; a sales failure → toast + `of(null)` (doesn't block the outlet list).
- `topSales = Math.max(1, ...)` (avoids divide by zero); `share()` is relative to the best outlet.
- `error()`: unique name (case-insensitive, convenience only), open ≠ close, dining time 15–480, phone matches `BD_MOBILE`.
- `save()`: one form for create/update; create can **copy settings from the current outlet**. After saving: reload + **`auth.reloadOutlets()`** so the new outlet appears in the top-bar switcher without re-login.
- `setActive`: close/re-open with confirmation.

## `features/admin/roles-page.ts`

- **Draft vs original (dirty tracking):** `draft` is a `Set<number>` working copy; `original` computed from the role; `changes` = added/removed; `dirty` enables Save/Discard and "Discard unsaved changes?".
- **`toggle` creates `new Set(s)`** every time: mutating the existing Set wouldn't notify the signal.
- `load()`: `forkJoin` roles + permissions; SuperAdmin first; keeps the current selection.
- Guards: SuperAdmin is read-only; `role.manage` can't be granted.
- Group tri-state (all / some / none) over editable items; `toggleGroup`.
- `save()`: sends the **full list** of ids (replace, not diff). Toast: "The API applies it on everyone's next request. Their menus update after they sign in again." Server enforces live; each user's menu comes from permissions captured at login.

## `features/admin/settings-page.ts` (4 tabs)

- Initial tab by permission: `outlet` → `rules` → `features`.
- **Features tab:** toggles with a per-key busy lock; on error `features.update(list => [...list])` snaps the toggle back.
- **Outlet tab:** `outletDirty()` compares form vs loaded outlet; `todayHours` accounts for holidays. (Validation drifted from `outlets-page.ts`: no phone check here.)
- **Holidays:** per year; closed or special hours; dates handled with `T00:00:00Z` (UTC) so the local timezone can't shift them.
- **Rules (the interesting part):**
  - `rows` merges `SETTINGS` metadata with API values; unknown settings shown as text.
  - **Money settings don't save directly.** A dialog asks "apply now" or "from a chosen date"; the date becomes `businessDayStartUtc(date)` → `effectiveFrom`.
  - **Why:** changing VAT mid-service must not silently change open bills. "Bills already created keep their old amounts."
  - **Gotcha:** for a scheduled change the screen still shows the old value with no "pending" marker.

---

## The common CRUD page pattern (reference: `menu-page.ts`)

1. **Setup:** `inject()` API, `AuthService`, `ToastService`. `canEdit = hasPermission(MenuManage)` hides Add/Edit. Data signals (`categories`, `items`, `stations`, `loaded`, `busy`) + filter signals (`categoryId`, `search`, `stateFilter`).
2. **Polling load:** `createPoller(() => this.load(), 60_000)`; `load()` = `forkJoin` + `tap` sets signals. Optional calls (stations) have `catchError(() => of([]))`. `loaded` distinguishes "not loaded yet" from "empty".
3. **Derived view data:** `visibleItems` computed chains filters + sort (search also matches item code and Bangla name). `counts`, `perCategory` for badges.
4. **Item state from API text:** `HIDDEN_REASON = 'Not on the menu.'` (line 16); a reason containing "stock" = out of stock. **Gotcha:** tied to server message strings (also in `recipes-page.ts:112`); an explicit status enum would be safer.
5. **Editor dialog with a plain form object:** `itemOpen` signal + `itemForm` object (`ngModel`); `emptyItem()` defaults; `editItem(i)` copies; `itemValid()` validation; `saveItem()` trims, empty → `null`, create or update by `f.id`. `itemCode` only on create (immutable); dialog stays open after create so schedules can be added.
6. **`run()` helper:** busy → subscribe → toast → `finalize` clears busy + `poller.refresh()`. One extra GET per save, but always correct.
7. **Sub-resources** (schedules, categories) repeat the same recipe.

Why no store class here: the conventions use page stores (`PosStore`) when several child components share state; CRUD pages have none, so state in the component is simpler.

### What is special in each other page

| Page | Special |
|---|---|
| `inventory/ingredients-page.ts` | Same shape. Suppliers loaded lazily once. Editing code/unit/cost sends only changed fields. **Unit locked once in use.** Material chips + autocomplete for allergens/categories. `costChanged()` warns it affects recipe costing. |
| `purchasing/purchasing-page.ts` + `purchasing-rules.ts` | Workflow Draft → Ordered → Part received → Received / Cancelled. Loads "last 90 days" + "all unpaid" merged in a Map, so old unpaid orders still show. Rules: unit-conversion families (same as the API's `UnitConverter`), TrxID-required pay methods, `lineTotal`, `receivedPercent`, `paymentDueDate` (receive date + credit days, Dhaka). **Payments use an idempotency key regenerated when `orderId|amount|method` changes.** Partial receiving with optional actual unit cost. |
| `recipes/recipes-page.ts` + `recipe-cost.ts` | No recipe list endpoint, so it loads menu items then versions per dish with `mergeMap(..., PARALLEL = 6)` (stays inside the API rate limit) + progress bar. **Versioned:** saving creates a new version a manager with `recipe.approve` must approve. Cost = qty × (1 + waste%) × unit cost, mirrors `RecipeService.Cost`. `foodCostPercent` = cost / price. Target % in localStorage (`srm.foodCostTarget`). **Gotcha:** per-line rounding vs one total rounding can differ by a poisha; a failed fetch looks like "no recipe". |
| `reports/reports-page.ts` + `report-utils.ts` | Read-only, five tabs (sales, P&L, VAT, payments, stock). An `effect()` watches `from`/`to`/`tab` and loads only if the range changed for that tab (`loadedFor` Map, `untracked` to avoid a loop). Stale-response guard. Sales tab also loads the previous period for % change. `toCsv` adds a BOM for Excel and **prefixes `'` to cells starting with `= + - @`** (line 51) to prevent CSV formula injection. **Gotcha:** daily bill count parsed back out of a display string (line 233). |
| `dashboard/dashboard.ts` | Read-only, live (15 s). Each widget shown only with its permission. **Best error handling:** `safe(obs, fallback)` wraps each source in `catchError` using the previous value, so one failing source never blanks the others. Greeting/hours in Dhaka time. Occupancy %, kitchen queue (late first), payment mix, top-5 items. **Gotcha:** the live indicator can stay green while one widget is stale. |

### Cross-cutting notes
- `run()` is copied into floor, menu, purchasing and (differently) ingredients. A shared helper would remove duplication.
- Several `error: () => {}` handlers hide failures silently (e.g. `menu-page.ts:191`, `:290`).
- Client copies of server rules (unit families, recipe cost, setting validation) are protected by spec files: `purchasing-rules.spec.ts`, `recipe-cost.spec.ts`, `report-utils.spec.ts`.
