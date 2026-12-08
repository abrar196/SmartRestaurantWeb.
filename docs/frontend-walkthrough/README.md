# Frontend code walkthrough (study notes)

Notes for understanding the Angular frontend (`SmartRestaurantWeb`): **what** each piece does and **why** it is written that way.
Nothing in the code was changed to produce these notes.

## Files in this folder

| File | Contents |
|---|---|
| [00-overview.md](00-overview.md) | Tech stack, folder structure, startup, routing, the big picture, why each library is used |
| [01-startup-and-auth.md](01-startup-and-auth.md) | `app.config.ts`, `app.routes.ts`, `auth.service.ts`, `auth.interceptor.ts`, `network.ts`, `auth.guards.ts`, `has-permission.directive.ts` |
| [02-api-and-pos.md](02-api-and-pos.md) | `pos-api.service.ts`, `paging.ts`, `api-error.ts`, `pos.ts`, `pos.store.ts`, `pos-ticket.ts` |
| [03-live-offline-time.md](03-live-offline-time.md) | `poller.ts`, `connectivity.ts`, `offline-store.ts`, `offline-bill.ts`, `offline.service.ts`, `offline-pos.ts`, `business-time.ts` |
| [04-weak-points.md](04-weak-points.md) | Weak points and gotchas found while reading (to know, not urgent) |
| [05-glossary.md](05-glossary.md) | Angular / RxJS / browser concepts in plain words |
| [06-layout-and-shared.md](06-layout-and-shared.md) | Shell (sidebar, outlet switcher, alerts), `nav-items.ts`, `shared/ui` wrappers, pipes, charts, clock / sound services, offline indicator |
| [07-billing-and-kitchen.md](07-billing-and-kitchen.md) | Billing store and page, billing API, offline sales, delivery apps, kitchen display, stations, cash count and cash close |
| [08-guest-floor-admin-pages.md](08-guest-floor-admin-pages.md) | Guest QR ordering + i18n, floor map, table QR, login / MFA, admin rules, outlets, roles, settings, and the common CRUD page pattern (menu, ingredients, purchasing, recipes, reports, dashboard) |
| [09-pos-parts-customers-reservations.md](09-pos-parts-customers-reservations.md) | `pos-menu`, `pos-tables`, offline receipt and sales list, customers, reservations (Dhaka wall-clock time), placeholder, root `app.ts` |
| [10-admin-inventory-expenses.md](10-admin-inventory-expenses.md) | Employees (role guards, outlet access, MFA reset), audit log, own account, units, stock counts, waste, expenses and the cash drawer |
| [11-api-services-and-models.md](11-api-services-and-models.md) | `api.models.ts` by domain, `auth.models.ts` and `Permission`, and every API service with its endpoints |

## Suggested reading order (in the code)

1. `src/app/app.config.ts` → `src/app/app.routes.ts`
2. `core/auth/auth.service.ts` → `core/http/auth.interceptor.ts` → `core/auth/auth.guards.ts`
3. `core/api/pos-api.service.ts` + `core/api/api.models.ts`
4. `features/orders/pos/pos.ts` → `pos.store.ts` → `pos-ticket.ts` (one full feature, start to finish)
5. `core/live/poller.ts`
6. `core/offline/*` (the hardest part, best left until last)

All paths are relative to `src/app/` unless written otherwise. Line numbers were correct on 2026-12-07 (branch `feat/multi-outlet`) and may move as the code changes.
