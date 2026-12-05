-- Routes carry the places they pass through, in order. Without GPS the map estimates where a
-- trip is along these points; a route without waypoints is drawn as a straight line between
-- origin and destination. The names are matched in the application against its list of places
-- (src/app/core/domain/places.ts).

alter table public.routes add column waypoints text[] not null default '{}';

-- Known corridors, stored in one direction; the way back is the same list reversed.
create table private.corridors (
  origin       text not null,
  destination  text not null,
  waypoints    text[] not null check (cardinality(waypoints) >= 2),
  primary key (origin, destination)
);

insert into private.corridors (origin, destination, waypoints) values
  ('Beira', 'Dondo', array['Beira', 'Dondo']),
  ('Beira', 'Chimoio', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio']),
  ('Beira', 'Tete', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Vanduzi', 'Catandica', 'Changara', 'Tete']),
  ('Beira', 'Moatize', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Vanduzi', 'Catandica', 'Changara', 'Tete', 'Moatize']),
  ('Beira', 'Mutare', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio', 'Machipanda', 'Mutare']),
  ('Beira', 'Harare', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio', 'Machipanda', 'Mutare', 'Rusape', 'Marondera', 'Harare']),
  ('Beira', 'Blantyre', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Vanduzi', 'Catandica', 'Changara', 'Tete', 'Moatize', 'Zóbuè', 'Mwanza', 'Blantyre']),
  ('Beira', 'Lusaka', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Vanduzi', 'Catandica', 'Changara', 'Tete', 'Cassacatiza', 'Chipata', 'Petauke', 'Nyimba', 'Luangwa Bridge', 'Lusaka']),
  ('Beira', 'Maputo', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Muxúngue', 'Save', 'Pambarra', 'Massinga', 'Maxixe', 'Quissico', 'Xai-Xai', 'Macia', 'Manhiça', 'Maputo']),
  ('Beira', 'Joanesburgo', array['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Muxúngue', 'Save', 'Pambarra', 'Massinga', 'Maxixe', 'Quissico', 'Xai-Xai', 'Macia', 'Manhiça', 'Maputo', 'Matola', 'Moamba', 'Ressano Garcia', 'Komatipoort', 'Nelspruit', 'eMalahleni', 'Joanesburgo']),
  ('Maputo', 'Joanesburgo', array['Maputo', 'Matola', 'Moamba', 'Ressano Garcia', 'Komatipoort', 'Nelspruit', 'eMalahleni', 'Joanesburgo']),
  ('Maputo', 'Xai-Xai', array['Maputo', 'Marracuene', 'Manhiça', 'Macia', 'Xai-Xai']),
  ('Nacala', 'Nampula', array['Nacala', 'Monapo', 'Nampula']),
  ('Nacala', 'Lichinga', array['Nacala', 'Monapo', 'Nampula', 'Cuamba', 'Mandimba', 'Lichinga']),
  ('Nacala', 'Blantyre', array['Nacala', 'Monapo', 'Nampula', 'Cuamba', 'Mandimba', 'Blantyre']);

create or replace function private.corridor_waypoints(p_origin text, p_destination text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.waypoints from private.corridors c where c.origin = p_origin and c.destination = p_destination),
    (select array(select w from unnest(c.waypoints) with ordinality as u(w, n) order by n desc)
       from private.corridors c where c.origin = p_destination and c.destination = p_origin),
    '{}'::text[]
  );
$$;
revoke all on function private.corridor_waypoints(text, text) from public;

-- A new route on a known corridor gets its waypoints when none were given.
create or replace function private.default_route_waypoints()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if cardinality(new.waypoints) = 0 then
    new.waypoints := private.corridor_waypoints(new.origin ->> 'city', new.destination ->> 'city');
  end if;
  return new;
end;
$$;
create trigger routes_default_waypoints before insert on public.routes
  for each row execute function private.default_route_waypoints();

-- Existing routes (the demo scenario included). Not anybody's work: no audit rows.
select set_config('app.skip_audit', 'on', false);
update public.routes r
   set waypoints = private.corridor_waypoints(r.origin ->> 'city', r.destination ->> 'city')
 where cardinality(r.waypoints) = 0
   and cardinality(private.corridor_waypoints(r.origin ->> 'city', r.destination ->> 'city')) > 0;
select set_config('app.skip_audit', 'off', false);
