# Deployment and operations

## Environments

The Supabase project the app talks to is chosen at build time (`src/environments`):

| Build | File | Supabase project |
|---|---|---|
| `ng build` / `ng serve` | `environment.ts` | production (`wvyibznxvicorywiapgu`) |
| `ng build --configuration staging` | `environment.staging.ts` | staging (not created yet) |
| `ng serve --configuration e2e` | `environment.e2e.ts` | local (`supabase start`), for the end-to-end tests |

Only the project URL and the anon (publishable) key go in these files. The `service_role` key
never leaves the Supabase dashboard / CLI.

### Creating the staging environment

Do this before the first paying customer: until then production doubles as the demo.

1. Create a second Supabase project (same region as production).
2. `supabase link --project-ref <staging-ref>` then `supabase db push` to apply every migration.
3. Put the project URL and anon key in `src/environments/environment.staging.ts`.
4. In Authentication → URL configuration set the site URL of the staging site.
5. Create a second Netlify site from the same repository with the build command
   `npx ng build --configuration staging`.
6. Link the CLI back to production (`supabase link --project-ref wvyibznxvicorywiapgu`).

From then on a migration is pushed to staging, checked there, and only then pushed to production.

## Database changes

1. Add a new file to `supabase/migrations` (never edit one that has been applied).
2. `npm run test:db` — applies every migration to an in-process Postgres (PGlite) and runs the
   access-control tests in `tools/db-tests`. Add tests for every new table, policy and function.
3. `supabase db push` to the linked project.

`tools/db-tests/harness.ts` stubs only what the migrations use from Supabase (`auth.users`,
`auth.uid()`, the storage tables and the API roles). Tests act as a user with `db.as(userId, …)`,
which goes through the `authenticated` role exactly like a request through the API.

## Backups

The free plan keeps no restorable backups. Before real customer data exists:

- Move the production project to a paid plan (daily backups, 7 days) and consider point-in-time
  recovery once the data is business-critical for customers.
- Restore a backup into a scratch project once, to know the procedure works and how long it takes.
- Files (bucket `files`) are not part of database backups: copy the bucket periodically if the
  documents are the customer's only copy.

A free project is paused after a week without activity; a paid plan also removes that.

## Platform administrators

A platform administrator belongs to the company that runs FleetOps, not to a customer. They open
`/platform` (also linked from the profile menu) to read the application's error log. Nobody can
become one through the application: the row is added in the Supabase SQL editor, for a user who
has already signed up.

```sql
insert into private.platform_admins (user_id, note)
select id, 'support' from auth.users where email = 'person@example.com';

-- Remove the access:
delete from private.platform_admins
 where user_id = (select id from auth.users where email = 'person@example.com');
```

## Error log

Errors raised in the browser (uncaught ones and the ones a screen handles with a message) are
stored in `client_errors` through `log_client_error()`: signed-in users only, text sizes capped,
at most 20 per user per minute, and the same error once per page load. They are read and deleted
in `/platform/errors`. Nothing is sent to a third party.

## Plans and subscriptions

Every new company starts a 30-day trial without limits. There is no payment gateway: a platform
administrator activates a plan by hand in `/platform/companies` (plan, status, valid until) and
records the payment received; recording a payment with a paid period activates the subscription
until the end of that period. Plans (vehicle limit, monthly price) are edited in
`/platform/plans`; the three initial plans are provisional and have no price.

When the trial or the paid period ends the company becomes read-only: restrictive RLS policies
(`private.org_writable`) refuse inserts, updates and deletes on the business tables, while the
company profile, its users and the subscription screen keep working. The vehicle limit counts
vehicles in service (every status but inactive) and is enforced by a trigger on `vehicles`.

## Scheduled jobs

Migration `…170000_scheduled_jobs` enables `pg_cron` and schedules two daily jobs: the
notifications of every company (04:00 UTC) and the retention clean-up (03:30 UTC: application
errors older than 90 days, notifications older than 180 days). Check them in the SQL editor:

```sql
select jobname, schedule, active from cron.job;
select jobname, status, start_time, return_message
  from cron.job_run_details d join cron.job j using (jobid)
 order by start_time desc limit 10;
```

If `cron.job` does not exist, enable the extension in Database → Extensions and run the `do $$ … $$`
block at the end of that migration again.

## End-to-end tests

`e2e/journey.spec.ts` (Playwright) signs up a new user, creates a company with the demo scenario,
opens every module, records a vehicle and an exchange rate, and checks that an expired company is
read-only. It needs a local Supabase, which needs Docker:

```bash
npx supabase start             # applies every migration to a local database
npx playwright install chromium
npm run test:e2e               # starts `ng serve --configuration e2e` by itself
npx supabase stop
```

The tests create companies and change subscriptions with the local `service_role` key: they refuse
to run against anything but `127.0.0.1` / `localhost`. CI runs them in the `e2e` job.
