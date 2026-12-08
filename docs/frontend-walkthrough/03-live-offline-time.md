# 03: Live updates, offline billing and time

## `core/live/poller.ts`

`createPoller(task, intervalMs)` refreshes data every N ms.

- **State:** `status` and `lastUpdated` signals; one `timer`; `inFlight` (a request is running); `destroyed`.
- **`schedule`:** clears any timer, sets one new `setTimeout(run, intervalMs)`. It's a `setTimeout` that **schedules itself again**, not `setInterval`. **Why:** the next timer starts only after the previous request finishes, so a slow server delays the next poll instead of piling up requests.
- **`run`:**
  1. Return if destroyed.
  2. Tab hidden → `status='paused'` and return **without scheduling**. The `visibilitychange` listener restarts it. Saves server load, battery and bandwidth.
  3. `inFlight` → return (guards against double calls, e.g. manual refresh during a request).
  4. Subscribe to `task()`. `finalize` (runs on success, error and unsubscribe) clears `inFlight` and schedules the next poll, so it keeps retrying after an error.
  5. `next` → `live` + `lastUpdated`. `error` → `error`.
- **`onVisibility`:** tab visible again → run immediately, so the user sees fresh data at once.
- **`inject(DestroyRef).onDestroy`:** sets `destroyed`, clears the timer, removes the listener. Without it the listener would leak and keep calling a page that no longer exists. (Needs an injection context: constructor or field initializer.)
- **`queueMicrotask(run)`:** the first run waits until the constructor has finished, so the task can read fields that are still being set up.
- **`refresh()`:** clears the timer and runs now.
- **Why polling, not SignalR:** the API has no push channel yet. A future push message can simply call `refresh()`.
- **Gotchas:** no back-off on errors (same interval during a long outage). A timer already pending when the tab hides fires once, then pauses.

---

## `core/offline/connectivity.ts`

- **`navigator.onLine` is unreliable:** it only knows whether the device has a network link, not whether *your API* answers.
- `ConnectivityService`: `_reachable` starts from `navigator.onLine`, exposed read-only. Listens for the browser `offline` event. **No `online` listener on purpose:** "online" proves nothing; only a successful API call does.
- `set()` only writes when the value changes (dependent effects don't re-fire needlessly).
- `connectivityInterceptor`: ignores non-API URLs. Any `HttpResponse` (even 4xx / 500) → reachable. Error → `reachable = !isNetworkFailure(err)`.
- **Why an interceptor:** zero extra traffic (no ping endpoint) and always up to date with the latest real call.
- **Gotcha:** if the app is unreachable and nobody calls the API, nothing would flip it back. The offline service's 15-second tick (pack refresh) acts as the probe.

---

## `core/offline/offline-store.ts`

**Why IndexedDB, not localStorage:**
- Survives reloads and power cuts.
- Asynchronous: doesn't freeze the POS while reading/writing.
- Much more room than localStorage's ~5 MB, and stores objects without converting to text.
- **Transactions:** a write either completes fully or not at all.
- Keyed stores: a sale can be looked up by `clientSaleId`.

**Block by block:**
- `OfflineStore` interface: `get/set/remove` on the `kv` store (the menu pack); `allSales/putSale/deleteSale` on the `sales` store. The service depends on this interface, not on IndexedDB directly.
- `createOfflineStore()`: IndexedDB if it exists, else `memoryStore()` (tests, some private windows).
- `open`: `db ??= new Promise(...)` opens the DB once, shared by concurrent callers. `onerror` resets `db = null` so a later call can retry.
- **`onupgradeneeded`:** runs on first open or when `DB_VERSION` increases; the only place stores can be created. `kv` (key passed separately) and `sales` (`keyPath: 'clientSaleId'`). To add a store later, bump `DB_VERSION`.
- **`run` helper:** every operation happens in a transaction. It resolves on **`tx.oncomplete`, not `req.onsuccess`**, because `oncomplete` means the data is really saved. That matters for money records.
- `memoryStore`: a `Map`, using `structuredClone` so callers can't change stored data by accident.

**Gotchas:**
- The silent fallback to memory in private windows means unsynced sales are **lost on reload**, with no warning.
- `onblocked` / `onversionchange` not handled (matters when `DB_VERSION` is bumped while another tab is open).
- No `navigator.storage.persist()`, so the browser could evict the data under storage pressure.

---

## `core/offline/offline-bill.ts`

Calculates receipt totals on the device so a receipt can be printed with no server. **The server recalculates everything on sync**, because it must never trust money from a client.

- **`toPoisha` / `toTaka`:** calculate in whole poisha (1 taka = 100 poisha). With decimals, `0.1 + 0.2 ≠ 0.3`.
- **`roundHalfAway`:** `Math.sign(v) * Math.round(Math.abs(v) + 1e-7)`. Rounds .5 away from zero, matching .NET `MidpointRounding.AwayFromZero`. JS `Math.round` rounds half up, which differs for negatives. The `1e-7` corrects values like 78.75 stored as 78.7499999.
- **`percent`:** `round(amount × rate / 100)`, mirroring the API's `Money.Percent`.
- **`offlineTotals`, order of calculation:**
  1. subtotal = Σ price(poisha) × qty
  2. + service charge (dine-in always; takeaway only if `applyServiceChargeToTakeaway`)
  3. + VAT on **(subtotal + service charge)**
  4. + optional rounding line to the nearest taka (can be negative)
- **Gotchas:** the formula exists in both C# and TypeScript; only the runtime `mismatch` flag detects drift. Quantity isn't checked to be a whole number.

---

## `core/offline/offline.service.ts`: the engine

### `OFFLINE_STORE` token
```ts
new InjectionToken<OfflineStore>('OFFLINE_STORE', { providedIn: 'root', factory: createOfflineStore })
```
An interface disappears at runtime, so it can't be an injection key. The token is the key. `factory` builds it as an app-wide singleton with no provider list. Tests can provide `memoryStore()` instead.

### Types and constants
- `LocalSaleStatus`: `waiting` (queued), `syncing` (in flight), `synced` (done), `failed` (server rejected; manager must act).
- `LocalSale`: everything to reprint the receipt and resend: `clientSaleId`, `provisionalNumber`, `deviceId`, `occurredAt`, `lines`, `totals`, plus sync results (`invoiceNumber`, `serverTotal`, `mismatch`, `syncedAt`) and `cancelled`.
- `TICK_MS` 15 s (background loop), `PACK_REFRESH_MS` 5 min, `KEEP_SYNCED_MS` 3 days, `REQUIRED` = 3 permissions.
- `DEVICE_KEY` and `COUNTER_KEY` are in **localStorage**; the pack is in IndexedDB.

### Signals, `loaded`, `blockedReason`
- Private `_pack`, `_sales`, `_syncing` exposed read-only: everything goes through service methods.
- **`loaded` promise:** every method awaits it, so nothing runs before the saved sales are read. Otherwise an early `sync()` could see an empty list.
- `sales` computed sorted newest first (string compare of ISO UTC timestamps works because they share one format). `waiting` and `failed` derived the same way.
- **`blockedReason`** blocks offline selling unless:
  1. signed in
  2. has the 3 permissions (UX only; API enforces)
  3. the pack exists **and belongs to the current outlet** (outlet A's prices never used while signed in to outlet B)
  4. VAT and service-charge rates are set

### Constructor and effects
```ts
effect(() => { if (this.connectivity.reachable()) untracked(() => void this.tick()); });
effect(() => { if (!this.auth.user()) untracked(() => this.clearPack()); });
```
- **`effect`** re-runs when any signal it reads changes. **`untracked`** runs code without subscribing to the signals that code reads.
- Effect 1 reacts **only** to `reachable()`: back online → sync now (not after up to 15 s). Without `untracked` it would also react to every signal `tick()` reads and run over and over in a loop.
- Effect 2: user signed out → clear the menu pack (outlet business data on a shared device). **Unsynced sales are kept** (they are money).
- `start()`: runs once; `setInterval` every 15 s + immediate first `tick()`. It doesn't pause in a hidden tab, which is right: offline sales should sync in the background.

### `record()`
1. Throws if `blockedReason()` is set, no lines, or tendered < total.
2. Totals from the **cached pack** with the same formula as the server.
3. **`clientSaleId = crypto.randomUUID()`** = idempotency key. If a sync times out after the server saved the sale, the retry returns the existing result: no double counting. A server auto-increment id is impossible offline; a UUID needs no coordination.
4. `occurredAt = new Date().toISOString()`: time of sale, so a sale at 11:30 pm that syncs next morning still counts on the right business day.
5. **`await save(sale)` first**, then `void sync()` (fire and forget), then return the receipt for printing.
6. `cashReceived = total`; `tendered` = what the customer handed over (difference = change).

### `cancel()`, `retry()`, `discard()`
- `cancel()` doesn't delete: marks `cancelled: true`, back to `waiting`. Sent to the server as cancelled, because the provisional number was already printed and must be accounted for (audit). Refused for sales already synced/syncing.
- `retry()`: only `failed` → `waiting`.
- `discard()`: only `failed`; removes it after a manager entered it manually.

### `tick()`
- Awaits `loaded`; needs a user with `OrderCreate`.
- Refresh the pack if **unreachable** (this call doubles as a **probe**: success flips `reachable` back) or the pack is older than 5 min.
- Then sync if reachable.

### `refreshPack()`
Fetch, set signal + `packFetchedAt`, write to IndexedDB. Errors swallowed so the old pack stays (offline is the normal reason for failure). `packFetchedAt` isn't set on failure, so it retries every tick.

### `sync()`: the core loop
1. `await loaded`.
2. **`_syncing` lock:** already syncing or unreachable → return. Several triggers (record, effect, interval, retry) can call it; this stops two loops sending together.
3. Needs a user with all 3 permissions.
4. `_syncing.set(true)`; `finally` always releases it.
5. Queue = `waiting` **and** `outletId === user.outletId`, **oldest first**. The server takes the outlet from the login token, so outlet A's sales wait until someone from A signs in.
6. `for ... of` + `await syncOne`: **one at a time, oldest first, stop on the first non-OK**:
   - the server hands out invoice numbers in arrival order, so the sequence matches the real order of sales
   - parallel sending could clash on invoice numbers and stock deduction
   - when the connection is down, one failed request stops the rest
   - a later sale never overtakes an earlier waiting one
7. `purgeOld()` at the end.

### `syncOne(sale)` → `true` = continue, `false` = stop
- Marks `syncing` in memory only (store still says `waiting`; that's why `load()` resets `syncing`).
- `Processing` (server still finishing a previous attempt with the same id) → save `waiting`, **stop**, check later.
- Success → `synced` + `invoiceNumber`, `serverTotal`, `mismatch`, `syncedAt`.
- Errors:
  - **Temporary** (network, 401, 403, 429, 5xx) → back to `waiting`, **queue stops**. The 403 message is kept.
  - **Permanent** (other 4xx: too old, unknown item, validation) → `failed` with message, **queue continues**, so one bad sale doesn't block the good ones.

### Helpers
- `load()`: reads pack and sales in parallel. Any sale stuck in `syncing` → `waiting` (page was closed mid-request; resending is safe thanks to `clientSaleId`).
- `purgeOld()`: deletes **only synced** sales older than 3 days (kept for reprinting). Waiting and failed are never deleted.
- `clearPack()`: resets the signal and `packFetchedAt`, removes the stored copy.
- `patch()` (memory only) / `save()` (**storage first, then signal**): the screen never shows anything that isn't safely stored.
- **`deviceId()`:** 4 random characters with no look-alikes (no I, O, 0, 1), in localStorage → receipt numbers like `OFF-K7Q2-0007`. Two tills that are both offline never print the same number. Random because browsers give no stable hardware id.
- **`nextProvisionalNumber()`:** read counter, +1, write, format `OFF-<device>-0001`.
- `toRequest()`: sends `deviceTotal` (for the mismatch check) and `cashReceived`. No outlet, no totals breakdown: the server takes the outlet from the token and recalculates totals.

---

## `features/orders/pos/offline-pos.ts`

The offline version of the POS: cash only, takeaway or walk-in dine-in, menu from the saved pack.

- State is all signals: `search`, `categoryId`, `cart`, `orderType`, `tableLabel`, `note`, `tendered`, `busy`, `error`, `printing`.
- `categories`: copied and sorted (the signal's array is never changed in place).
- `items`: a search searches the whole menu and ignores the category. Matches name, item code (lowercased) or Bengali name (no lowercasing: Bengali has no upper/lower case).
- **`totals` uses the same `offlineTotals()` as `record()`**, so the total shown is exactly the total saved.
- `change = tendered - total`. `canComplete`: not busy, non-empty cart, total exists, tendered ≥ total. `record()` checks again (two layers).
- `add(item)`: merges with an existing line of the same item **without a note** (lines with notes stay separate), capped at 100. Immutable updates.
- `changeQty`: removes lines at 0. `exact()`: sets tendered = total.
- `complete()`: `busy` stops a double tap creating two sales (each `record` makes a new UUID). On success clear the cart and print; on error show the message.
- `print(sale)`: sets `printing`, waits 50 ms, then `window.print()`. The delay gives Angular time to draw the receipt. **Gotcha:** on a slow device 50 ms might not be enough (blank receipt); `afterNextRender` would be more reliable.

---

## `core/time/business-time.ts`

- `BUSINESS_TIME_ZONE = 'Asia/Dhaka'`, `BUSINESS_DAY_START_HOUR = 4`.
- **Why a 04:00 cutoff:** restaurants trade past midnight. A sale at 01:30 belongs to the previous night's cash close. A midnight cutoff would split one trading night across two reports.
- `HAS_OFFSET` regex: does the string already end in `Z` or `+06:00` / `+0600`?
- **`parseUtc(value)`:** appends `Z` when missing. **Why:** .NET stores UTC but serialises without a suffix; JavaScript reads that as **local time**, shifting it by 6 hours in Dhaka. The regex keeps it safe if the API later sends `Z`.
  - **Never use it for reservation `ReserveTime`**: that is Dhaka wall-clock time and adding `Z` would shift it 6 hours.
- **`dhakaBusinessDate(at)`:** subtract 4 hours, then take the date in Dhaka. At 02:00 → 22:00 previous day → previous date. At 04:00 → 00:00 today.
- `formatInTimeZone` gives Dhaka dates even on a laptop set to another time zone. A named zone is more correct than a fixed +6.
- `formatDhaka(utc, pattern)`: `parseUtc` + Dhaka format.
- `BD_MOBILE`: `^(?:\+?88)?01[3-9]\d{8}$`, same rule as the API's `BdPatterns.MobilePhone`.
- `dhakaWallClock`, `splitWallClock`, `wallClockLabel`: reservation times as plain strings with **no** timezone conversion. `((h + 11) % 12) + 1` converts 24 h to 12 h.
- `addDays`: works at noon UTC (`T12:00:00Z`) so the date can't slip by a day.
- **Gotcha:** two time models in one file (UTC instants vs Dhaka wall-clock). Using the wrong helper gives a silent 6-hour error; only the comment guards it.

---

## Big picture of offline billing

**"Local-first for cash sales, server-authoritative for numbers."** The device saves the sale safely, prints a provisional receipt, then syncs it once (`clientSaleId`), in order, stopping on temporary errors and skipping permanent rejections. The server recalculates the money and issues the official invoice number.
