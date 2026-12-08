# 02: API layer and the POS screen

## `core/api/pos-api.service.ts`

```ts
@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;   // '/api'
```
- One shared service. Each method returns the request as an Observable and **never subscribes itself**. Nothing is sent until the caller subscribes.
- **Why `providedIn: 'root'`:** it holds no state, only URLs. State lives in the store.
- **Why return Observables:** the caller decides how to combine calls (`forkJoin`, `switchMap`), handle errors and show busy state.
- **Watch out:** `http.get<Floor>` only gives types when compiling. Nothing checks the data at runtime, so a backend DTO change breaks the frontend silently.

| Method | HTTP | Note |
|---|---|---|
| `getFloor()` | GET `/floor` | Sections and tables with status |
| `getMenu()` | GET `/menu` | Loaded once per page visit |
| `listSessions(status, page, pageSize=100)` | GET `/sessions?...` | `HttpParams` is immutable: `.set()` returns a new object |
| `openSession(req)` | POST `/sessions` | No tables = takeaway |
| `listOrdersForSession(id)` | GET `/orders/session/{id}` | |
| `listGuestPending()` | GET `/orders/guest-pending` | Orders guests placed from the QR menu |
| `createOrder(req)` | POST `/orders` | Carries the `idempotencyKey` |
| `addLine(orderId, line)` | POST `/orders/{id}/lines` | Not used by the store |
| `submitOrder(id, priority)` | POST `/orders/{id}/submit?priority=` | Body is `null` |
| `changeQuantity` | PUT `.../lines/{lineId}/quantity` | Body `{quantity}` |
| `voidLine` / `cancelOrder` | POST | Need a reason |
| `serveOrder` | POST `/orders/{id}/serve` | Body `null` |

---

## `core/api/paging.ts`

```ts
export function fetchAllPages<T>(getPage: (params: HttpParams) => Observable<PagedResult<T>>, base = new HttpParams()): Observable<T[]> {
  const page = (n: number) => getPage(base.set('page', n).set('pageSize', 100));
  return page(1).pipe(
    expand((r) => (r.page < r.totalPages ? page(r.page + 1) : of())),
    reduce((all, r) => all.concat(r.items), [] as T[]),
  );
}
```
- **Why it takes a function, not a URL:** works with any paged endpoint; HTTP stays inside each API service.
- **`expand`:** passes each result back into the function, which returns the next page's request or `of()` (empty) to stop. A loop with no manual recursion.
- **`reduce`:** waits until all pages arrive, then emits one combined array.
- **Why pages load one after another:** the page count is only known after page 1. Also gentler on the server.
- **Gotcha:** if rows are added/removed between page requests, items can be duplicated or missed. Fine for lists.

---

## `core/http/api-error.ts`

The backend sends errors in **two JSON shapes**:
- its own `ApiExceptionMiddleware`: `{statusCode, code, message, errors}`
- ASP.NET `ValidationProblemDetails`: `{title, status, errors:{Field:[...]}}`

`toApiError` turns both into one `ApiError { status, code, message, errors }`, so no screen has to handle both.

```ts
if (!(err instanceof HttpErrorResponse)) return {... 'Something went wrong.'};
if (err.status === 0) return {... code: 'network', 'Cannot reach the server...'};
const message = body['message'] ?? body['Message'] ?? firstFieldError ?? body['title'] ?? defaultMessage(err.status);
```
- Takes `unknown` because RxJS error callbacks are untyped.
- Status 0 = no response → `code: 'network'`.
- Fallback chain: server message → capitalised `Message` → first validation error → title → default for the status.
- The 409 default ("changed by someone else") shows the API uses optimistic concurrency.

---

## `features/orders/pos/pos.ts`: the page

```ts
@Component({ selector: 'app-pos', imports: [...], providers: [PosStore], template: `...` })
```
- **Why `providers: [PosStore]` and not a root service:** a root store would live for the whole session. The old cart, selection and a running poller would stay after you leave. A page-scoped store is created when you open the page and **destroyed when you leave**, and its poller stops with it.
- The child panels (`app-pos-tables`, `app-pos-menu`, `app-pos-ticket`) inject **the same store instance**, so they share state without passing inputs and outputs.
- **Why not NgRx:** the state belongs to one screen and the server owns the data. Actions/reducers/effects would add a lot of code for no gain.
- **Gotcha:** only components inside `Pos` can inject `PosStore`.

**Template: one of four screens, in this order:**
1. `!offline.reachable()` → the **offline POS** (offline billing takes over).
2. `store.loadError(); as err` → error message + Retry. (`as err` keeps the value in scope.)
3. `store.loading()` → skeleton placeholders in the same grid, so the layout doesn't jump.
4. Otherwise → the real three-column POS. CSS grid `1fr / 2fr / 1.4fr`; 2 columns under 1100px, 1 under 700px. `min-height: 0` lets columns scroll inside instead of stretching the page.

Banner: if offline sales are waiting or failed, show a note and a Show/Hide toggle (`showOffline` signal).

```ts
readonly occupied = computed(() => (this.store.floor()?.sections ?? []).flatMap(s => s.tables).filter(t => t.status === 'Occupied').length);
ngOnInit(): void { this.store.load(); }
```
`occupied` stays correct whenever `floor` changes. `ngOnInit` starts the first load.

---

## `features/orders/pos/pos.store.ts`: the core

### Types and constants
- `CartLine`: a line that exists only in the browser until sent. Has a `uid` (`crypto.randomUUID()`) because it has no server id yet. `unitPrice` is a snapshot.
- `EMPTY_DELIVERY` is always **copied** (`{ ...EMPTY_DELIVERY }`) so forms never share one object.
- `POLL_MS = 10_000`.

### Class header
`@Injectable()` with no `providedIn`: not a root singleton. It exists only where a component lists it in `providers`.

### State signals
- **Server data:** `floor`, `menu`, `sessions`, `orders`, `guestPending`, `apps`.
- **Flags:** `loading` (first load only, so 10-second refreshes never flicker), `loadError`, `busy` (a save is in progress: disables buttons, pauses polling).
- **Selection / new order:** `selectedSessionId`, `cart`, `orderType`, `source`, `priority`, `orderNote`, `delivery`.
- **`idempotencyKey`**: a plain field, not a signal, because it's never shown on screen.

**Why the idempotency key:** if `createOrder` times out, the browser can't tell whether the server saved the order. A plain retry could create **a second order and a second kitchen ticket**. The same key makes the server return the order it already has. The key is reset when the cart changes (different cart = different order) and once the order is created.

### Computed values
- `selectedSession`, `selectedApp` (app orders use marked-up prices).
- `tablelessSessions`: takeaway, delivery, phone. `activeTables` filters `releasedAt === null`.
- `cartTotal`, `cartCount`.
- `guestPendingBySession`: a `Map` session → waiting QR orders; drives the phone badge on tables.
- `hasDraftOrders`: created but never submitted.

### Poller
```ts
readonly poller = createPoller(() => (this.busy() || this.loading() ? EMPTY : this.refresh$()), POLL_MS);
```
While saving, that tick does nothing (`EMPTY` completes immediately). **Why:** otherwise a refresh could land in the middle of a save and overwrite fresh data with old data.

### `load()`
- `forkJoin` fetches floor, menu, sessions, guest orders and app status **in parallel**, then shows the screen once everything is ready (never half-built).
- Only `guest` and `apps` have `catchError` with a fallback: they are optional (missing permission / feature off), so the POS still opens.
- Floor, menu and sessions are essential: if any fails, the user sees Retry.
- `finalize` always clears `loading`.
- **Gotcha:** `forkJoin` is all-or-nothing; one slow endpoint delays the whole screen.

### `refresh()` / `refresh$()`
- Public `refresh()` subscribes and ignores errors: a failed background refresh shouldn't break the page; the next poll retries.
- `refresh$()` reloads floor, sessions, the selected session's orders and guest orders. The menu isn't reloaded (rarely changes). Orders and guest use `catchError(() => of(null))` = keep previous data on failure.
- If the selected session disappeared (paid/cancelled on another device), clear the selection.
- `orders && current === id`: apply orders only if the user **still** has the same session selected when the response arrives. Prevents a slow response from the previous table overwriting the new one (a race).

### `reloadOrders()`
Same `selectedSessionId() === id` guard.

### `setOrders` / `setGuestPending`
- Compare new data with previous data. An order that has **just become** `Ready`, or a new guest QR order → sound + toast.
- `before.has(...)` stops the first load from announcing every order as new.
- **Why:** with no push channel, comparing old and new data is how the app gets alerts.
- **Gotcha:** only the selected session's orders are compared, so a Ready order at another table doesn't make a sound. Browsers may block audio until the user has clicked something.

### Session selection and opening
- `selectSession(id)`: if the cart has unsent items, `confirm(...)`. Then sets defaults:
  - order type: `DineIn` for a table, else `Takeaway`
  - source: `DeliveryApp` / `Waiter` / `WalkIn`
- `openSession` / `openAppOrder`: discard check → call via `run(...)` → append the new session locally (so it can be selected before the refresh finishes) → clear cart → select it → optional `onOpened` callback (closes a dialog).
- `markPickedUp`: delivery-app pickup.
- `priceFor`: menu price, or marked-up app price on an app ticket.
- **Gotcha:** the browser's `confirm()` blocks the page, can't be styled, and is repeated 3 times (lines 210, 222, 233).

### Cart operations
- `addToCart`: ignores items not orderable now; resets the idempotency key; merges identical plain lines (no note/allergy/spice), capped at 100; otherwise appends a new line.
- Always builds **new arrays and objects**. Signals detect changes by reference, so changing in place would not update the screen.
- `updateCartLine`: quantity ≤ 0 removes the line.
- `resetNewOrder`: clears cart, note, priority, delivery form and key.
- **Gotcha:** `unitPrice` is frozen when added; if the markup changes later, old lines keep the old price (display only; server recalculates).

### `sendOrder()`: the most important action
1. **Guards:** a selected session, a non-empty cart, `busy` false (stops double clicks).
2. **Delivery validation:** name, phone, address (client-side convenience only).
3. `idempotencyKey ??= randomUUID()`: `??=` only assigns when empty, so a retry reuses the key. Text fields trimmed, empty → `null`. Allergy becomes a modifier with `isAllergy: true`.
4. `createOrder` → `switchMap` → `submitOrder`. **Why two steps:** the API first creates a Draft, then submits it to the kitchen. The cart is cleared **as soon as the order exists**.
5. `finalize`: clear `busy`, call `refresh()`. **"The server is the source of truth"**: after a change the UI never patches its own data; it reloads, so the screen matches the server even if the kitchen changed something at the same time.
6. Create OK but submit failed → "the order was saved, send it again" (via `sendDraft`) instead of a generic error.

### `sendDraft`, change / void / cancel / serve
All use `run(...)`. `changeQuantity` checks 1–100. Void and cancel need a reason (audit trail).

### `run()` helper
```ts
private run<T>(call, onSuccess?, onError?) {
  if (this.busy()) return;
  this.busy.set(true);
  call.pipe(finalize(() => { this.busy.set(false); this.refresh(); })).subscribe({...});
}
```
One place for "set busy → call → message on error → reload from server". Every save gets the same double-click protection.
**Gotcha:** a second action while busy is silently ignored.

### Helpers
- `activeTables(session)`: tables with `releasedAt === null`.
- **`appPrice(menuPrice, app)`**: `menuPrice * (1 + markup/100)`, rounded half away from zero. Copies the server's `OrderPricing.AppPrice`. The `+1e-9` corrects floating-point errors (313.5 stored as 313.4999…).
- `sessionLabel`: "Foodpanda #123", "Table 4, 5" or "Takeaway #id".
- `trimDelivery`: trims and turns empty optional fields into `null`.

---

## `features/orders/pos/pos-ticket.ts`: the ticket panel

Template and styles are in `pos-ticket.html` / `pos-ticket.scss`.

- `store = inject(PosStore)`: the parent's store. `session = this.store.selectedSession` (alias).
- **`typeOptions`** changes with the session: a table session can only be `DineIn`; tableless can be `Takeaway` or `Delivery`. The user can't pick an invalid type.
- `sourceOptions`, `priorityOptions`, `spiceOptions`: static `{label, value}` lists.

```ts
readonly canCancel = computed(() => {
  this.auth.user();
  return this.auth.hasAnyPermission([Permission.OrderCreate, Permission.OrderCancel]);
});
```
The `this.auth.user()` line isn't useless: it makes the computed re-run when the user changes. Hides the button only; the API still enforces.

- `expanded` signal: uid of the cart line whose options panel is open. `toggle` opens/closes.
- `setQty` clamps 0–100 (0 removes). `patch` / `patchDelivery` update immutably.
- `editable(line)`: only `Pending` or `Sent` lines can be edited. The API has the final say (the kitchen may already be cooking).
- `orderOpen(order)`: not `Served` or `Cancelled`.
- **One reason dialog for both void and cancel.** It stores `{ title, confirmLabel, action }`; `confirmReason` trims, refuses empty, calls `action(reason)`. The dialog doesn't need to know which action it runs.
- `orderSeverity` / `lineSeverity`: status → tag colour.
- **Gotcha:** uses `MatCheckbox` and `MatButtonToggle` directly, not through `shared/ui`.
