# 06: Layout, shared UI, pipes, charts and live services

## Angular concepts used here

- **`input()`**: signal-based `@Input`, read-only inside the component. `input.required()` = parent must supply it.
- **`output()`**: typed event emitter (replaces `@Output` + `EventEmitter`).
- **`host: {...}`**: bindings/classes on the component's own element (no `@HostBinding` needed).
- **`toSignal(obs, { initialValue })`**: turns an Observable into a signal.
- **ControlValueAccessor (CVA)**: lets a custom component work with `ngModel` / `formControlName`. Angular calls:
  - `writeValue(v)`: model changed → update the view
  - `registerOnChange(fn)`: call `fn` when the user changes the value
  - `registerOnTouched(fn)`: call `fn` on blur
  - `setDisabledState(d)`: form disabled/enabled the control
  - Registered with `{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => X), multi: true }`. `forwardRef` because the class is used inside its own decorator before it is defined.
- **Pure pipe** (the default): re-runs only when its input changes. Cheap and safe when the output depends only on the input.
- **`Intl.NumberFormat('en-IN', …)`**: the browser's built-in number formatter. `en-IN` groups as lakh/crore (`1,25,000`), which is how Bangladeshi users read numbers.

---

## `layout/shell/shell.ts` + `shell.html`

The frame around every signed-in page: sidebar, top bar, `<router-outlet />`.

### Outlet switcher (multi-outlet)
```ts
readonly canAdminOutlets = this.auth.hasPermission(Permission.OutletAdmin);
readonly outlets = computed(() => this.user()?.outlets ?? []);
readonly canSwitchOutlet = computed(() => this.outlets().length > 1 || this.canAdminOutlets);
```
- `outletName` falls back: `user.outletName` → the matching entry in `outlets` → `"Outlet N"`, so the chip is never blank.
- `canSwitchOutlet`: more than one outlet, **or** an outlet admin (who must still see "Manage outlets").
- Template shows an interactive chip, a static chip, or nothing.

```ts
switchOutlet(outletId) {
  if (outletId === this.user()?.outletId || this.switching()) return;
  this.switching.set(true);
  this.auth.switchOutlet(outletId).subscribe({
    next: () => window.location.reload(),
    error: (e) => { this.switching.set(false); this.toast.add({...}) },
  });
}
```
- **Why a full reload:** page stores, pollers, caches all hold one outlet's data. Resetting each by hand is easy to get wrong, and a leak would show outlet A's orders under outlet B's name. For a money app, a one-second reload is safer.
- `switching()` disables the chip (no double click). Clicking the current outlet does nothing.
- **Gotcha:** the reload throws away unsaved page state (e.g. a half-built POS cart) with no warning.

### Sidebar state
- Wide sidebar vs slim icon rail, saved in localStorage (`srm.sidebar`).
- Under 900px the same button opens a slide-over (not saved).
- **Gotcha:** the JS breakpoint (900px) must match the SCSS media query by hand.

### Permission-filtered nav
```ts
readonly groups = computed(() => {
  this.user();   // dependency only
  return NAV_GROUPS.map(g => ({...g, items: g.items.filter(i => this.auth.hasAnyPermission(i.permissions))}))
                   .filter(g => g.items.length > 0);
});
```
- Hides links the user can't use; removes empty groups (no orphan headings).
- `this.user();` makes the dependency obvious so the list updates when the user changes.
- **This only hides links.** The API enforces permissions.

### Page title from the URL
```ts
private readonly url = toSignal(router.events.pipe(filter(NavigationEnd), map(e => e.urlAfterRedirects), tap(() => mobileOpen.set(false))), { initialValue: router.url });
```
- `initialValue` because the router emits nothing until the next navigation.
- The `tap` closes the mobile drawer after each navigation.
- Matching uses `route + '/'`, so `/kitchen-stations` doesn't match `/kitchen`.
- **Gotcha:** pages not in `NAV_GROUPS` (e.g. `/account`) get an empty title.

### Alerts bell
- `createPoller(..., 30_000)`: `forkJoin({count, list})` every 30 s.
- Chime only when the unread count **rises** and there has already been one successful fetch (no chime on first load).
- `markAllRead()` uses `of(undefined)` when nothing to mark, so one `.subscribe(() => refresh())` covers both cases.
- **Gotchas:** `alerts` / `unread` are public writable signals. `canSeeAlerts` and other permission flags are computed once (role changes need a reload). No error handler in `markAllRead`.

### Template notes
- `@for ... track` gives stable DOM identity; `@empty` for "All clear".
- `routerLinkActive="active"` highlights the current page.
- `[matTooltip]="expanded() ? '' : item.label"`: tooltip only in rail mode.
- `(click)="$event.stopPropagation()"` in the alerts panel so "Mark all read" doesn't close the menu.
- `<mat-menu>` renders in a CDK overlay, so where its markup sits doesn't matter.
- Clock reads `clock.dhakaTime()` / `clock.dhakaDate()`.

### `shell.scss` (summary)
CSS grid with named areas (`side`, `top`, `content`). `.rail` narrows the sidebar. `.scrim` + `.mobile-open` = slide-over ≤ 900px. Media queries at 900px and 560px.

---

## `layout/shell/nav-items.ts`

Plain data: `NavItem { label, icon, route, permissions[] }` and `NAV_GROUPS`. `permissions` = ANY of these; empty = everyone signed in.

- **Why data, not template markup:** one source feeds the sidebar, the page title and the placeholder routes, so they can't drift apart. Adding a page = one line.
- **Gotcha:** nav permissions and route-guard permissions are duplicated by hand.
- Stale comment at line 16 ("Routes other than the dashboard are placeholders").

---

## `shared/ui/*`: why wrap Angular Material

1. **One place to restyle.** Material's tokens are mapped once to the app's `severity`, `size`, `--app-*` tokens. Pages stay free of Material internals.
2. **Smaller, stable API.** `<app-button label=".." severity="danger" [loading]="saving()">`. Material has no `loading`; the wrapper adds it. When Material changes, only the wrapper changes.
3. **Forms compatibility.** `AppSelect`, `AppNumber`, `AppPassword` implement CVA so they work with `ngModel`.
4. **Convention.** All UI goes through `shared/ui`: one choke point for design tokens and accessibility defaults.

The API shape (`optionLabel`, `showClear`, `styleClass`, `rounded`) mimics PrimeNG; the app was probably migrated from it.

### `index.ts`
Barrel file: pages import `AppButton, ToastService` from `shared/ui`. `ToastView` is not exported (internal).

### `button.ts` (`app-button`)
- Inner element is a real `<button>`, so `type`, `disabled`, `aria-*` go there.
- Labelled `[matButton]` vs round `matIconButton` when no label.
- `computed`s build appearance, classes (`v-*`, `sev-*`, `size-*`) and a spinner icon when `loading()`.
- **`[disabled]="disabled() || loading()"`** blocks double submit while a request runs.
- Severity via CSS custom properties: `.sev-danger { --sev: #dc2626 }` mapped onto Material tokens (no style block per severity).
- Output is named **`clicked`**, not `click`, so the native click on the host doesn't also fire. Always use `(clicked)`.
- **Gotchas:** hard-coded hex colours; `rounded` accepted but ignored; icon-only buttons need `ariaLabel` or they have no accessible name.

### `input.ts` (`appInput`)
A **directive** on `input[appInput], textarea[appInput]` adding class `app-input`. **Why a directive:** the native `<input>` stays, so `ngModel`, `id`, `<label for>` and `type` work unchanged. Styling lives in global `styles.scss`.

### `dialog.ts` (`app-dialog`)
- Uses the native **`<dialog>`** element. `showModal()` gives focus trap, top-layer rendering, backdrop and inert background for free.
- **Why not MatDialog:** the dialog stays inside the page's DOM so page styles apply, and it's declarative (`[visible]`) instead of imperative.
- An `effect()` reads `visible()` and calls `showModal()` / `close()` (guarded with `!el.open`).
- jsdom fallback sets the `open` attribute (tests have no `showModal`).
- **Esc:** `(cancel)` calls `preventDefault` and emits `visibleChange(false)`. The page decides whether to close (e.g. refuse while saving). `[(visible)]` works.
- Footer via `contentChild<TemplateRef>('footer')` + `ngTemplateOutlet`, because `<ng-content>` can't be conditional.
- `ViewEncapsulation.None` + `display: contents`; `html:has(dialog.app-dialog[open]) { overflow: hidden }` locks page scroll.
- `position="right"` = side drawer.
- **Gotcha:** no click-outside-to-close.

### `number-input.ts` (`app-number`), the most complex
- **`type="text"`, not `type="number"`:** `type=number` can't show grouping (`1,25,000`) and behaves badly with spinner arrows.
- **Focus vs blur:** while focused it shows the raw number / what the user typed (`draft`), so typing is never fought. On blur it formats with `Intl.NumberFormat('en-IN')`. Currency mode: 2 decimals and `৳`.
- `grouped` is a computed formatter: built once per option change, not per keystroke.
- `onInput`: only calls `onChange` when `parse()` returns a real number or null. Half-typed `-` or `12.` return `undefined` and are not sent.
- `onBlur`: round + clamp to min/max.
- `stepBy`: arrow keys and +/- buttons.
- `parse`: strips `৳`, commas, spaces and the suffix.
- **Gotchas:**
  - `round()` = `Math.round(v * 10**d) / 10**d`: the classic float problem (`1.005` → `1`).
  - `const allowNeg = (this.min() ?? -1) < 0;` (line 169): with no `min` set, **negatives are allowed**. Surprising for quantity fields.
  - Changing `min`/`max` doesn't re-clamp until blur/step.

### `password.ts` (`app-password`)
CVA around `<input appInput>` + show/hide eye button (`shown` signal flips `type`). `autocomplete` defaults to `current-password`. Eye button has `aria-pressed` and a changing label.

### `select.ts` (`app-select`)
- Generic CVA over `mat-select`. Options mapped with `optionLabel` / `optionValue` / `optionDisabled` (dotted paths via `read()`), PrimeNG style.
- Custom search box in the panel; `(keydown)="$event.stopPropagation()"` stops mat-select type-ahead from eating spaces. Search cleared on close.
- `showClear` adds a null option + clear button. `loading` shows a spinner.
- **Gotchas:** the "none" option only appears if a placeholder is set. Objects as values (no `optionValue`) use reference equality, so after a reload the selection can look empty.

### `bits.ts` (`app-tag`, `app-message`, `app-skeleton`)
- Host class via `host: { '[class]': "'app-tag sev-' + severity()" }`; colours from CSS vars overridden by `:host(.sev-*)`.
- `app-message` has `role="status"` (errors might deserve `role="alert"`).
- `app-skeleton`: animated loading placeholder, `aria-hidden`.

### `toast.service.ts`
- `ToastService.add({ severity, summary, detail, life })` → `MatSnackBar` with a custom `ToastView` (data via `MAT_SNACK_BAR_DATA`).
- **Why a service:** any component or error handler can call it without a `<toast>` element in the page.
- `politeness: severity === 'error' ? 'assertive' : 'polite'`: errors interrupt screen readers.
- Default life 3000 ms.
- **Gotcha:** Material shows one snack bar at a time, so two quick toasts can hide the first.

---

## `shared/pipes`

### `taka.pipe.ts`
```ts
const formatter = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
transform(value) { if (value == null || Number.isNaN(value)) return ''; return `৳${formatter.format(value)}`; }
```
- `{{ total | taka }}` → `৳1,25,000.00`. One display rule for money everywhere.
- **Pure:** re-runs only when the number changes, not on every change-detection pass.
- **Formatter created once at module level:** building `Intl.NumberFormat` is costly; per call in a list of hundreds of rows would be slow.
- Returns `''` for null/NaN (hides missing data instead of a misleading zero).
- **Gotcha:** negatives show as `৳-100.00`. Display only: money maths is done elsewhere.

### `dhaka.pipe.ts`
```ts
transform(value, pattern = 'dd MMM, h:mm a') { return value ? formatDhaka(value, pattern) : ''; }
```
- `{{ order.createdAt | dhaka: 'h:mm a' }}`: UTC from the API → Dhaka time (uses `parseUtc` + `formatInTimeZone`).
- **Not for reservation `ReserveTime`** (already Dhaka wall-clock; would shift 6 hours).
- **Gotcha:** default pattern has no year, unlike `formatDhaka`'s own default.

---

## `shared/components`

### `bar-chart.ts` (`app-bar-chart`)
- Hand-made with HTML/CSS: bars are `<button>`s with percentage height. **Why no chart library:** bundle size; one simple chart is enough; follows the design tokens; keyboard accessible.
- `niceMax(v)` rounds the axis top up to 1, 2, 2.5 or 5 × 10ⁿ for clean labels. `v <= 0` → 1 (no divide by zero).
- `labelEvery` keeps ~10 x-axis labels; hidden labels use `visibility: hidden` so columns still line up.
- One hover signal, set by mouse and focus (keyboard accessible). Tooltip flips left past 70% width.
- `role="img"` + `aria-label`; each bar has its own aria-label.
- `track d.key` keeps DOM stable so `transition: height 0.5s` animates between data sets.
- **Gotchas:** hard-coded colours; negative values not supported; fixed 64px gutter may overflow for very large amounts.

### `count-up.ts` (`app-count-up`)
- Animates a KPI number from old to new over 700 ms (ease-out cubic `1 - (1 - p)^3`, `requestAnimationFrame`).
- **Why:** when the dashboard refreshes, rolling numbers are easier to notice than jumping ones.
- `effect()` reads `value()`/`format()`, then calls `animate` inside `untracked(...)` so reading `shown()` doesn't re-trigger the effect (loop).
- `cancelAnimationFrame` before a new animation (no two animations fighting). Continues from the mid-animation value.
- Tiny changes (< 1) snap.
- **Gotchas:** rounds to **whole taka** (headline KPI only; use `TakaPipe` for exact amounts). No `prefers-reduced-motion`. No cleanup on destroy.

### `live-indicator.ts` (`app-live-indicator`)
- Pulsing badge "Live · 4s ago"; clicking it emits `refresh`.
- Inputs `status` (`LiveStatus` from `poller.ts`) and `lastUpdated`.
- `clock.ago(lastUpdated())` reads `clock.now()`, so "4s ago" updates every second **without this component owning a timer**.
- Pulse = CSS `::after` ring; colour via `currentColor`.

---

## `core/live/clock.service.ts`
```ts
@Injectable({ providedIn: 'root' })
export class ClockService {
  readonly now = signal(Date.now());
  readonly dhakaTime = computed(() => formatDhaka(new Date(this.now()), 'hh:mm:ss a'));
  constructor() { setInterval(() => this.now.set(Date.now()), 1000); }
```
- **One app-wide one-second tick.**
- **Why a service, not `setInterval` per component:**
  - 40 kitchen tickets = 1 timer instead of 40.
  - All timers tick in sync (two tickets can't show different elapsed times).
  - No per-component intervals to forget to clear (no leaks).
  - Easy to fake in tests.
- `dhakaTime`, `dhakaDate`, `businessDate` (04:00 cutoff) are computeds from `now`.
- `ago(ts)`: "just now", "12s ago", "3m ago". `minutesSince(iso)` / `elapsed(iso)` parse UTC with `parseUtc` (kitchen delays).
- **Gotchas:** the interval is never cleared (fine for a root singleton). Uses the device clock, so a wrong device clock gives wrong timers. Browsers throttle timers in hidden tabs.

## `core/live/sound.service.ts`
- Chimes made with the **Web Audio API** (oscillators + gain envelopes). **No audio files:** no assets, no load delay, no licence.
- `enabled` signal saved under `srm.sound`; on unless turned off.
- `chime('new' | 'ok' | 'warn')`: `new` 660→880 Hz (new ticket), `ok` 880→1175 Hz (order ready), `warn` 330→262 Hz (alert).
- `tone()`: exponential ramp up and down to avoid a click/pop (ramps can't start at exactly 0, hence 0.0001).
- `this.ctx ??= new AudioContext()`: created lazily on the first chime.
- **Why sound needs user interaction:** browsers block audio until the user has interacted with the page (anti-autoplay). Without a click the `AudioContext` is `suspended` and silent. `toggle()` is called from a click, so turning sound on also unlocks audio.
- **Gotchas:** no `ctx.resume()` call, so a context created before any click may stay silent. **A kitchen tablet that is never clicked stays silent**, and the UI still says "Sound on". No throttle when many chimes arrive at once.

## `core/brand.ts`
`const BRAND = {...} as const`: name, tagline, motto, logo path. `as const` = literal types + readonly. One file to rebrand (sign-in page, sidebar, printed bills). Same brand for every outlet.

## `core/offline/offline-indicator.ts` (`app-offline-indicator`)
- Top-bar pill, **hidden when all is well** (`state` computed returns `null`).
- Priority:
  1. Unreachable → red "Offline" (+ "· N saved"); tooltip says the POS keeps selling cash.
  2. Waiting → "Syncing N" with spinning icon.
  3. Failed → "N offline sale(s) need a manager".
- Links to `/orders`. Under 700px only the icon shows.
- **Gotcha:** failed sales are hidden from the pill while another sale is syncing (`waiting` is checked first, lines 50–51).
