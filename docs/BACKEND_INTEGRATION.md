# Backend (Supabase)

The app runs on Supabase: Postgres with Row Level Security, Auth and Storage. Pages depend only on
the contracts in `src/app/core/data-access/repositories.ts`; `provideBackend()`
(`src/app/core/backend/backend.ts`) binds them to the classes in `src/app/core/supabase`.

## Migrations (`supabase/migrations`)

| Migration | Contents |
|---|---|
| `…090000_tenancy_and_vehicles` | `organizations`, `organization_members`, `private.is_member/has_role`, `create_organization()`, `vehicles` + `vehicle_status_changes`, `change_vehicle_status()` |
| `…120000_master_data` | `drivers`, `trailers`, `customers`, `routes`; tenant-safe composite foreign keys; `private.apply_tenant_policies()` |
| `…150000_trips` | `trips`, `trip_events`; transition check; trigger deriving vehicle / driver / trailer status from active trips; `create_trip()`, `change_trip_status()` |
| `…180000_costs` | `fuel_records`, `expenses` (approval guarded by role, stamped), `maintenance_records`, `exchange_rates` |
| `…210000_documents_files_notifications` | `documents`, bucket `files` + storage policies, `notifications`, `notification_reads`, `notifications_feed` view, `refresh_my_notifications()` |
| `20261112090000_invitations_and_logo` | `claim_invitations()`, company logo in storage |
| `20261112120000_demo_seed` | **generated** by `tools/build-demo-seed.mjs`: demo scenario template (`private.demo_template`) and `seed_demo_data()` |
| `20261205090000_reference_numbers` | `reference_counters`; references of trips, fuel records, expenses, work orders and documents numbered by `before insert` triggers |
| `…100000_exchange_rates_per_organization` | rates per company and day; `private.rate_to_mzn()`, `private.convert_amount()` |
| `…110000_analytics` | views `trip_profitability`, `fuel_analysis`; `dashboard_metrics()` |
| `…120000_customer_metrics` | `customer_metrics()` |
| `…130000_audit_log` | `audit_log` written by the generic trigger `private.audit()`; authors stamped on status changes and trip events |
| `…140000_platform_and_client_errors` | `private.platform_admins`, `is_platform_admin()`, `client_errors`, `log_client_error()`, `platform_client_errors()` |
| `…150000_plans_and_subscriptions` | `plans`, `subscriptions`, `subscription_payments`; read-only after expiry (`private.org_writable`, restrictive policies); vehicle limit trigger; `platform_*` functions |
| `…160000_route_waypoints` | `routes.waypoints`, filled from `private.corridors` |
| `…170000_scheduled_jobs` | `private.run_retention()`; pg_cron jobs for notifications and retention |
| `20261208090000_driver_access` | `drivers.user_id` (login of the FleetOps Driver app, written only by the `driver-access` edge function); `driver_access_target()`, `driver_profile()`, `driver_trips()` |
| `20261217090000_driver_trip_progress` | `driver_apply_operation()` (accept, decline, ready, depart, delay, resume, arrive, deliver, complete), `trips.driver_step` and related columns, `trip_events.driver_action`; `driver_trips()` returns them |
| `20261217140000_driver_expenses` | `driver_submit_expense()`, `driver_confirm_receipt()`, `driver_expenses()`, `private.driver_costs`; storage policies for a driver's receipts; `expenses.rejection_reason`, `expenses.submitted_by_driver_id`, category `accommodation` |
| `20261217190000_driver_deliveries` | `deliveries` (proof of delivery, read-only for members), `driver_submit_delivery()`, `driver_confirm_delivery_files()`, `driver_deliveries()`; storage policies for signatures and photos; timeline action `deliver_failed` |
| `20261217230000_driver_inspections_incidents` | `inspections` (read-only for members), `incidents` (members answer with `status` and `response`), `driver_submit_inspection()`, `driver_submit_incident()`, `driver_confirm_report_files()`, `driver_inspections()`, `driver_incidents()`; `trips.driver_block`, `organizations.require_pre_trip_inspection`; storage policies for their photos; steps `inspection_failed` and `incident` |
| `20261218090000_driver_documents_notifications` | `driver_documents()`, `driver_inbox()`, `driver_mark_notifications_read()`, `driver_register_device()`, `driver_unregister_device()`; `private.driver_notifications`, `private.driver_devices`; triggers on trips, expenses, incidents and documents that notify the driver; the push queue (`claim_driver_pushes()`, `settle_driver_pushes()`, service role only); storage policy for the documents; pg_cron jobs |
| `20261219090000_driver_positions` | `trip_positions` (read-only for members, kept 90 days), view `trip_last_positions`, `driver_submit_position()` |
| `20261225090000_demo_and_registration` | `start_demo()`, `switch_demo_role()`, `private.demo_sandboxes`, `private.purge_demos()` and its pg_cron job; `company_registrations`, `register_company()`, `platform_set_application()`; an anonymous user can only belong to a demonstration |

Rules for new migrations:

- Never edit a migration that has been applied; add a new one (`create or replace` for functions).
- Every tenant table: `organization_id`, `unique (organization_id, id)`, composite foreign keys to other
  tenant tables, and `select private.apply_tenant_policies('<table>', array[<write roles>])`.
- `SECURITY DEFINER` functions live in schema `private` (not exposed by the API) or check membership
  themselves, and always `set search_path = ''`.
- Business tables that a company must not change after its subscription ends also get
  `select private.apply_writable_policies('<table>')` (see `…150000_plans_and_subscriptions`).
- Tables whose changes matter to the owner get the audit trigger (see `…130000_audit_log`).
- Avoid `alter function … set <custom setting>`: the migration role on Supabase is not a superuser.
  Use `set_config()` inside the function instead.
- Test before pushing: `npm run test:db` applies every migration to an in-process Postgres
  (`tools/db-tests`, PGlite) and checks cross-tenant and per-role access, the triggers and the
  functions. Totals computed in SQL are compared there with the TypeScript rules in `core/domain`.

## Roles and permissions

`core/domain/permissions.ts` maps roles to permissions for the UI. The database enforces the same:

| Data | Write roles |
|---|---|
| vehicles, drivers, trailers, maintenance | owner, admin, fleet_manager |
| trips, trip events, routes, answers to incidents | owner, admin, fleet_manager, dispatcher |
| customers | everyone except viewer |
| fuel, expenses | owner, admin, fleet_manager, finance — approving / rejecting: owner, admin, finance |
| documents | owner, admin, fleet_manager |
| members, company settings, logo | owner, admin |

Every active member reads the data of their organization, except that the dispatcher does not see
the company's money (`20261226090000_role_visibility`):

| Data | Hidden from the dispatcher by |
|---|---|
| fuel, expenses, their receipts and notifications | RLS (`private.reads_costs()`) |
| `trips.revenue_*`, `customers.credit_limit_*` / `outstanding_balance_*`, `maintenance_records.*_cost` | no role can read these columns from the table; the views `trips_visible`, `customers_visible` and `maintenance_records_visible` return them, null for the dispatcher |

- Read those three tables through their view (`readFrom` in `SupabaseCollection`) and write to the
  table; the write can only return the `id`.
- **After adding a column to one of them, call `private.publish_visible()` again** with the same
  arguments, or nobody can read the new column. A test compares the columns.
- A dispatcher creates trips without a value. Owner, admin, fleet manager and finance set it with
  `set_trip_revenue()`; finance cannot change anything else of a trip.

The audit log is read by owner and
admin; subscription payments by owner, admin and finance. When the subscription has ended
(`private.org_writable()` is false) nobody writes to the business tables; company settings and
members stay writable.

Platform administrators (`private.platform_admins`, named by SQL only) are the people of the
company that runs FleetOps: they read the error log and manage plans and subscriptions through
the `platform_*` functions, which check the caller. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Reading data

- Lists are filtered, ordered and paged in the database (`list()` with `page` / `pageSize`);
  `all()` and unpaged lists read the whole result in blocks of 1000 rows.
- Totals and derived figures come from SQL: the views `trip_profitability` and `fuel_analysis`,
  and the functions `dashboard_metrics()` and `customer_metrics()` (`AnalyticsRepository`).
  They run with the caller's rights, so RLS applies.
- `EntityDirectory` holds only master data (vehicles, drivers, trailers, customers, users,
  routes). Trips, costs and documents are never loaded whole: pages ask for the rows they show,
  `TripLookup` resolves trip references in batches.
- Day boundaries use the company's time zone (`organizations.time_zone` in SQL,
  `COMPANY_UTC_OFFSET` in date filters).

## Driver app (FleetOps Driver)

Drivers sign in to the mobile app with their phone number and a PIN. No SMS is sent: the login is
an Auth user whose e-mail is an alias, `<phone digits>@<DRIVER_LOGIN_DOMAIN>`.

- A driver is **not** an organization member. `private.is_member()` is false for them, so they
  read nothing from the tables; they read through `driver_profile()` and `driver_trips()`, which
  return only their own record and trips, without revenue or customer finance.
- `drivers.user_id` links the driver to the login. Only the edge function
  `supabase/functions/driver-access` writes it (grant / reset PIN / revoke); it asks the database
  who the caller is (`driver_access_target()`: owner, admin, fleet manager). The screen is the
  "Driver app access" card on the driver's page.
- A driver records the progress of a trip through `driver_apply_operation()`. The seven trip statuses do not change; what lies between them (accepted, ready to
  depart, arrived) is `trips.driver_step`, which the company cannot write. The phone may be offline:
  an operation carries an id (a repeat is recognised) and the time it happened, and answers
  `conflict` when dispatch changed the trip meanwhile. Dispatch has the last word.
- When a driver reports not being able to take a trip, it stays assigned, the trip page shows the
  reason and the company gets a notification.
- Expenses and fuel arrive through `driver_submit_expense()`. An expense waits for approval like any
  other; fuel counts at once, as when the office enters it, and moves the vehicle's odometer forward
  (a jump of more than 10,000 km is kept on the record only). The phone chooses the record's id, so a
  repeat is recognised. A driver can correct an expense until it is approved; rejecting one asks for
  a reason, which the driver reads in the app.
- A receipt is uploaded after its record, into that record's folder, and `receipt_file_name` is set
  by `driver_confirm_receipt()` once the file is there. A driver can neither replace nor delete a
  stored file: a corrected receipt is a second file, and the record names the one that counts.
- Proof of delivery arrives through `driver_submit_delivery()`: full, partial or failed, who received
  the goods, notes and place. It does not change the trip; the step `deliver` does, and the two can
  arrive in either order. A trip has one received delivery at most and any number of failed attempts.
  A failed attempt goes into the timeline; a failed or partial delivery also notifies the company.
  Nobody can change or delete a delivery, not even the owner.
- The delivery names its signature and photos. Only those files can be uploaded, each once, and
  `driver_confirm_delivery_files()` lists in `received_files` the ones that are stored. The trip page
  shows them and says how many are still on the driver's phone.
- Inspections arrive through `driver_submit_inspection()` with the result of each item, and cannot be
  changed. The reading moves the vehicle's odometer forward as fuel does. A failed item that is not
  safety-critical notifies the company; a safety-critical one comes with an incident and holds the
  trip (`trips.driver_block = 'inspection'`) until an inspection of the same vehicle passes.
- Incidents arrive through `driver_submit_incident()`; the company is notified at once, as critical
  for high and critical severity. Members with `trips.manage` acknowledge, answer or resolve them
  under Incidents; the driver reads the status and the answer in the app. What the driver wrote
  cannot be changed.
- An incident that stops the truck is also a step of the trip: on the road the trip becomes
  `delayed` with `driver_block = 'incident'`, until the driver resumes it. When dispatch changes
  the status or the driver of the trip, either block is lifted; another vehicle lifts that of an
  inspection.
- `organizations.require_pre_trip_inspection` (Settings, Operations) makes the app ask for a passed
  inspection before "ready". It is a rule of the app: `driver_apply_operation()` does not refuse a
  trip that departs without one, because the truck has already left when the server hears of it.
- Photos follow their record as for deliveries, confirmed by `driver_confirm_report_files()`.
- A driver reads the documents that concern them through `driver_documents()`: their own, those of
  the assigned vehicle and its trailer, those of the vehicles and trailers of their open trips, and
  those of their trips. Contracts and documents of customers are never among them, and the notes are
  not sent. The storage policy opens the files of exactly those documents.
- What the office does reaches the driver as a notification (`driver_inbox()`): a trip assigned,
  changed, cancelled or given to someone else; an expense approved or rejected; an answer to an
  incident; a delivery confirmed without proof; a document about to expire or expired (daily job,
  same number of days as the company's own warning). Triggers write them, so it does not matter
  which screen made the change. Nothing is written for a driver without app access, nor for what
  the driver did. A newer one replaces an unread one of the same kind about the same record.
- The same notifications go out as push messages when that is set up: see
  [DEPLOYMENT.md](DEPLOYMENT.md#push-messages-to-drivers).
- A driver who turns on location sharing for a trip sends a position about every five minutes while
  the app is open, through `driver_submit_position()`. Only positions between the departure and the
  arrival, and only of the trip's current driver, are kept; others are answered `accepted` with the
  code `notKept`, because there is nothing the driver should do about them. The trip page shows the
  track and the dashboard map the last position, both read again every minute. The map marks a
  position as GPS for 15 minutes; afterwards the driver stays there as "no recent position". A
  driver who shares is never moved by an estimate, and a phone under 5 km/h is shown as standing
  (`core/domain/fleet-tracking.ts`).
- An inactive driver loses access without losing the login. A driver login cannot create or join
  an organization.
- Deploy: `npx supabase functions deploy driver-access`. Optional secret `DRIVER_LOGIN_DOMAIN`
  (default `drivers.fleetops.app`); the Driver app must use the same value.

## Storage

Private bucket `files`: `{organization_id}/{documents|fuel|expenses|company|deliveries|incidents|inspections}/{record_id}/{file}`.
Records keep the file name; `FileStorage` uploads, removes and opens files with signed URLs.
Drivers add and read only the `receipt-…` files of the expenses and fuel records they submitted and
the `signature-…` and `photo-…` files their deliveries, incidents and inspections name; they read, but
never write, the files of the documents that concern them. No member can write under `deliveries`,
`incidents` and `inspections`.

## Demo data

`seed_demo_data()` (owner / admin, only for an organization without data — offered in the company
settings, and used by `start_demo()` for each visitor of `/demo`) copies the Beira Corridor scenario from `tools/demo-data` into the organization: fresh ids,
dates shifted so the scenario's reference day (24 Oct 2026) becomes today, the scenario's owner replaced
by the caller and the other users added as members without login. To change the scenario: edit
`tools/generate-mock-data.mjs`, run `npm run demo-data`, then generate a **new** migration with
`node tools/build-demo-seed.mjs supabase/migrations/<timestamp>_demo_seed.sql` (it replaces the template).

## Notifications

`refresh_my_notifications()` (called when a member opens the app) and a daily pg_cron job
generate one notification per fact (delays, expiring documents and licences,
maintenance due/overdue, pending expenses, impossible fuel readings), honouring the company settings.
Read state is per user (`notification_reads`). Notifications older than 180 days and application
errors and shared positions older than 90 days are deleted by the daily retention job.

## Still to do

- E-mail: invitations and digests (Supabase Auth invites or a transactional e-mail provider).
- E-mail also blocks password recovery (needs a custom SMTP sender in Supabase Auth).
- Exchange rates: a market-rate source writing the platform defaults to `exchange_rates`
  (companies enter their own rates in Settings → Exchange rates).
- Telematics: positions from a device in the vehicle. Today they come from the phones of drivers who
  share their location, only while the app is open; the rest is estimated from the trips.
- Payments: plans are activated by hand in the platform area; no payment gateway or invoices.
- A screen to manage routes and their waypoints.
