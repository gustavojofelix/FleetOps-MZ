# FleetOps MZ — frontend conventions

Read this before adding or changing a feature. **`src/app/features/vehicles/` is the reference
implementation** (list page, detail page with tabs, drawer form, status dialog, facade). Copy its
patterns rather than inventing new ones.

## Angular rules

- Angular 21, standalone components, zoneless, signals. `ChangeDetectionStrategy.OnPush` everywhere.
- Every component has separate `.ts`, `.html` and (when it needs styles) `.scss` files. No inline
  templates, no inline `styles`, no `style="…"` attributes (dynamic `[style.x]` bindings for data-driven
  values such as chart colours are fine).
- Class names have **no `Component` suffix**: `TripsPage`, `TripDetailPage`, `TripForm`.
- Use `input()`, `output()`, `model()`, `computed()`, `linkedSignal()`, `inject()`; control flow `@if/@for/@switch`.
- Route params and query params are bound to inputs (`withComponentInputBinding`):
  `readonly id = input.required<string>()`, `readonly status = input<string | undefined>()`.
- Reactive Forms (`NonNullableFormBuilder`) for data entry, with `<app-field-error [control]="…">`.
- No `any` (use `$any($event.target).value` only for DOM events in templates).
- Business calculations live in `core/domain/*` (pure, unit-tested) or a feature facade — never in templates.

## Folder layout

```
src/app/
  core/
    models/            typed domain models + enum arrays (VEHICLE_STATUSES, …)
    data-access/       repository contracts (repositories.ts), query helpers, createQuery()
    backend/           provideBackend() and backend-neutral contracts (AuthSession, FileStorage)
    supabase/          Supabase client, auth, guards, repositories (SupabaseCollection base)
    services/          EntityDirectory, TripLookup, TripMargins, TripWorkflowService, NotificationCenterService,
                       PermissionService, SubscriptionService, ErrorLogService, ClockService
    domain/            profitability, fuel analysis, trip rules, expiry & maintenance status, places
    formatting/        Intl formatters, currency (rates per company and day), FormatService, pipes
    i18n/              TranslationService, `t` pipe, resources/<lang>/<feature>.ts
    state/             preferences, theme, company settings
  shared/
    ui/                reusable components (see below)
    utils/             list-state, csv, form-utils, period
  layout/              shell, sidebar, topbar, global search
  features/<feature>/  <feature>.routes.ts (default export) + pages/components/facade
```

## Data access

- Inject the **abstract repository** (`VehicleRepository`, `TripRepository`, …) — never the Supabase class,
  never JSON imports in components.
- Paged lists: `createQuery(() => ({ …filters, version: repo.changes() }), (q) => repo.list(q))`.
  `query.initialLoading()` → skeleton, `query.error()` → error state with retry, `query.loading()` → `.is-refreshing`.
- Master data lookups: `EntityDirectory` (vehicles, drivers, trailers, customers, users and routes as
  signals; `plate()`, `driverName()`, `customerName()`, `routeLabel()`, `entityLabel()`, `entityLink()`).
  It does not hold trips, costs or documents: ask the repository for the rows the page shows
  (filters, `ids`, `count()`), and use `TripLookup` for trip references in lists.
- Totals and derived figures come from the database through `AnalyticsRepository`
  (`tripProfitability()`, `fuelAnalysis()`, `dashboard()`, `customerMetrics()`). Never load a whole
  collection to add it up in the browser.
- Errors: `inject(ErrorLogService).report(error, 'feature.action')` where a failure is handled with a
  message; never `console.error`. Uncaught errors are reported by the application's `ErrorHandler`.
- Read-only companies: `PermissionService.can()` already denies the write permissions when the
  subscription has ended, so `*appCan` hides the actions. Do not add separate checks.
- Mutations go through the repository or a facade; repositories bump `changes()` so every query refreshes.
- Trip status changes MUST use `TripWorkflowService.changeStatus()` (syncs vehicle/driver/trailer status);
  creation/updates via `TripWorkflowService.create()/update()`.
- "Today" is `ClockService.today()` (company time zone), timestamps `ClockService.now()`.

## Money, dates, numbers

- Never concatenate currency symbols. Pipes (all locale-aware, impure):
  `money` (a `Money` in its own currency), `amount: 'USD'`, `reporting` (number already in the reporting
  currency → shown in the user's display currency), `fmtDate: 'short'|'medium'|'long'|'datetime'|'time'|'monthYear'|'month'|'dayMonth'`,
  `relativeTime`, `num: maxDigits`, `pct` (ratio → %), `distance` (km), `volume` (litres). Import `...FORMAT_PIPES`.
- Transactions are always displayed in their **original currency** (`<app-money [value]="x.amount" showConverted />`
  adds the indicative reporting equivalent with its rate in a tooltip).
- Aggregates across currencies: use the figures of `AnalyticsRepository` (already in the reporting currency,
  each amount at the rate of its day) or convert with `CurrencyService.sumToReporting()` / `toReporting()`,
  display with `| reporting`, and put
  `<app-simulated-notice />` next to them (`always` when the aggregate itself mixes currencies).
- Calendar dates are `YYYY-MM-DD` strings; timestamps are ISO with offset. Use `core/formatting/date-utils.ts`.

## i18n

- Every user-facing string comes from `core/i18n/resources/pt-MZ/<feature>.ts` (source of truth, Mozambican
  Portuguese, pre-reform spelling as used in Mozambique: *actualizar, inspecção, direcção, facturação*) and the
  matching `resources/en/<feature>.ts` typed with `TranslationOf<typeof source>` (compile error if keys differ).
- Keep the existing keys of a feature file (enum vocabularies such as `trips.status.*` are used across features)
  and add new ones. Shared strings live in `common.*`, `validation.*`, `entities.*`, `countries.*`, `currencies.*`.
- Templates: `{{ 'trips.fields.origin' | t }}`, `{{ 'common.table.results' | t: { count: n } }}`.
  Plurals: an object with `one` / `other`. TS: `inject(TranslationService).t(key, params)`.
- Enum labels: `'trips.status.' + trip.status | t`. Do not translate ids or enum values themselves.

## Shared UI (src/app/shared/ui)

| Component | Usage |
|---|---|
| `app-page-header` | `[title] [subtitle] [breadcrumbs]`, slots `[actions]`, `[meta]` |
| `app-status-badge` | `kind="vehicle|driver|trailer|customer|trip|expense|maintenance|document|user|severity" [value]` |
| `app-expiry-badge` | `[date] relative` — valid / expiring / expired from an expiry date |
| `app-kpi-card` | `[label] [value] icon hint delta deltaTone link queryParams loading` |
| `app-empty-state` | `icon title description compact tone="error"` + projected actions |
| `app-modal` | `[open] (closed) [title] description variant="dialog|drawer" size dismissible`, footer slot `[modal-footer]` |
| `ConfirmService` | `await confirm.ask({ title, message, confirmLabel, tone })` |
| `ToastService` | `toast.success(msg)`, `.error`, `.warning`, `.info` |
| `app-dropdown` + `dropdownTrigger` / `dropdownMenu` | row action menus (`.menu__item`) |
| `app-pagination` | `[page] [pageSize] [total] (pageChange) (pageSizeChange)` |
| `app-table-skeleton` | `[rows] [columns]` while loading |
| `app-period-filter` | `[(period)]` with `PeriodSelection` from `shared/utils/period.ts` |
| `app-line-chart` / `app-bar-chart` / `app-donut-chart` | SVG charts; series colours are fixed slots 1–6 (`color`) tied to the entity |
| `app-money`, `app-simulated-notice`, `app-field-error`, `app-icon`, `[appTooltip]` | see sources |

Icons: `<app-icon name="truck" [size]="16" />` — names from `shared/ui/icon/icon-registry.ts` only.

`createListState()` (shared/utils/list-state.ts) gives debounced search, page, page size and sort with
`toggleSort/sortIcon/ariaSort` helpers for sortable `<th>`. `downloadCsv()` exports locally.

## Global CSS vocabulary (src/styles)

Layout: `.page` (wraps every routed page), `.stack`, `.cluster`, `.split`, `.grid .grid--2/3/4/main-side`, `.span-full`.
Cards: `.card .card__header .card__title .card__subtitle .card__actions .card__body .card__footer`, `.dl` (description list),
`.kv-list` (label/value rows for cost summaries), `.list` + `.list-row` (`__main __title __meta __aside`), `.alert--info|warning|danger|success`, `.meter`.
Buttons: `.btn` + `--primary|secondary|ghost|danger|danger-ghost` + `--sm|lg|icon|block|loading`, `.segmented`.
Forms: `.form-grid`, `fieldset.form-section` + `legend.form-section__title`, `.field .field__label .field__hint .field__optional .field__required`,
`.input .select .textarea`, `.input-group` (+ `__icon`, `__suffix`), `.checkbox .radio .switch`, `.form-actions`, `.dropzone`.
Tables: `.table-wrap > table.data-table` — every `<td>` gets `[attr.data-label]` (becomes a card on mobile); first cell
`.data-table__primary`, menu cell `.data-table__actions`, numbers `.num`, secondary text `.cell-sub`, links `a.cell-link`.
Other: `.tabs .tab .tab__count` (role tablist/tab), `.toolbar` (`__search __filters __spacer __summary`), `.badge--*`,
`.chip`, `.avatar`, `.timeline` (`__item __marker--accent|warning|danger|success __title __meta __note`), `.legend`,
`.stat .stat-row`, `.sim-tag`, `.muted .subtle .text-sm .text-xs .strong .mono .num .nowrap .truncate .visually-hidden`,
`.text-success|warning|danger`, `.link-button`, `.is-refreshing`.
Component SCSS: `@use 'mixins' as *;` → `up(md)`, `down(md)` (sm 480, md 768, lg 1024, xl 1280), `truncate`,
`reset-button`, `surface-card`. Only use design tokens (`var(--color-*)`, `--space-*`, `--radius-*`, `--text-*`) — no raw colours.

## UX rules

- No dead buttons: every visible action works, or is clearly labelled as not available yet.
- Wrap actions that change data in `*appCan="'<permission>'"` (see core/domain/permissions.ts); the database
  enforces the same rules, hiding only avoids offering actions that would be refused.
- Lists: search, filters, sortable columns, pagination, loading / empty / no-results / error states, CSV export where useful.
- Mobile: tables become cards automatically via `data-label`; filters wrap; primary action stays in the header.
- Projected content is instantiated by the parent even while a modal is closed: always wrap forms rendered
  inside `app-modal` in `@if (open())` so each opening creates a fresh form with the right record.
- Forms in drawers (`app-modal variant="drawer"`) unless the workflow is long (trip creation is a full page).
- Deleting asks for confirmation; success and failure give a toast.
- Status is never colour-only (badges carry text). Interactive elements are keyboard reachable with visible focus.
- Fuel warnings are "to review", never accusations of fraud. Currency conversions are indicative and always labelled; a map position is labelled GPS with its time only while a driver shared it recently, and as an estimate otherwise.
- Contribution margin ≠ net profit; label actual / estimated / allocated values explicitly.

## Query-param conventions (deep links from dashboard, notifications, search)

`/vehicles?status=&type=` · `/drivers?status=` · `/trailers?status=&type=` · `/customers?status=&segment=` ·
`/trips?status=a,b&customerId=&vehicleId=&driverId=` · `/trips/new?vehicleId=&driverId=&customerId=` · `/trips/:id`, `/trips/:id/edit` ·
`/fuel?vehicleId=&tripId=&warnings=1` · `/expenses?approval=&category=&vehicleId=&tripId=` ·
`/maintenance?status=overdue|scheduled|in_progress|completed|cancelled&vehicleId=` · `/documents?status=&type=&entityType=&q=` ·
`/notifications?category=` · `/profitability?groupBy=trip|customer|vehicle|route` · `/reports?report=` · `/settings?tab=`.
Detail pages: `/vehicles/:id`, `/drivers/:id`, `/trailers/:id`, `/customers/:id`, `/trips/:id`.

## Verifying

- `npx ng build --configuration development` must compile without errors or warnings.
- `npx ng test --watch=false` runs the Vitest unit tests.
- Regenerate the demo data with `npm run demo-data` (deterministic, written to tools/demo-data).
