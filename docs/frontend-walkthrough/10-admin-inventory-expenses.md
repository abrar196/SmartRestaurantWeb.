# 10: Employees, audit log, account, stock, waste, units, expenses

> Two corrections to common assumptions: `account-page.ts` has **no MFA screen** (only password change), and **no page resets another person's password** (only MFA reset; `employees-page.html:148` says so). There is no PIN anywhere.

Shared style on these pages: form fields are plain properties with `[(ngModel)]`, displayed data is signals/computeds. So validation (`formError()`, `valid()`) is a method run on each change detection, not a `computed`.

---

## `features/admin/employees-page.ts`

### Permission-driven load
```ts
forkJoin({
  employees: fetchAllPages(...),
  roles: hasPermission(RoleManage) ? api.roles().pipe(catchError(() => of([]))) : of([]),
  outlets: canGrantOutlets ? api.outlets().pipe(catchError(...)) : of([]),
})
```
- Staff, roles and outlets in parallel; `fetchAllPages` reads every page.
- **Why skip by permission:** a user with `employee.manage` but not `role.manage` / `outlet.admin` would get a 403; skipping + `catchError` keeps the page working.
- `roleOptions` falls back to the roles seen on existing staff when `/roles` isn't readable.
- **Gotcha:** failures are swallowed silently (no toast).

### Privilege-escalation guards
```ts
roleOptions: list.filter(r => iAmSuper() || !isSuperAdmin(r.name))
locked():  isSuperAdmin(e.roleName) && !iAmSuper()
canResetTwoStep(): !e.hasLogin || isSelf() -> false; else iAmSuper() || !usesTwoStep(e.roleName)
```
- A non-SuperAdmin can't pick the SuperAdmin role, edit a SuperAdmin, or reset MFA of SuperAdmin/Manager accounts. Nobody can change their own role or deactivate themselves.
- **Why:** otherwise a manager could promote themselves or take over the top account. The UI only hides; the API enforces the same rule.
- **Gotcha:** checks use role **name** strings; renaming the role breaks the UI guard.

### Multi-outlet access
```ts
grantableOutlets(): outlets.filter(o => o.outletId !== home && (o.isActive || form.otherOutletIds.includes(o.outletId)))
switchMap(saved => canGrantOutlets && changed ? api.setEmployeeOutlets(saved.employeeId, f.otherOutletIds) : of(saved))
```
- Home outlet is implicit (never a checkbox). Closed outlets show only if already ticked (access can be removed, not newly granted).
- **Why a separate API call:** granting outlets needs `outlet.admin`, a different permission from `employee.manage`. A manager who can edit staff mustn't widen access by sending extra fields. Only called when the set actually changed. Removing an outlet ends their sessions there (server).
- **Gotcha:** the two calls aren't atomic; if the second fails, the first is already saved.

### Validation and first password
- Phone optional, checked with `BD_MOBILE`; password ≥ 8 chars (real rules are the API's Identity rules).
- **Password generator:** `crypto.getRandomValues` (cryptographically secure, unlike `Math.random`); skips look-alikes `0/O/1/l` because it's handed over in person or read aloud.
- `copyPassword()` puts it on the clipboard; toast says "Give them the password in person".

### Save
- `if (!this.valid() || this.saving()) return;` + `finalize` = double-submit guard; button has `[loading]="saving()"`.
- On success the saved row replaces the local one (a local patch, not a full reload).
- **Mark as left:** unticking "Still working here" sets `isActive = false`: API blocks sign-in and ends sessions. Soft delete, so past orders stay linked.

### MFA reset
Two-click confirm ("Reset two-step" → "Cancel" / "Yes, reset") instead of a modal. For a lost phone: the person sets up the authenticator again at next sign-in. Recorded in the audit log.

### Helpers
`initials`, `hue` (hash of role name → one colour per role), `prettyPhone`, `nextCode()` (suggests the next `PREFIX-123`; API enforces uniqueness).

---

## `features/admin/audit-page.ts`

Read-only, filterable, live feed of who did what.

- **One `query` computed** from all filters. The action text box updates `appliedAction` after 400 ms (**debounce**: no request per keystroke); quick chips skip the debounce.
- **Reset-on-filter effect:**
  ```ts
  effect(() => { this.query(); untracked(() => { entries.set([]); pagesLoaded.set(1); seenMax = 0; poller.refresh(); }); });
  ```
  Any filter change clears and refetches from page 1. `untracked` stops the effect depending on what it writes (no loop).
- **Live head merge (every 15 s):** fetches page 1 only and merges **new** entries on top, keeping older pages the user loaded. **Why:** reloading everything would lose scroll position and "load more" pages.
- **Stale guard:** `if (q !== this.query()) return;`: the computed returns the same object until a filter changes, so `!==` means "filters changed".
- **"New" chip:** ids above `seenMax` (not from the first load) are highlighted.
- **Group by day:** `new Date(`${e.createdAt}Z`)` + `timeZone: 'Asia/Dhaka'` (adds `Z` because the API sends UTC without it).
- **`auditChanges`** (`admin-rules.ts`): parses before/after JSON and lists only **changed fields**; invalid JSON falls back to raw text so an odd old row can't crash the page.
- **`actionTone`:** regex colours rows: danger (`void|cancel|delete|refund|reset|…`), money (`payment|discount|cash|expense|setting`), security (`login|password|mfa|role|employee`).
- **Gotchas:** headings use the calendar day, not the 04:00 business day; only page 1 is polled; CSV export contains only loaded rows (and raw JSON).

---

## `features/admin/account-page.ts`

Change your own password, nothing else.
- **Strength hint** (< 8 = weak; ≥ 12 chars and ≥ 3 kinds = strong). Only a hint: the API's Identity rules decide. A client meter copying them exactly would drift.
- `valid()`: current filled, new ≥ 8, confirmation matches, new ≠ current.
- **On success → `auth.logout()`.** The server ends every session for this employee (all devices); the UI mirrors it so old refresh tokens are dead and the user proves the new password works.
- Double-submit guard + `finalize`.

---

## `features/inventory/units.ts`

- **Why units matter:** Bangladeshi kitchens buy and count in mixed units: kg, litre, dozen, **hali** (4 pieces), bunch (আঁটি), packet. A quantity means nothing without its unit.
- **No conversion here.** It formats and labels: `SHORT`, `UNIT_LABEL`, `unitDecimals` (how many decimals the input accepts), `formatQty` (rounds to 3 decimals to hide float noise like `0.30000000000000004`, `en-IN` grouping), `stockFill` (progress bar: 100% = twice the reorder level).
- Unit conversion (e.g. grams in a recipe vs kg in stock) is done by the server (`UnitConverter`; the purchasing page mirrors its families).
- **Gotcha:** the comment says "Whole-count units take whole numbers" but `unitDecimals` returns **2** for them (`units.ts:17–20`), so 1.25 pieces can be entered.

## `features/inventory/stock-page.ts`

Live stock levels for the current outlet, count dialog, movement history.
- **Polling every 30 s with change flash:** a plain `Map` remembers last quantities; changed rows flash. **Why:** stock moves as orders are paid; a quiet change in a table is easy to miss. No flash on first load.
- **Health:** `quantityAvailable <= 0` → out; `isLow` → low; else ok. Problems sorted to the top; tiles act as filters.
- **Why `quantityAvailable`, not `quantityOnHand`:** available = on hand − reserved for open orders. On-hand would look healthy for stock already promised to the kitchen.
- **Count adjustment:**
  ```ts
  adjustError(): !counted -> 'Enter what you counted'; counted < quantityReserved -> 'At least X is reserved'; !reason.trim() -> 'Give a reason'
  api.adjust(ingredientId, counted, reason.trim())
  ```
  - **Why send the count, not a delta:** staff know "I counted 12 kg", not "subtract 0.7". The absolute count stays correct even if an order used stock a second earlier; a delta would be wrong in that race. `diff()` only previews.
  - **Why the reserved check:** on-hand below reserved would make available negative and break fulfilment.
  - **Why a mandatory reason:** a manual change is the easiest way to hide theft or sloppy entry; each adjustment is a stock transaction with its reason (accountability). Quick-reason chips make it cheap so people don't type "x".
  - `finalize` → busy off + `poller.refresh()` (server is the source of truth).
  - **Gotcha:** no warning for a huge change (typing 1000 instead of 100).
- **History:** guard ignores a slow response for a previously selected ingredient.

## `features/inventory/waste-page.ts`

Record waste quickly and see what it cost.

**Why waste is separate from a stock adjustment:**
- Separate endpoint (`POST /waste`), separate permission (`WasteRecord` vs `StockAdjust`), a **fixed reason list** (spoiled, expired, staff meal, complimentary…) and a server-computed `costAmount`.
- An adjustment sets an absolute count with free text. Waste is a named loss of a quantity, and keeping it typed allows "cost by reason" and "top items" reports. Staff meal / complimentary don't pollute spoilage numbers.
- Cooks only need `waste.record`, not the more powerful `stock.adjust`. A user without `stock.view` can record but not see totals.

**Blocks:**
- **Item source by permission:** with `stock.view` → stock levels (with available quantity); without → plain active ingredients (`available: null`). Keeps the form usable for a cook.
- **Form rule:** can't waste more than available, but only when available is known (server must reject otherwise).
- After saving, the **reason is kept** for repeated entries; item, quantity, notes cleared (speed for a busy kitchen; risk of reusing the wrong reason).
- **Cost is computed by the server.** The page only sums `costAmount`, so no rounding drift from client maths.
- **Gotcha:** toast uses `toLocaleString('en-IN') + ' BDT'` instead of `TakaPipe` (line 153).

---

## `features/finance/expenses-page.ts`

Quick-entry expense log, filters, totals by category, void-with-reason.

### How expenses feed the cash close
```ts
paidFromCashDrawer: f.paymentMethod === 'Cash' && f.paidFromCashDrawer
```
- Each expense says whether the money came out of the till ("till" tag; tooltip "reduces expected cash").
- **Backend:** `DailyCloseService.cs:177` sums expenses where `ExpenseDate == date && !IsVoided && PaidFromCashDrawer`; that is subtracted from expected cash at close. `ExpenseService` rejects the drawer flag with a non-cash method.
- **Why:** if a petty-cash purchase isn't recorded as a drawer expense, the till comes up short and the cashier looks like a thief. A bKash or card payment never touched the drawer, so it mustn't reduce expected cash.
- Voided expenses are excluded from both page totals and the server close (voiding puts the expectation back).

### Payment method and drawer toggle
`onMethodChange`: non-cash → drawer flag forced off and the toggle disabled. `add()` re-checks (safety net). Mirrors the server rule so an impossible combination can't be sent.

### Filters, loading, stale guard
```ts
effect(() => { from(); to(); categoryFilter(); includeVoided(); untracked(() => { loaded.set(false); poller.refresh(); }); });
load(): key = `${from}|${to}|...`; tap: if (key !== currentKey) return;
```
Any filter change refetches; a response for an old filter is discarded by comparing a string key. Totals (`total`, `fromDrawer`, `byCategory`) are computed from the loaded list, so they match what's on screen. `dayHeading` uses `T12:00:00Z` + UTC formatting (no day shift).

### Add
- Busy guard + `finalize` (refresh). Keeps category/method/date for fast repeated entry; if the new expense's date is outside the range, jumps to today. Future dates rejected.
- **Gotcha:** **no idempotency key**: a network drop after the server saved → retry → duplicate expense, which would also reduce expected cash twice.

### Void with reason
No delete. Void keeps the row (`isVoided`, `voidReason`, ≥ 3 chars), shown with "Show voided". **Why:** money records must never vanish silently; the audit trail stays and the cash close recalculates cleanly. Only `expense.void` sees the button (API enforces).
