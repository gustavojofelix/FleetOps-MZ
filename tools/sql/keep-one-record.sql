/*
 * Empties the operational data, leaving ONE record per table for each company.
 *
 * Kept whole (company info): organizations, organization_members, plans, subscriptions,
 * subscription_payments, exchange_rates, reference_counters, and the platform tables.
 * Everything else keeps one record per company: the trip with the most recorded around it, the
 * customer, driver, vehicle, trailer and route of that trip, and one record of every other table,
 * taken from that trip where there is one. A record that something kept cannot exist without is
 * kept too, so a table may end with two.
 *
 * Also deleted: the app logins of the drivers that are deleted.
 * Not deleted: the files in Storage (photos, signatures, documents). Empty the buckets in the
 * dashboard; the database cannot delete them.
 *
 * HOW TO RUN (Supabase dashboard, SQL editor), after making a backup:
 *   1. Run it as it is. Nothing is deleted: it stops with "PREVIEW" and the count per table.
 *   2. Change `v_preview` below to false and run it again. The result is the same table of counts.
 * It cannot be undone.
 */

do $cleanup$
declare
  v_preview constant boolean := true;   -- false = really delete

  -- Kept whole. Anything not listed here, in schemas public and private, is cleaned.
  v_whole constant text[] := array[
    'public.organizations', 'public.organization_members', 'public.plans', 'public.subscriptions',
    'public.subscription_payments', 'public.exchange_rates', 'public.reference_counters',
    'private.platform_admins', 'private.corridors', 'private.demo_settings', 'private.demo_template'
  ];
  -- Chosen first, in this order; the other tables follow by name.
  v_first constant text[] := array[
    'public.trips', 'public.customers', 'public.drivers', 'public.vehicles', 'public.trailers', 'public.routes',
    'public.inspections', 'public.incidents', 'public.expenses', 'public.fuel_records', 'public.notifications'
  ];
  -- Columns holding the id of another record without a foreign key.
  --   must:   the record is only kept when what it points at is kept
  --   prefer: a record pointing at something kept is chosen first
  --   clear:  emptied afterwards when what it points at is gone
  v_soft constant text[] := array[
    'public.documents|entity_id|must', 'private.driver_costs|id|must', 'private.driver_notifications|entity_id|must',
    'public.audit_log|record_id|prefer',
    'public.incidents|inspection_id|clear', 'public.inspections|incident_id|clear'
  ];

  v_tables text[];
  v_done   text[] := '{}';
  v_table  text;
  v_org    uuid;
  v_orgs   uuid[];
  v_sql    text;
  v_score  text;
  v_where  text;
  v_part   text;
  v_count  bigint;
  v_added  bigint;
  v_fk     record;
  v_item   text;
  v_report text := '';
  r        record;
begin
  create temp table cleanup_keep (tbl text not null, tid tid not null, primary key (tbl, tid)) on commit drop;
  create temp table cleanup_ids (id uuid primary key) on commit drop;
  create temp table cleanup_pks (tbl text primary key, expr text not null) on commit drop;
  create temp table cleanup_users (id uuid primary key) on commit drop;
  drop table if exists cleanup_report;
  create temp table cleanup_report (table_name text primary key, before bigint not null, after bigint);

  select array_agg(name order by coalesce(array_position(v_first, name), 1000), name) into v_tables
  from (
    select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'private')
  ) t
  where name <> all (v_whole);

  -- The tables' own triggers are off while this runs, so nothing refuses a delete and nothing is
  -- written to the audit log for it. Foreign keys stay on.
  create temp table cleanup_triggers on commit drop as
  select format('%I.%I', n.nspname, c.relname) as tbl, t.tgname
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal and t.tgenabled = 'O' and format('%I.%I', n.nspname, c.relname) = any (v_tables);
  for r in select * from cleanup_triggers loop
    execute format('alter table %s disable trigger %I', r.tbl, r.tgname);
  end loop;

  -- Every foreign key that points at a table being cleaned.
  create temp table cleanup_fks on commit drop as
  select
    format('%I.%I', cn.nspname, c.relname) as child,
    format('%I.%I', pn.nspname, p.relname) as parent,
    k.confdeltype = 'n' as set_null,
    k.confdeltype in ('r', 'a') as blocks,
    (select string_agg(format('{c}.%I = {p}.%I', ca.attname, pa.attname), ' and ' order by u.ord)
     from unnest(k.conkey, k.confkey) with ordinality as u (ckey, pkey, ord)
     join pg_attribute ca on ca.attrelid = k.conrelid and ca.attnum = u.ckey
     join pg_attribute pa on pa.attrelid = k.confrelid and pa.attnum = u.pkey) as match,
    (select string_agg(format('{c}.%I is not null', ca.attname), ' and ')
     from unnest(k.conkey) as u (ckey) join pg_attribute ca on ca.attrelid = k.conrelid and ca.attnum = u.ckey) as filled,
    (select string_agg(format('%I = null', ca.attname), ', ')
     from unnest(case when cardinality(k.confdelsetcols) > 0 then k.confdelsetcols else k.conkey end) as u (ckey)
     join pg_attribute ca on ca.attrelid = k.conrelid and ca.attnum = u.ckey) as empty
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid join pg_namespace cn on cn.oid = c.relnamespace
  join pg_class p on p.oid = k.confrelid join pg_namespace pn on pn.oid = p.relnamespace
  where k.contype = 'f' and pn.nspname in ('public', 'private');
  delete from cleanup_fks where parent <> all (v_tables);
  alter table cleanup_fks add column plain text, add column plain_filled text;
  update cleanup_fks set plain = replace(replace(match, '{c}', 'c'), '{p}', 'p'), plain_filled = replace(filled, '{c}', 'c');

  select array_agg(id) into v_orgs from public.organizations;

  foreach v_table in array v_tables loop
    execute format('select count(*) from %s', v_table) into v_count;
    insert into cleanup_report (table_name, before) values (v_table, v_count);
  end loop;

  -- 1. Choose what stays, table by table.
  foreach v_table in array v_tables loop
    -- The more a record has to do with what is already kept, the better.
    v_score := '0::int';
    v_where := 'true';
    for v_fk in select * from cleanup_fks loop
      if v_fk.child = v_table then          -- it points at something kept
        v_score := v_score || format(
          ' + (exists (select 1 from %s p join cleanup_keep k on k.tbl = %L and k.tid = p.ctid where %s))::int',
          v_fk.parent, v_fk.parent, replace(replace(v_fk.match, '{c}', 'x'), '{p}', 'p'));
      end if;
      if v_fk.parent = v_table and v_fk.child = any (v_tables) then
        if v_table = v_first[1] then        -- the first table: the record with the most around it
          v_score := v_score || format(' + (exists (select 1 from %s c where %s))::int',
            v_fk.child, replace(replace(v_fk.match, '{c}', 'c'), '{p}', 'x'));
        else                                -- something kept points at it
          v_score := v_score || format(
            ' + 10 * (exists (select 1 from %s c join cleanup_keep k on k.tbl = %L and k.tid = c.ctid where %s))::int',
            v_fk.child, v_fk.child, replace(replace(v_fk.match, '{c}', 'c'), '{p}', 'x'));
        end if;
      end if;
    end loop;
    foreach v_item in array v_soft loop
      if split_part(v_item, '|', 1) = v_table and exists (
        select 1 from pg_attribute where attrelid = v_table::regclass and attname = split_part(v_item, '|', 2) and not attisdropped
      ) then
        v_part := format('x.%I in (select id from cleanup_ids)', split_part(v_item, '|', 2));
        v_score := v_score || format(' + coalesce((%s)::int, 0)', v_part);
        if split_part(v_item, '|', 3) = 'must' then
          v_where := v_where || format(' and (x.%I is null or %s)', split_part(v_item, '|', 2), v_part);
        end if;
      end if;
    end loop;

    v_sql := format(
      'insert into cleanup_keep (tbl, tid)
       select %L, x.ctid from %s x
       where %s and %%s and not exists (select 1 from cleanup_keep k where k.tbl = %L and k.tid = x.ctid)
       order by (%s) desc%s limit 1',
      v_table, v_table, v_where, v_table, v_score,
      case when exists (select 1 from pg_attribute where attrelid = v_table::regclass and attname = 'created_at' and not attisdropped)
        then ', x.created_at desc' else '' end);

    if exists (select 1 from pg_attribute where attrelid = v_table::regclass and attname = 'organization_id' and not attisdropped) then
      foreach v_org in array coalesce(v_orgs, '{}') loop
        -- One per company, unless the company already has one that had to be kept.
        execute format(
          'select count(*) from %s p join cleanup_keep k on k.tbl = %L and k.tid = p.ctid where p.organization_id = %L',
          v_table, v_table, v_org) into v_count;
        if v_count = 0 then
          execute format(v_sql, format('x.organization_id = %L', v_org));
        end if;
      end loop;
    elsif not exists (select 1 from cleanup_keep where tbl = v_table) then
      execute format(v_sql, 'true');
    end if;

    -- What a kept record cannot exist without is kept too.
    loop
      v_added := 0;
      for v_fk in select * from cleanup_fks where not set_null loop
        execute format(
          'insert into cleanup_keep (tbl, tid)
           select distinct %L, p.ctid from %s p join %s c on %s %s
           on conflict do nothing',
          v_fk.parent, v_fk.parent, v_fk.child, v_fk.plain,
          case when v_fk.child = any (v_tables)
            then format('join cleanup_keep k on k.tbl = %L and k.tid = c.ctid', v_fk.child) else '' end);
        get diagnostics v_count = row_count;
        v_added := v_added + v_count;
      end loop;
      exit when v_added = 0;
    end loop;

    truncate cleanup_ids;
    for r in
      select k.tbl from cleanup_keep k
      join pg_attribute a on a.attrelid = k.tbl::regclass and a.attname = 'id' and a.atttypid = 'uuid'::regtype
      group by k.tbl
    loop
      execute format(
        'insert into cleanup_ids select p.id from %s p join cleanup_keep k on k.tbl = %L and k.tid = p.ctid on conflict do nothing',
        r.tbl, r.tbl);
    end loop;
  end loop;

  -- The logins of the drivers that go.
  insert into cleanup_users
  select d.user_id from public.drivers d
  where d.user_id is not null
    and not exists (select 1 from cleanup_keep k where k.tbl = 'public.drivers' and k.tid = d.ctid)
    and not exists (select 1 from public.organization_members m where m.user_id = d.user_id)
    and not exists (select 1 from private.platform_admins a where a.user_id = d.user_id)
  on conflict do nothing;

  -- From here on records change, so the kept ones are known by their primary key.
  create temp table cleanup_keys (tbl text not null, key text not null, primary key (tbl, key)) on commit drop;
  foreach v_table in array v_tables loop
    select format('jsonb_build_array(%s)::text', string_agg(format('p.%I', a.attname), ', ' order by a.attnum)) into v_part
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = v_table::regclass and i.indisprimary;
    if v_part is null then
      raise exception 'Stopped, nothing deleted: % has no primary key.', v_table;
    end if;
    insert into cleanup_pks (tbl, expr) values (v_table, v_part);
    execute format(
      'insert into cleanup_keys select %L, %s from %s p join cleanup_keep k on k.tbl = %L and k.tid = p.ctid',
      v_table, v_part, v_table, v_table);
  end loop;

  -- 2. Delete the rest: a table only after the tables whose records would hold its records back.
  loop
    select t into v_table from unnest(v_tables) as t
    where t <> all (v_done)
      and not exists (select 1 from cleanup_fks f where f.blocks and f.parent = t and f.child <> t and f.child <> all (v_done))
    limit 1;
    if v_table is null then
      exit when cardinality(v_done) = cardinality(v_tables);
      raise exception 'Stopped, nothing deleted: the tables hold each other back.';
    end if;
    execute format(
      'delete from %s p where not exists (select 1 from cleanup_keys k where k.tbl = %L and k.key = %s)',
      v_table, v_table, (select expr from cleanup_pks where tbl = v_table));
    v_done := v_done || v_table;
  end loop;

  -- 3. A kept record that pointed at a deleted one no longer points anywhere.
  for v_fk in select * from cleanup_fks where set_null loop
    execute format('update %s c set %s where %s and not exists (select 1 from %s p where %s)',
      v_fk.child, v_fk.empty, v_fk.plain_filled, v_fk.parent, v_fk.plain);
  end loop;
  foreach v_item in array v_soft loop
    if split_part(v_item, '|', 3) = 'clear' and exists (
      select 1 from pg_attribute
      where attrelid = to_regclass(split_part(v_item, '|', 1)) and attname = split_part(v_item, '|', 2) and not attisdropped
    ) then
      execute format('update %s c set %I = null where %I is not null and %I not in (select id from cleanup_ids)',
        split_part(v_item, '|', 1), split_part(v_item, '|', 2), split_part(v_item, '|', 2), split_part(v_item, '|', 2));
    end if;
  end loop;

  foreach v_table in array v_tables loop
    execute format('select (select count(*) from cleanup_keys where tbl = %L) - (select count(*) from %s)', v_table, v_table) into v_count;
    if v_count <> 0 then
      raise exception 'Stopped, nothing deleted: % would lose % record(s) that should stay.', v_table, v_count;
    end if;
  end loop;

  -- 4. Nothing may be left pointing at a deleted record.
  for v_fk in select * from cleanup_fks loop
    execute format('select count(*) from %s c where %s and not exists (select 1 from %s p where %s)',
      v_fk.child, v_fk.plain_filled, v_fk.parent, v_fk.plain) into v_count;
    if v_count > 0 then
      raise exception 'Stopped, nothing deleted: % record(s) of % would point at a deleted record of %.', v_count, v_fk.child, v_fk.parent;
    end if;
  end loop;

  -- Triggers back on.
  for r in select * from cleanup_triggers loop
    execute format('alter table %s enable trigger %I', r.tbl, r.tgname);
  end loop;
  select count(*) into v_count from cleanup_users;
  insert into cleanup_report (table_name, before, after) values ('driver logins deleted', v_count, 0);
  delete from auth.users u where u.id in (select id from cleanup_users);

  foreach v_table in array v_tables loop
    execute format('select count(*) from %s', v_table) into v_count;
    update cleanup_report set after = v_count where table_name = v_table;
  end loop;

  if v_preview then
    select string_agg(format('%s: %s -> %s', table_name, before, after), E'\n' order by table_name) into v_report from cleanup_report;
    raise exception E'PREVIEW, nothing was deleted. Records per table, before -> after:\n%', v_report;
  end if;
end
$cleanup$;

select table_name, before, after from cleanup_report order by table_name;
