-- Scheduled jobs: the daily notifications (so they exist before anybody opens the application)
-- and the clean-up of what is not kept for ever.

-- Application errors are kept for 90 days and notifications for 180. A fact that is still true
-- after that (an expired document, for instance) is notified again by the next daily run.
create or replace function private.run_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_errors        integer;
  v_notifications integer;
begin
  delete from public.client_errors e where e.occurred_at < now() - interval '90 days';
  get diagnostics v_errors = row_count;
  delete from public.notifications n where n.created_at < now() - interval '180 days';
  get diagnostics v_notifications = row_count;
  return jsonb_build_object('client_errors', v_errors, 'notifications', v_notifications);
end;
$$;
revoke all on function private.run_retention() from public;

-- pg_cron exists on Supabase but not everywhere the migrations run (the test database): without
-- it nothing is scheduled, and notifications are still refreshed when a user opens the application.
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available here: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fleetops-notifications', '0 4 * * *',
      $job$ select private.generate_notifications(id) from public.organizations $job$);
    perform cron.schedule('fleetops-retention', '30 3 * * *',
      $job$ select private.run_retention() $job$);
  end if;
end;
$$;
