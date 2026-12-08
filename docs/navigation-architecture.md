# Sidebar navigation architecture

The sidebar is grouped by restaurant department. The config in
`src/app/layout/shell/nav-items.ts` is the only source for the sidebar, the top-bar page title and
the placeholder routes. **No route, page, API or permission was added, removed or renamed.** Only
labels, grouping and order changed.

## Old → new mapping

| Old group / label          | New group               | New label (caption)                           | Route             | Permissions (unchanged)                                 |
| -------------------------- | ----------------------- | --------------------------------------------- | ----------------- | ------------------------------------------------------- |
| General / Dashboard        | Overview                | Dashboard (Today at a glance)                 | /dashboard        | everyone signed in                                      |
| Front of house / Orders / POS | Front of house       | Orders (POS & order taking)                   | /orders           | OrderCreate                                             |
| Front of house / Floor & tables | Front of house     | Floor (Tables & seating)                      | /floor            | FloorManage, TableChangeStatus, SessionManage           |
| Front of house / Reservations | Front of house       | Reservations (Bookings & walk-ins)            | /reservations     | ReservationManage                                       |
| Front of house / Customers | Front of house          | Customers (Guests & history)                  | /customers        | CustomerManage                                          |
| Kitchen / Kitchen display  | Kitchen & menu          | Kitchen display (Live tickets)                | /kitchen          | KitchenWork, KitchenManage                              |
| Kitchen / Kitchen stations | Kitchen & menu          | Kitchen stations (Grill, bar, bakery…)        | /kitchen-stations | KitchenManage                                           |
| Kitchen / Menu             | Kitchen & menu          | Menu (Items, prices & availability)           | /menu             | MenuManage                                              |
| Kitchen / Recipes          | Kitchen & menu          | Recipes (Ingredients & costing)               | /recipes          | RecipeManage, RecipeApprove                             |
| Billing / Bills & payments | Sales & finance         | Bills (Payments & refunds)                    | /bills            | BillCreate, PaymentTake                                 |
| Billing / Delivery apps    | Sales & finance         | Delivery channels (Delivery apps)             | /delivery-apps    | SettingsManage, CashClose, CashCloseView, ReportView    |
| Billing / Offline sales    | Sales & finance         | Offline sales (Sales made without internet)   | /offline-sales    | BillCreate, ReportView                                  |
| Billing / Cash close       | Sales & finance         | Cash management (Cash close)                  | /cash-close       | CashClose, CashCloseView                                |
| Billing / Expenses         | Sales & finance         | Expenses (Running costs)                      | /expenses         | ExpenseManage                                           |
| Inventory / Stock          | Inventory & procurement | Stock (Levels & movements)                    | /stock            | StockView, StockAdjust                                  |
| Inventory / Ingredients    | Inventory & procurement | Ingredients (Items & units)                   | /ingredients      | IngredientManage                                        |
| Inventory / Purchasing     | Inventory & procurement | Purchasing (Suppliers & orders)               | /purchasing       | PurchasingManage                                        |
| Inventory / Waste          | Inventory & procurement | Waste (Spoiled & damaged stock)               | /waste            | WasteRecord                                             |
| Management / Employees     | Workforce               | Employees (Staff profiles)                    | /employees        | EmployeeManage                                          |
| Management / Attendance    | Workforce               | Attendance (Register & month sheet)           | /attendance       | AttendanceManage                                        |
| Management / Salaries      | Workforce               | Salaries (Pay rates & history)                | /salaries         | PayrollView                                             |
| Management / Payroll       | Workforce               | Payroll (Pay runs & payslips)                 | /payroll          | PayrollView                                             |
| General / Cleaning         | Operations              | Cleaning (Checklists & inspection)            | /cleaning         | CleaningLog, CleaningManage                             |
| Management / Reports       | Analytics               | Reports (Sales, cost & performance)           | /reports          | ReportView                                              |
| Management / Outlets       | Administration          | Outlets (Branches & setup)                    | /outlets          | OutletAdmin, OutletAll                                  |
| Management / Roles         | Administration          | Roles (Access & permissions)                  | /roles            | RoleManage                                              |
| Management / Audit log     | Administration          | Audit log (Who did what)                      | /audit            | AuditView                                               |
| Management / Settings      | Administration          | Settings (Restaurant & system)                | /settings         | SettingsManage, OutletManage, FeaturesManage            |

`/account` (profile menu) and `/forbidden` are not sidebar pages and stay as they were.

## Behaviour

- Each entry has its label on top and a short caption underneath. Combined names such as
  "Orders / POS" are split this way instead of sitting side by side on one line.
- Groups open and close from their header. The state is kept in `localStorage`
  (`srm.sidebar.closed`). Opening a page through a link, browser history or a typed URL opens its group.
- The current page is highlighted, and its group header is shown in gold.
- In the icon rail (desktop) every icon stays visible, groups are split by thin lines, and a tooltip
  shows the label. Under 900px the sidebar slides over the page and groups open and close as usual.
- Keyboard: group headers are buttons with `aria-expanded`/`aria-controls`. Closed groups are out of
  the tab order. The active link has `aria-current="page"`. Focus rings are visible.
- An entry is shown only if the user has one of its permissions. A group with no entries left is
  hidden. Routes are still protected by `permissionGuard` and the API.
- The outlet switcher stays in the top bar.

## Brief items not added (no existing feature)

| Brief item                | Why it is not in the sidebar                                              |
| ------------------------- | ------------------------------------------------------------------------ |
| Notifications             | No page exists. Alerts stay in the top-bar bell.                         |
| Daily tasks               | No feature exists.                                                       |
| "Attendance & Shifts"     | No shift scheduling exists, so the label stays "Attendance".             |
| "Payroll & Salaries" as one entry | Two separate pages exist, so they stay two entries in Workforce. Merging them needs approval. |
| Sub-menus (Stock → Transactions, Batches…) | Each module is one page with internal tabs. There are no child routes to nest yet. |

## Verification

- `ng build`: no errors or warnings.
- `ng test`: 114/114 pass. This includes `nav-items.spec.ts`, which checks that routes are unique,
  that every entry points to a real route and that route matching works on whole path segments.
- Not yet checked in a browser: desktop, tablet and phone layouts with a real login.
