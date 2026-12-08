# 09: Remaining POS parts, customers, reservations, placeholder, root

## `features/orders/pos/pos-menu.ts` (middle POS panel)

Shows categories and items; tapping an item adds it to the cart.

```ts
readonly store = inject(PosStore);
readonly categories = computed(() => [...(this.store.menu()?.categories ?? [])].sort(...sortOrder));
```
- Uses the page-scoped `PosStore` from the parent `Pos` page (same instance as the other panels).
- Copies before sorting (`[...]`) because `.sort()` mutates and signal values must not be mutated.
- The component keeps only its **own UI state** (`search`, `categoryId`); the store keeps the data. The store stays free of display concerns.

**`items` computed:**
```ts
.filter((c) => q !== '' || cat === null || c.menuCategoryId === cat)
```
- When the user types, the category filter is ignored and every category is searched (a chip filter hiding search hits would feel broken).
- Matches `name`, `itemCode` (lowercased) and `nameBn` (no lowercasing: Bengali has no case).

**`canAdd` / `add()`:** only when a session is selected (the cart belongs to a table/ticket). Template disables the button; `add()` checks again (defensive). `isOrderableNow` / `unavailableReason` come from the server: the server decides availability.

**Template:**
- `{{ store.priceFor(item.price) | taka }}`: shows the marked-up price on Foodpanda/Pathao tickets, the same price `addToCart` will use.
- `@for (...; track item.menuItemId)` + `@empty`.
- `[ngModel]="search()" (ngModelChange)="search.set($event)"`: manual two-way binding between an input and a signal.

---

## `features/orders/pos/pos-tables.ts` (left POS panel)

Floor map by section, takeaway/delivery ticket list, and two dialogs (seat guests, delivery-app order). **No HTTP code**: every action goes through the store.

```ts
readonly canOpen = computed(() => { this.auth.user(); return this.auth.hasPermission(Permission.SessionManage); });
```
Reading `user()` makes it recompute when the user changes. Hides buttons only; API enforces.

- **`sections`:** only active sections that have tables.
- **`click(table)`:** table has a session → select it. Available + permission → "Seat guests" dialog (`guestCount = min(2, capacity)`). Other states do nothing.
- **Opening a table:**
  ```ts
  this.store.openSession([table.restaurantTableId], this.guestCount, () => this.dialogTable.set(null));
  ```
  The callback runs **only on success**, so if the API fails the dialog stays open and the user can retry/read the toast.
- `newTakeaway()` → `openSession([], 1)` (empty table list = takeaway).
- **Delivery-app dialog:** shown only when apps are enabled, a platform exists and the user has `OrderCreate`. `appForm` is a plain object with `[(ngModel)]`. The server refuses a duplicate app order number.
- **Guest QR badge:** `guestOrders(t)` → phone icon with a count when guests ordered from the table QR and no waiter has confirmed yet.
- `track t.restaurantTableId + t.status`: status in the key means a status change recreates the node, replaying the `flash-in` animation to highlight the change.
- A warning (not a block) when `guestCount > capacity`, pointing to the Floor page to join a second table.

---

## `features/orders/pos/offline-receipt.ts` (print-only)

Kitchen slip (optional) + **provisional** customer receipt for an offline sale.

- **Why it exists:** offline, the kitchen screen can't receive orders, so the **printed slip** is how the kitchen learns of the order. The official VAT invoice number comes later from the server, so the receipt says "PROVISIONAL RECEIPT" and prints `OFF-K7Q2-0007`.
- Inputs (signal `input()`): `sale`, `pack` (outlet name/address/phone), `kitchen` (default `true`). **A reprint passes `kitchen = false`** so a reprint doesn't send a duplicate order to the kitchen.
- Totals use the **stored** `s.totals` (computed at sale time), never recomputed, so a reprint always matches the first print.
- Service charge / rounding rows only when non-zero; `Change = tendered - total`; "CANCELLED" when cancelled.
- **Printing:** `@media screen { .offline-print { display: none; } }` hides it on screen. The wrapper has class `print-area`; the global `@media print` rule in `src/styles.scss` shows only `.print-area`, so `window.print()` prints only this block. `.cut` uses `break-after: page` to separate slip and receipt.
- **Gotcha:** `s.occurredAt | date:` (lines 22, 38) uses the **browser's** time zone, not Dhaka.

## `features/orders/pos/offline-sales-list.ts`

Table of every offline sale on this device, with status, reprint and recovery actions.
- `offline = inject(OfflineService)` (root singleton); `offline.sales()` is a computed sorted newest first, so the table updates itself when a sale syncs.
- **Statuses** via `@switch`:
  - `waiting`: will be sent when reachable ("Cancel waiting to sync" if cancelled)
  - `syncing`: being sent
  - `synced`: shows the invoice number; if `mismatch`, "Server total X: check with a manager"
  - `failed`: server refused it; error shown; a manager must act
- **Reprint:** set `printing`, wait 50 ms (so Angular draws the receipt), `window.print()`, clear.
- **Cancel:** confirmation "Give the customer their money back." Recorded, not deleted: re-queued with `cancelled: true` so the receipt number is accounted for (gaps in receipt numbers look like fraud).
- **Retry** (failed only): back to waiting; safe because it carries the same `clientSaleId`.
- **Remove** (failed only): only after a manager entered the sale by hand. The service refuses to discard anything not `failed`.
- **Gotchas:** native `confirm()`; `offline.retry(...)` in the template (line 43) isn't awaited/handled; a `waiting` sale's stored error (e.g. 403) isn't shown; time uses browser zone (line 22).

---

## `features/customers/customers-page.ts`

Customer directory: phone-first search, "Show more" paging, profile drawer, create/edit, booking history, "Book a table".

**Search:**
```ts
toObservable(this.search).pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => this.reload());
this.reload();
```
- `toObservable` turns a signal into a stream, needed for `debounceTime`.
- `skip(1)` drops the first emission (constructor already calls `reload()`; otherwise it loads twice).
- `debounceTime(300)`: no API call per keystroke. `distinctUntilChanged`: no reload if unchanged.
- `takeUntilDestroyed()`: unsubscribe on destroy (works without an argument in the constructor's injection context).
- `fetch()` **unsubscribes the previous request** before starting a new one, so a slow old response can't overwrite a newer result.
- "Show more" appends (`[...cur, ...r.items]`); `hasMore = customers().length < total()`; guarded by `loading()`. Paged on demand, so `fetchAllPages` is deliberately not used.

**Profile drawer:** `open(c)` loads recent reservations by phone (only with `ReservationManage`). Race guard: ignore a late response if another customer was opened. Separate loading / error / list states. Drawer = `app-dialog position="right"`.

**Create / edit:**
- One `form` object and one `<ng-template #fields>` rendered by `ngTemplateOutlet` in both dialogs (no duplicated markup).
- `startEdit` copies the customer, so Cancel doesn't change the displayed one.
- `openCreate` prefills from the search box: looks like a phone (`/^[+\d\s-]{6,}$/`) → phone field, else name. For a cashier who searched, found nothing, and wants to add them.
- **Duplicates:** API answers `code === 'customer_exists'` → show "Open that customer", which searches that phone. Phone uniqueness is enforced by the **server**.
- Phone validated with `BD_MOBILE` (same rule as the API); `cleanPhone()` strips spaces/dashes.
- `saveEdit` / `saveCreate` update local state without a refetch (looser than "server is the source of truth"; fine for a simple record).

**Helpers:** `initials`, `avatarHue` (`customerId * 67 % 360`, a stable colour per customer), `prettyPhone` (`01712-345678`), `visitLabel`.
**Reservation time display:** treats `reserveTime` as Dhaka wall-clock text (noon-UTC trick for the date + `wallClockLabel`).
"Shared across all outlets": customers are not outlet-scoped.

---

## `features/reservations/reservations-page.ts`

One business day: timeline grouped by hour, status filter, search, summary, create/edit, confirm, seat, cancel / no-show (with reason), table assignment.

### The time rule
`reserveTime` is **Dhaka wall-clock text** (`"2026-12-07T19:30:00"`, no `Z`). **Not UTC**: never use `parseUtc` or `new Date(...)` on it, or it shifts by the browser's zone.

Helpers from `business-time.ts`:
- `dhakaWallClock(date, time)`: form inputs → `"yyyy-MM-ddTHH:mm:00"` (no conversion: what the user typed is what the API gets).
- `splitWallClock(value)`: back to date / time / minutes by string splitting.
- `wallClockLabel(value)`: `7:30 PM` by arithmetic, no `Date`.
- `formatDhaka(utc, …)`: the opposite (true UTC → Dhaka); used only to get "now in Dhaka".

### How the page uses them
- **Now in Dhaka:** `nowWall = formatDhaka(new Date(clock.now()), "yyyy-MM-dd'T'HH:mm:ss")`: same format as `reserveTime`, so they compare as strings.
- **Sorting:** `a.reserveTime.localeCompare(b.reserveTime)` (ISO-like text sorts chronologically).
- **Hour groups:** key `reserveTime.slice(0, 13)`; label "7 PM"; `isNow` highlights the current hour (today only).
- **Timing chip:**
  ```ts
  Math.round((Date.parse(`${r.reserveTime}Z`) - Date.parse(`${this.nowWall()}Z`)) / 60000)
  ```
  Both get a `Z`, so both parse in the same (arbitrary) zone and the **difference is correct**. Dhaka has no daylight saving. Shows "Late N min" (> 10), "Due now" / "In N min" (≤ 30), only for Pending/Confirmed.
- **New booking default time:** next full hour in Dhaka (max 23:00).
- **Day label / shifting:** noon-UTC trick; `day` starts at `clock.businessDate()` (04:00 cutoff: at 02:00 "today" is still the previous business day).

### State and loading
- `createPoller(() => this.load(), 20_000)`.
- An `effect` reads `day()` and, inside `untracked`, resets `loaded` and refreshes: **reloads only when the day changes**.
- `load()` ignores a response if the day changed meanwhile (stale guard).
- `api.list(day, day)`; filters applied on the client.
- `track r.reservationId + r.status`: a status change recreates the card.

### Actions
- `run()` wrapper: busy guard, toast, `finalize` clears busy + refresh.
- `seat(r)`: no table assigned → open the table picker first (`thenSeat = true`); then seat and tell the user to open the POS.
- **Cancel / no-show require a reason.** With an advance deposit, the dialog warns "Settle it as per outlet policy" (the app moves no money itself).
- **`openFromCustomer()`:** reads `?customerId&name&phone`, opens a prefilled booking, then clears the query string with `router.navigate([], { queryParams: {}, replaceUrl: true })` so a refresh doesn't reopen it and Back stays clean. This is the receiving end of "Book a table" on the Customers page.
- `loadFreeTables` (new bookings only) drops chosen tables that are no longer free.

### Gotchas
- `form`, `reason`, `pickIds` are plain mutable fields next to signals.
- Edit can't change source, deposit or tables.
- One `freeTables` signal shared by two dialogs (possible mix-up).
- No client check against booking in the past; deposit amount has no cap.

---

## `features/placeholder/placeholder.ts`

```ts
private readonly data = inject(ActivatedRoute).snapshot.data;
readonly title = (this.data['title'] as string) ?? 'Coming soon';
readonly message = (this.data['message'] as string) ?? 'This module has not been built yet.';
```
Two uses:
1. **Unbuilt menu entries:** `placeholderRoutes` in `app.routes.ts` generate a protected route for each nav item not in `BUILT`, so the menu never leads to a 404.
2. **The 403 page** (`/forbidden`) with a custom title and message.
- **Why `snapshot.data`:** each route gets its own instance and the data never changes, so a one-time read is enough.

## `app.ts` (root component)

```ts
@Component({ selector: 'app-root', imports: [RouterOutlet], template: '<router-outlet />' })
export class App {}
```
- Holds only a router outlet. **Why so empty:** the app chrome (sidebar, top bar, outlet switcher) lives in the **Shell**, which is a child route, because `login` and the guest QR page must render **without** the shell. So the shell can't be the root.
- All startup work is in `app.config.ts` (session restore, offline sync start, interceptors, service worker): see file 01.
