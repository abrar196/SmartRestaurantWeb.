# 05: Glossary (concepts in plain words)

## Angular

| Term | Meaning |
|---|---|
| **Standalone component** | A component that lists its own `imports`; no `NgModule` needed. |
| **signal** | A box holding a value. Read with `x()`, change with `.set(v)` / `.update(fn)`. Angular redraws only what reads it. |
| **asReadonly()** | A read-only view of a signal, so only the owner can change it. |
| **computed** | A read-only signal derived from others. Cached; recalculates only when an input changes. |
| **effect** | A function that re-runs whenever a signal it read changes. Used for side effects. |
| **untracked** | Runs code inside an effect without making the effect depend on the signals that code reads. |
| **inject()** | Gets a service from Angular's dependency injection. Works in field initializers, constructors, guards and interceptors. |
| **providedIn: 'root'** | One shared instance for the whole app. |
| **providers: [X] on a component** | A new X for each instance of that component, shared with its children, destroyed with it. |
| **InjectionToken** | A runtime key for something that isn't a class (e.g. an interface). With `factory`, Angular builds it automatically. |
| **DestroyRef** | "Run this when the owner is destroyed." Replaces `ngOnDestroy`. |
| **Lazy loading (`loadComponent`)** | The page's code is a separate file downloaded only on first visit. |
| **Guard** | A function that allows or blocks navigation. Returns `true`, `false` or a `UrlTree` (redirect). |
| **canActivate vs canMatch** | `canActivate` runs after the route is matched; `canMatch` runs during matching, so a failed check means the page's code is never downloaded. |
| **HttpInterceptorFn** | A function that sees every HTTP request and response; can add headers, retry, or react to errors. |
| **Structural directive** (`*x`) | Adds or removes HTML. Uses `TemplateRef` (the HTML, not drawn yet) and `ViewContainerRef` (where to put it). |
| **@if / @for** | Built-in template control flow; replaces `*ngIf` / `*ngFor`. |
| **APP initializer** | A function run before the first page shows; Angular waits for its Promise. |
| **Service worker (PWA)** | Background script that caches the app files so it loads fast and opens offline. |

## RxJS

| Term | Meaning |
|---|---|
| **Observable** | A lazy stream. An HTTP call sends nothing until someone subscribes; it emits once and completes. |
| **forkJoin** | Run several in parallel; emit once when all finish. One error fails all. |
| **switchMap** | When a value arrives, start another Observable from it (e.g. "create order, then submit it"). |
| **catchError** | Turn an error into a fallback value, or re-throw it. |
| **finalize** | Run code on complete, error or unsubscribe. |
| **tap** | A side effect that doesn't change the value. |
| **map** | Transform each value. |
| **shareReplay** | Make one real call and share its result with every subscriber, including late ones. |
| **expand** | Feed each result back in to produce the next request (used for paging). |
| **reduce** | Combine all values into one, emitted at the end. |
| **EMPTY / of()** | A stream that completes immediately with no value. |
| **firstValueFrom** | Turn an Observable into a Promise of its first value. |
| **throwError(() => err)** | A stream that fails immediately. |

## Browser

| Term | Meaning |
|---|---|
| **localStorage** | Small (~5 MB), synchronous, text-only storage. Survives reloads. |
| **IndexedDB** | Large, asynchronous, object storage with transactions. Survives reloads and power cuts. |
| **Transaction (IndexedDB)** | A group of reads/writes that either all succeed or none do. `oncomplete` = really saved. |
| **visibilitychange** | Event fired when the tab is hidden or shown. |
| **queueMicrotask** | Run a function right after the current code finishes, before anything else. |
| **crypto.randomUUID()** | A random unique id; used for idempotency keys and cart line ids. |
| **navigator.onLine** | Whether the device has a network link (not whether your server answers). |

## Project ideas

| Term | Meaning |
|---|---|
| **Idempotency key** | A unique id sent with a request so a retry returns the same result instead of creating a duplicate. |
| **Server is the source of truth** | After a change, reload from the server instead of patching data locally. |
| **Offline pack** | Menu, prices and tax rates saved on the device for selling offline. |
| **Provisional number** | `OFF-K7Q2-0007`: the receipt number printed offline; the server issues the official invoice number later. |
| **Business day (04:00 cutoff)** | A sale at 01:30 counts toward the previous day. |
| **Poisha** | 1 taka = 100 poisha; money is calculated in whole poisha to avoid decimal errors. |
