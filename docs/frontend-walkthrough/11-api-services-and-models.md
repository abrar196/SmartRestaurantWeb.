# 11: API services and data models (`core/api`, `core/auth/auth.models.ts`)

(`pos-api.service.ts` and `billing-api.service.ts` are in files 02 and 07.)

## Why the API layer looks like this

- **One service per backend area** (`AdminApiService`, `FinanceApiService`…), each `providedIn: 'root'`, `inject(HttpClient)`, URLs from `environment.apiBaseUrl` (`/api`, proxied in dev). No hard-coded hosts; the same build works anywhere.
- **Thin wrappers returning cold Observables.** Nothing is sent until someone subscribes. Pages/stores decide how to subscribe, poll (`createPoller`), combine (`forkJoin`) or retry. Services hold no state and do no caching.
- **Cross-cutting concerns live elsewhere:** auth header + one refresh-and-retry in `authInterceptor`; error shaping in `toApiError`. That's why the services have no `catchError`.
- **Mutations return the saved entity**, so callers replace or reload from the server's answer.

---

## `core/api/api.models.ts` (1228 lines)

**Organisation:** one flat file of sections headed `// ---------- Area (Backend/File.cs) ----------`, each naming the C# DTO it mirrors, so the TS can be compared with the API. Hand-written; the header says it should later be generated from Swagger.

**Runtime constants next to the types:** `WEEK_DAYS`, `EXPENSE_CATEGORIES`, `INGREDIENT_UNITS`, `WASTE_REASONS` (feed dropdowns, ordered for the UI).
**Exception:** guest-QR types live in `guest-api.service.ts`, not here.

### Union string types, not TypeScript enums
The header says "Enums travel as strings (JsonStringEnumConverter)". **Why unions:**
- The JSON already carries strings, so the type matches the wire exactly.
- Unions disappear at compile time (no runtime object) and work directly in `@switch`, comparisons and `Record<Status, …>` maps (a missing case = compile error).
- Some are deliberately open (`OutletType = string`, ledger `type | string`) so a new backend value doesn't break the UI.
- `[Flags]` enums travel as comma strings: `MenuSchedule.days = "Saturday, Friday"` or `"All"` (helpers `parseWeekDays` / `formatWeekDays` in `menu-api.service.ts`; the week starts on Saturday).

### Nullable conventions
- `T | null`: always sent, may be empty (`nameBn`, `closedAt`, `currentSessionId`).
- `field?:`: may be absent: create-only / update-only request fields (`itemCode?`, `isActive?`), or fields added later for compatibility (`GuestSession.deliveryApp?`, `Employee.homeOutletId?`).
- `OfflinePack.vatRate: number | null`: null = not configured → offline sales refused.

### Time and money
- Timestamps are ISO **strings** ("UTC without Z") → must go through `parseUtc`.
- `Reservation.reserveTime` is the opposite: **Dhaka wall-clock**, never parse as UTC.
- Business dates are `yyyy-MM-dd` strings.
- Money is a plain `number` (taka), formatted by `TakaPipe`.

### `PagedResult<T>`
`items, page, pageSize, totalCount, totalPages`. `fetchAllPages` (in `paging.ts`) walks all pages at 100.

### Domain map

| Area | Main types | Notes |
|---|---|---|
| Statuses | `OrderType`, `OrderSource` (incl. `OfflinePos`, `DeliveryApp`, `QrTable`), `OrderStatus`, `OrderLineStatus`, `TableStatus`, `GuestSessionStatus`, `TicketPriority` (`Normal`, `Rush`, `Vip`) | An order goes Draft → Served/Cancelled; a line can also be `Voided`. |
| Menu | `Menu` > `MenuCategory` > `MenuItem` | `isOrderableNow` / `unavailableReason` computed by the server (schedules, stock). `nameBn` = Bangla name. |
| Menu management | `MenuItemRequest`, `MenuCategoryRequest`, `MenuSchedule`, `WeekDay` | `itemCode` create-only; `isActive?` update-only (hide). |
| Floor | `Floor` > `FloorSection` > `RestaurantTable` | `currentSessionId`, `seatedSince` null unless occupied. |
| Guest session | `GuestSession`, `SessionTable`, `OpenSessionRequest` | **The hub**: orders, bills and tables hang off `guestSessionId`. `openBillId`; `deliveryApp?` marks an app order. |
| Orders | `CreateOrderRequest` > lines > modifiers; `Order` > `OrderLine` > `OrderModifier` | `idempotencyKey` per "Send order", reused on retry. `Order.subtotal` only: tax is applied at billing. Modifiers can be `isAllergy` or remove a recipe line. |
| Kitchen | `KitchenStation`, `KitchenTicket`, `KitchenTicketItem` | A ticket = one order split per station. `elapsedMinutes`, `isLate` computed by the server "so every screen agrees". |
| Alerts | `Alert`, `AlertType` (12, incl. `OfflineSaleMismatch`, `DeliveryPayoutMismatch`) | `refType` / `refId` point to the related record. |
| Billing | `Bill`, `BillLine`, `Payment`, `TakePaymentRequest`, `PaymentMethod` (10) | `Bill` is the full VAT-invoice snapshot (`invoiceNumber`, `bin`, rates, rounding, `balanceDue`). `cardLast4` only, **never the full card number**. |
| Reservations | `Reservation`, `ReservationRequest` | Customer allergy profile copied on so staff see it. |
| Customers | `Customer` | Phone stored normalised; `visitCount` server-counted. |
| Delivery apps | `DeliveryPlatform`, `DeliveryAppOrder`, `DeliveryPayout(Preview)` | `difference` = received − expected. |
| Finance | `Expense`, `CashClosePreview`, `DailyCashClose`, `CloseDayRequest` | `paidFromCashDrawer` reduces expected cash; `openingCash: null` = server uses the previous close; voided expenses kept. |
| Inventory | `Ingredient`, `StockLevel`, `StockTransaction`, `WasteRecord`, `IngredientUnit` (incl. `Hali`, `Dozen`, `Bunch`) | Ingredients are chain-wide, stock is per outlet. `quantityAvailable = onHand − reserved`. `unitLocked` once used. |
| Purchasing | `Supplier`, `PurchaseOrder`, `SupplierLedger` | `isCashMarketPurchase` = "kacha bazar" flow. |
| Recipes | `Recipe`, `BomLine` | Versioned; new version inactive until approved; quantities per one portion; `wastePercent` 0–90. |
| Reports | `SalesReport`, `ProfitLoss`, `FoodCostReport`, `VatReport`… | Read-only; row types are inline (not reusable by name). |
| Admin | `Employee`, `Role`, `AuditEntry`, `Setting`, `Holiday`, `Feature` | `Setting.effectiveFrom` = settings versioned by date. `Feature.status` = `Available` / `NotBuilt`. |
| Multi-outlet | `Outlet`, `OutletListItem`, `CreateOutletRequest` | `copySettingsFromCurrent`; `isCurrent`. |
| Offline POS | `OfflinePack`, `OfflineSaleRequest/Response` | `clientSaleId` = idempotency key; `deviceTotal` vs `serverTotal` → `mismatch`; `stockShortages`. |

**Gotchas:** hand-maintained (drift possible); `OfflineSaleRequest.orderType` is narrowed to `'Takeaway' | 'DineIn'`; orders/bills carry no `outletId` (outlet comes from the token).

---

## `core/auth/auth.models.ts`

Mirrors `AuthDtos.cs` (camelCase JSON).

| Type | Purpose |
|---|---|
| `LoginRequest` | `userName` (code or email), `password`, optional `mfaCode` (6 digits or recovery code), optional `outletId` (last used; API falls back to home) |
| `LoginResponse` | access `token`, `expiresAt`, user fields, `outlets[]`, `roleName`, `permissions: string[]`, `refreshToken` |
| `RefreshResponse` | new tokens + `outletId` (can change if access to the outlet was taken away) |
| `OutletOption` | `outletId`, `name`, `outletType`, `isHome`, `isActive` |
| `SwitchOutletRequest` | `outletId` + `refreshToken` |
| `Mfa*` | setup / enable / recovery codes; re-sends credentials (no session yet) |
| `CurrentUser` | "Not secret": kept in localStorage so a reload restores the UI. Optional outlet fields because users saved by older app versions lack them. |

### `Permission` is an object of string codes, not an enum
```ts
export const Permission = { MenuManage: 'menu.manage', ... } as const;
export type PermissionCode = (typeof Permission)[keyof typeof Permission];
```
- Call sites write `Permission.MenuManage` with autocomplete and exact literal types.
- The API sends `permissions: string[]`, so `permissions.includes(Permission.X)` needs no mapping.
- No TS enum = no runtime reverse-mapping object; a new backend code still arrives as a plain string.
- Rule (in the comment): **the UI uses these only to show/hide; the API checks every request.**

---

## Service reference

### `admin-api.service.ts`
Employees, roles, audit, current outlet, settings, holidays, features, outlets, password.

| Method | Verb | Path | Notes |
|---|---|---|---|
| `employees(q)` | GET | `/employees` | Paged |
| `createEmployee` / `updateEmployee` | POST / PUT | `/employees[/{id}]` | |
| `resetMfa` | POST | `/employees/{id}/mfa/reset` | |
| `setEmployeeOutlets` | PUT | `/employees/{id}/outlets` | Replaces extra outlets; needs `outlet.admin` |
| `features` / `setFeature` | GET / PUT | `/features[/{key}]` | |
| `outlets`, `outletById`, `createOutlet`, `updateOutletById` | GET/GET/POST/PUT | `/outlets…` | |
| `setOutletActive` | POST | `/outlets/{id}/activate` or `/deactivate` | |
| `outletSalesSummary` | GET | `/outlets/sales-summary` | Business dates |
| `roles`, `permissions`, `setRolePermissions` | GET/GET/PUT | `/roles…` | |
| `audit(q)` | GET | `/audit` | Paged |
| `outlet` / `updateOutlet` | GET / PUT | `/outlet` | Current outlet |
| `settings` / `updateSetting` | GET / PUT | `/settings` | `effectiveFrom` (null = now) |
| `holidays`, `outletHours`, create/update/delete | | `/holidays…` | |
| `changePassword` | POST | `/auth/change-password` | Ends every session |

### `customers-api.service.ts`
Chain-wide customers. `list(search, page, 30)`, `get`, `create`, `update`. `recentReservations(phone, 10)` makes **up to three** requests to `/reservations` because the API sorts oldest first (reads count → last page → page before → reverse).

### `delivery-apps-api.service.ts`
`status`, `platforms`, create/update platform, `openOrder` (returns a `GuestSession`), `pickedUp`, `orders` (paged), `previewPayout`, `recordPayout` (**no idempotency key**), `payouts` (unpaged), `summary`.

### `finance-api.service.ts`
All dates are Dhaka business dates. `listExpenses` (reads all pages with its own loop), `createExpense`, `voidExpense` (POST with reason, not DELETE), `preview`, `closeDay`, `getClose`, `listCloses` (**first 100 only**, `finance-api.service.ts:50`).

### `floor-api.service.ts`
Sections/tables CRUD, `setTableStatus` (only Available/Cleaning/OutOfService), `getTableQr` / `regenerateTableQr`, session `moveTable` / `addTable` / `assignWaiter` / `cancelSession`, `listEmployees` (active, first 100, for the waiter picker).

### `guest-api.service.ts`
The only anonymous API. `menu(token)`, `orders(token)`, `placeOrder(token, req)` (**`idempotencyKey` required**), `request(token, 'CallWaiter' | 'Bill')`. Token URL-encoded. **Guests send no price**; the server prices the order.

### `inventory-api.service.ts`
`listIngredients`, create/update, `listSuppliers` (lite picker), `listStock`, `adjust` (sends the **counted** quantity), `transactions` (first 50 only), `recordWaste`, `listWaste`.

### `menu-api.service.ts`
`getMenu`, `listAllItems` (incl. hidden; own paging loop), `listStations`, items/categories create/update (no delete: hide with `isActive`), schedules CRUD. Exports `parseWeekDays` / `formatWeekDays`.

### `offline-api.service.ts`
`pack` (menu + rates + `maxAgeHours`), `sync` (one sale; `clientSaleId` in the body makes retries safe), `list` (manager reconciliation, one page).

### `ops-api.service.ts`
Live screens. Stations CRUD, `listTickets(stationId?, statuses[])` (statuses as repeated params; not paged), `setTicketStatus`, `setItemStatus`, `setTicketPriority`, `listAlerts` (10 by default), `unreadAlertCount`, `markAlertsRead`, `salesReport`.

### `purchasing-api.service.ts`
Suppliers, `ensureKachaBazar` (find/create the cash-market supplier), `ledger`, `listOrders`, `listUnpaid`, `create` (Draft), `createCashMarket` (created + received + paid in one step), `markOrdered`, `cancel`, `receive` (quantity that arrived, optional actual cost), `closePartial`, `pay` (**has idempotency key**; wallet methods need a TrxID).

### `recipes-api.service.ts`
`versions(menuItemId)`, `create` (next version, inactive), `approve` (needs `recipe.approve`). No edit/delete: a change = new version, so cost history is kept.

### `reports-api.service.ts`
`sales`, `profitLoss`, `foodCost`, `vat`, `paymentMethods`, `cashiers`, `stockValuation`. A private generic `get<T>(path, from, to)` keeps each to one line. Range ≤ 366 days (API). No file downloads in this layer (CSV is built client-side in `report-utils.ts`).

### `reservations-api.service.ts`
`list` (first 100), `availableTables(reserveTimeDhaka, partySize, ignoreReservationId?)` (ignore id when editing so a booking doesn't block its own tables), `create`, `update`, `changeStatus` (reason for Cancelled/NoShow), `assignTables`, `seat` (POST `/sessions`).

---

## Cross-cutting weaknesses

1. **Duplicate endpoints:** `/kitchen/stations` (`menu-api.service.ts:40` + `ops-api.service.ts:25`), `/reports/sales` (`ops-api.service.ts:79` + `reports-api`), `/suppliers` (inventory + purchasing), `/employees` (admin + floor).
2. **Duplicated helpers:** three hand-written paging loops (finance, menu, customers) next to `fetchAllPages`; four copies of the "drop empty query params" helper.
3. **Silent truncation:** reservations (100), cash closes (100), alerts (10), stock transactions (50), offline list, delivery orders, floor employees (100).
4. **Loose types:** inline anonymous return types; `permissions: string[]`; `refund` returns `unknown`.
5. **Idempotency is inconsistent:** present for orders, payments, purchase payments, guest orders, refunds (but regenerated per call), offline sales. Missing for delivery payouts, PO receiving, stock adjust, waste, expenses, cash close.
6. **Business dates** are plain strings; nothing at type level distinguishes them.
