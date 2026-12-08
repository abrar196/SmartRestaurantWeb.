# 07: Billing, kitchen and cash close

## `features/billing/billing.store.ts`

Page-scoped store (`@Injectable()` + `providers: [BillingStore]` in `billing.ts`), same reason as `PosStore`: a fresh store per visit, so the previous selected bill doesn't leak into the next visit.

### Types and constants
- `PaymentForm`: method, amount, `tendered` (cash handed over), card/wallet/room fields.
- `WALLETS = ['Bkash','Nagad','Rocket','Upay','OnlineGateway']`: methods that need a reference number. One definition shared with `billing.ts`.

### State
```ts
readonly bill = signal<Bill | null>(null);
readonly busy = signal(false);
readonly form = signal<PaymentForm>(emptyForm());
private paymentKey: string | null = null;
```
`paymentKey` is the idempotency key for the current payment; not a signal because no template needs it.

### Derived values
- `canPay`: status `Open` or `PartiallyPaid` and `balanceDue > 0`. Shows/hides the pay UI; the API has the final say.
- `change`: `max(0, tendered - amount)`, Cash only. **Display aid only**, never sent to the server, so the server records exactly the bill amount.
- `todayTotal`: sum of Paid bills in `todayBills`.

### Live refresh
```ts
readonly poller = createPoller(() => (this.busy() ? EMPTY : this.refresh$()), 15_000);
```
- Every 15 s reloads sessions, today's bills, the selected session's bills and the open bill (`forkJoin`).
- **Why:** two cashiers or a waiter adding items would otherwise leave a stale screen; there's no push channel.
- Skipped while `busy()` so a refresh can't land halfway through a payment.
- Secondary calls have `catchError(() => of(...))` so one failing endpoint doesn't blank the page.
- **Race guard:**
  ```ts
  if (r.sessionBills && this.selectedSessionId() === sessionId) ...
  if (r.bill && this.bill()?.billId === billId) this.setBill(r.bill);
  ```
  If the user clicked another table meanwhile, the response is ignored (table A's bill never overwrites table B's screen).

### Selection
- `selectSession`: loads the session's bills and opens the first `Open`/`PartiallyPaid` bill, else the last one. **Why:** a table can have several bills (split bills); the one still needing money is the one the cashier wants.
- `openBill`: also used from the "today's bills" tab.

### `setBill(b, resetForm)`
- Stores the server bill; resets the form to the balance due.
- Chime when the bill **just became Paid** and it wasn't this screen's own action (e.g. paid on another terminal). Own payments get a toast instead.

### Bill actions: why the server computes money
`createBill`, `applyDiscount`, `applyBankOffer`, `removeDiscount`, `voidBill` all: call API → `setBill(returnedBill, true)`.
- The client **never** calculates subtotal, discount, VAT, service charge or total. It sends only **intent**: `{percent, amount, reason}`, an offer id, a void reason.
- The API returns the full `Bill` with totals.
- **Why:** the rules live in one place, and the server can enforce limits ("above the outlet's limit needs a manager"). A tampered client can't post a wrong total.
- **Voids** need a reason and are a status change, not a delete (audit trail).

### Payment form and idempotency
```ts
patchForm(patch) { if ('method' in patch || 'amount' in patch) this.paymentKey = null; ... }
this.paymentKey ??= crypto.randomUUID();   // line 194
```
- A timeout leaves the cashier unsure whether the payment went through, so they tap Pay again. Without a key: **double charge**. With the same key: the server returns the original payment.
- Key cleared when method or amount changes (a genuinely different payment), on success, and on form reset.
- **Split payments:** pay any amount up to `balanceDue` → bill becomes `PartiallyPaid` → form pre-fills the remaining balance. Cash + bKash = several payments on one bill, each with its own key.
- Client checks: not busy, amount > 0, amount ≤ balanceDue, cash tendered ≥ amount (convenience only).
- Reference / bank / last 4 digits / room are sent only for the relevant method; everything else `null` (stale text never submitted).

### `closeSession`
`/sessions/{id}/close` frees the table. The client doesn't check that the bill is paid first; the server is expected to refuse.

### `run()` helper
```ts
if (this.busy()) return;
this.busy.set(true);
call.pipe(finalize(() => { this.busy.set(false); this.poller.refresh(); })).subscribe({ next: onSuccess, error: ... });
```
One mutation at a time; `finalize` always clears busy and refreshes; errors → toast via `toApiError`.

---

## `features/billing/billing.ts`

The page; almost no business logic.
- `can = { create, discount, void, pay, refund, close }` from `hasPermission`: hides buttons (cosmetic; API enforces). Computed once.
- **Method tiles:** fixed list; `DeliveryApp` only shown when the session is an app order (the server would refuse it otherwise).
- Lists copy before sorting (`[...x].sort()`), because `sort` mutates and signal values must not be mutated.
- **`quickCash`:** exact `ceil(due)` + next multiple of 100, 500, 1000; de-duplicated with a `Set`; first four. Cashier taps "1,000" instead of typing.
- **Dialogs:** one `dialog` signal (`'discount' | 'offer' | 'void' | 'refund' | null`). Form values are plain fields with `ngModel`. **A reason is mandatory** for discount, void and refund (audit trail).
- `statusSeverity`: exhaustive `switch`, so a new `BillStatus` causes a compile error.
- `print()` → `window.print()`; receipt layout done with print CSS.

---

## `core/api/billing-api.service.ts`

| Method | HTTP | Path | Notes |
|---|---|---|---|
| `createBill(sessionId, lineIds=[])` | POST | `/bills` | Empty ids = bill everything; passing ids = split bill |
| `getBill(id)` | GET | `/bills/{id}` | |
| `listBillsForSession(id)` | GET | `/bills/session/{id}` | Not paged |
| `listBills(opts)` | GET | `/bills` | `page, pageSize(50), status, from, to, search`; dates are business dates |
| `applyDiscount(id, body)` | PUT | `/bills/{id}/discount` | Percent OR amount + reason |
| `applyBankOffer(id, offerId)` | PUT | `/bills/{id}/bank-offer` | |
| `removeDiscount(id)` | DELETE | `/bills/{id}/discount` | |
| `voidBill(id, reason)` | POST | `/bills/{id}/void` | An action, so POST |
| `takePayment(req)` | POST | `/payments` | Includes `idempotencyKey` |
| `refund(paymentId, amount, reason, key)` | POST | `/payments/refund` | Return type `unknown` |
| `applicableBankOffers()` | GET | `/bank-offers/applicable` | |
| `closeSession(id)` | POST | `/sessions/{id}/close` | Frees the table |

Every mutation returns the whole `Bill`, so the store replaces its copy instead of patching totals.

---

## `features/billing/offline-sales-page.ts`

A manager's audit view of sales made while offline.
- Columns: provisional number, official invoice number, cashier, who synced it, **device total vs server total**.
- **Why both totals:** the device used its cached prices; the server recalculates on sync. If prices changed, they differ: the row is highlighted "Totals differ" so the manager can deal with it.
- `load()` → `api.list({mismatchOnly, pageSize: 200})`; simple page, so plain subscribe + signals, no store.
- **Gotchas:** no paging past 200; quick toggling fires overlapping requests (last to arrive wins).

## `features/billing/delivery-apps-page.ts`

Accounts for Foodpanda / Pathao: the app takes the customer's money, keeps a commission, pays the restaurant later.
- **Platform terms:** `priceMarkupPercent`, `roundPricesToWholeTaka`, `commissionPercent`, `commissionBase` (`FoodValue` or `BillTotal`), `fixedFeePerOrder`.
- **Order states:** `Open` → `Paid` (app owes us) → `PaidOut` (settled) / `Cancelled`.
- **Permissions:** `setup` = SettingsManage, `payout` = CashClose, `view` = CashClose / CashCloseView / ReportView. Calls without permission are replaced by `of([])` so the `forkJoin` still completes.
- Date range defaults to the last 7 days using the Dhaka helpers.
- **Terms dialog:** edits a copy (`{ ...app }`). Toast: "New orders use these terms; earlier orders keep theirs": terms are snapshotted onto each order, so changing commission doesn't rewrite history.
- **Payout flow:** `previewPayout` gets the server's **expected** amount first; the user types what actually arrived; `difference()` shows the gap live; a non-zero difference raises a manager alert. **Why preview first:** a short payment becomes a visible, reconcilable difference instead of being silently accepted.
- **Gotchas:** `recordPayout` has **no idempotency key** (only `busy`); preview isn't re-checked against the current period; zero payouts allowed.

---

## `features/kitchen/kitchen-display.ts`

### Ticket stages
`Received` ("New") → `Accepted` → `Preparing` ("Cooking") → `Ready` / `Cancelled`. Only the first three are columns.

### Polling
`createPoller(() => this.load(), 5_000)`: every 5 s, the fastest of any page (billing and cash close use 15 s). Kitchens need low latency; `createPoller` prevents overlap and pauses in hidden tabs.
**Caveat:** a kitchen TV with the browser minimised pauses and stops chiming.

### `byColumn`
```ts
const rank = (p) => (p === 'Vip' ? 0 : p === 'Rush' ? 1 : 2);
groups[k].sort((a, b) => rank(a.priority) - rank(b.priority) || a.createdAt.localeCompare(b.createdAt));
```
Group by status; sort VIP → Rush → Normal, then oldest first. `groups[t.status]?.push(t)` drops statuses without a column (Ready, Cancelled).

### New-ticket detection
```ts
const ids = new Set(list.map(t => t.kitchenTicketId));
if (this.known) {
  const added = list.filter(t => !this.known!.has(t.kitchenTicketId)).map(...);
  if (added.length) { this.sound.chime('new'); this.fresh.set(new Set(added)); setTimeout(() => this.fresh.set(new Set()), 6000); }
  const newlyLate = list.filter(t => t.isLate && !this.lateSeen.has(...));
  if (newlyLate.length) this.sound.chime('warn');
}
this.known = ids;
```
- Compare ids with the previous poll; unseen id = new → chime + highlight for 6 s. Newly late tickets get a warning chime.
- **Why `known = null` at start:** on the first load (and after a station switch) everything would look new: 12 tickets = 12 chimes for nothing. `null` = set the baseline silently.
- **Why compare ids, not timestamps:** client clocks can differ from the server.
- **Gotchas:** the 6 s `setTimeout` is never cleared, so a second batch within 6 s loses its highlight early.

### Station filter
`selectStation(id)` sets `stationId`, resets `known = null`, refreshes. The server filters (`null` = all stations).

### Actions
- `advance(t, to)`: one stage forward; on Ready → "ok" chime + "ready to serve" toast.
- `itemReady`, reject item (mandatory reason), `togglePriority`.
- **`act()` helper with one `busyId`:** returns if an action is running. **Why:** on a greasy touchscreen double taps are common; the second tap could skip a stage.
- On success applies the returned ticket immediately (removes if Ready/Cancelled), then `poller.refresh()` to confirm with the server. On error: toast + refresh.
- **Gotchas:** one global `busyId` serialises actions on different tickets; `confirmReject` closes the dialog first, so if busy the reject is silently lost.

### View helpers
- `progress(t)`: minutes since `createdAt` / `targetPrepMinutes`, capped at 100% (via `ClockService.minutesSince`, updates every second).
- `fullscreen()`: Fullscreen API for a wall-mounted screen.

---

## `features/kitchen/stations-page.ts`

Admin CRUD for kitchen stations (Tandoor, Grill…) in the current outlet.
- **`stationError(form, others)`**: exported pure function, unit tested: name required, ≤ 100 chars, no case-insensitive duplicate, target time integer 1–240. Mirrors the server's `KitchenService`. **Why a pure function:** testable without Angular, instant feedback; server still validates.
- **Never delete:** stations are switched off (`isActive = false`) because old tickets stay linked to them.
- `sorted`: active first, then `displayOrder`, then name.
- `freeSuggestions`: Bangladeshi kitchen names not yet used, as one-tap buttons.
- `save()`: guarded by `error()` and `saving()`; updates the local list with the server's returned row (saves a request).
- `toggleActive`: on error `stations.update(list => [...list])` forces a re-render so the toggle visually goes back (new array reference).
- **`move`:** swap with the neighbour, renumber 1..n, send one update per changed station with **`concat(...)` + `toArray()`**. **Why `concat`, not `forkJoin`:** sequential, so they apply in order; a failure leaves a clean prefix. On error reload the list. Not atomic.
- **Gotchas:** no busy guard on `toggleActive`; two admins can overwrite each other (no version check).

---

## `features/finance/cash-count.ts`

Pure functions (no Angular), unit tested.
- `BDT_DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]`.
- `roundMoney(v) = Math.round((v + Number.EPSILON) * 100) / 100`: matches the API's 2-decimal storage.
- `countTotal`: Σ denomination × max(0, floor(count)) (negative or fractional input can't corrupt it).
- `expectedCash(opening, cashSales, cashRefunds, cashExpenses)` = opening + sales − refunds − expenses. Same formula as the server's `DailyCloseService` (for live display).
- `varianceOf(counted, expected)` → amount + `balanced` / `short` / `over`.

**Why count by note, not just type a total:** easier to check and repeat; a single typed total hides arithmetic mistakes; the per-note count is evidence for the variance. A typed total is still allowed as a fallback. Only cash is counted (card/wallet money isn't in the drawer).

## `features/finance/cash-close-page.ts`

End-of-day reconciliation: server says how much cash should be in the drawer, cashier counts, app shows the gap, manager closes the day.

- `day` defaults to `clock.businessDate()` (Dhaka, 04:00 cutoff).
- `preview`: the server's live numbers (cash sales, refunds, expenses, suggested opening cash, open bill count, per-method totals).
- `counted = manualTotal ?? countedFromNotes` (typed total wins).
- `opening = openingOverride ?? preview.suggestedOpeningCash ?? 0` (normally yesterday's closing).
- `expected` uses the **server's** totals; `variance` = counted − expected.
- **`blockers`** (can't close while): open/partly paid bills remain, nothing counted, or a variance with no notes. **Why:** forces a written explanation for any difference and stops closing with unpaid bills (server must also enforce).
- **Unsynced offline sales:** the template warns "This device still has N offline sale(s) not sent to the server. Their cash is not in these numbers yet." (`cash-close-page.html:16–18`).

### The two effects
1. **Day change** → reset preview/saved/override/notes, restore the draft, refresh. Body in `untracked` so only `day()` triggers it.
2. **Draft persistence** → saves the count to `sessionStorage` (`srm.cashcount.<date>`). **Why:** a cashier who has counted 40 notes and reloads (or the tab crashes) doesn't start over. Cleared after close. `try/catch` because it's only a convenience. (Notes and opening override are not saved.)

### `load()`
`forkJoin({preview, history})` by permission. **Stale guard:** `if (this.day() !== d) return;`. Polls every 15 s, so expected cash moves live while counting (a payment mid-count changes the variance).

### Counting helpers
`setCount` clamps to a non-negative whole number and clears `manualTotal` (last input touched wins). `bump`, `clearCount`, `useExpected` ("it matches").
**Gotcha:** `useExpected` lets a tired cashier accept the expected figure without counting.

### Closing
- Sends **only** date, opening override, counted cash and notes. Not the expected cash or variance: **the server recalculates them**, so the cashier's number can't influence the expected figure.
- Guarded by `busy()`; `catchError` → toast + `EMPTY`; on success remove the draft.
- **Gotcha:** no idempotency key (a retry probably gets "already closed", a safe failure).

---

## Key takeaways

1. **The server computes all money.** The client sends intent and receives a complete `Bill`. Duplicated rules (`expectedCash`, `stationError`) are for live display only.
2. **Idempotency is partly applied:** `takePayment` reuses its key across retries (correct). `refund` makes a new key per call (`billing.store.ts:217`). `recordPayout` and `closeDay` have none; only `busy` protects them.
3. **`busy` flags** are the double-submit guard everywhere.
4. **Polling:** billing 15 s, cash close 15 s, kitchen 5 s, alerts 30 s, POS 10 s; all via `createPoller`.
