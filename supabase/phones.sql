-- Draken Farming App: phones on the farm.
-- Paste into Supabase > SQL Editor > New query > Run. Safe to run again.
-- Each person switches sharing on for their own phone. Only Dave and Betsie see everyone.
-- Only the latest position is kept, and only while the phone is within 5 km of the orchards.
create table if not exists public.phone_share (
  email text primary key, name text not null, token text not null unique, agreed_at timestamptz not null default now());
create table if not exists public.phone_pos (
  email text primary key references public.phone_share(email) on delete cascade,
  name text not null, on_farm boolean not null default false,
  lat double precision, lon double precision, acc double precision, batt double precision,
  at timestamptz not null default now());
alter table public.phone_share enable row level security;
alter table public.phone_pos enable row level security;
revoke all on public.phone_share from anon, authenticated;
revoke all on public.phone_pos from anon, authenticated;
grant select on public.phone_share to authenticated;
grant select on public.phone_pos to authenticated;
drop policy if exists "own row" on public.phone_share;
create policy "own row" on public.phone_share for select to authenticated
  using (email = lower(auth.jwt()->>'email'));
drop policy if exists "own or members" on public.phone_pos;
create policy "own or members" on public.phone_pos for select to authenticated
  using (email = lower(auth.jwt()->>'email') or public.is_private_member());

create or replace function public.phone_put(p_email text, p_lat double precision, p_lon double precision, p_acc double precision, p_batt double precision, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $fn$
declare near boolean; t timestamptz := least(coalesce(p_at, now()), now());
begin
  if p_lat is null or p_lon is null then return; end if;
  near := sqrt(power((p_lat + 28.6332) * 111.32, 2) + power((p_lon - 29.0027) * 97.71, 2)) <= 5;
  insert into phone_pos as x (email, name, on_farm, lat, lon, acc, batt, at)
  select s.email, s.name, near, case when near then p_lat end, case when near then p_lon end,
         case when near then p_acc end, case when near then p_batt end, t
  from phone_share s where s.email = p_email
  on conflict (email) do update set name = excluded.name, on_farm = excluded.on_farm, lat = excluded.lat, lon = excluded.lon,
    acc = excluded.acc, batt = coalesce(excluded.batt, case when near then x.batt end), at = excluded.at
  where x.at <= excluded.at;
end $fn$;
revoke all on function public.phone_put(text, double precision, double precision, double precision, double precision, timestamptz) from public, anon, authenticated;

create or replace function public.phone_share_start(p_name text)
returns void language plpgsql security definer set search_path = public as $fn$
declare e text := lower(auth.jwt()->>'email');
begin
  if e is null then raise exception 'sign in first'; end if;
  insert into phone_share (email, name, token)
  values (e, left(coalesce(nullif(trim(p_name), ''), e), 40), replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (email) do update set name = excluded.name;
end $fn$;

create or replace function public.phone_share_stop()
returns void language sql security definer set search_path = public as $fn$
  delete from phone_share where email = lower(auth.jwt()->>'email');
$fn$;

create or replace function public.phone_here(p_lat double precision, p_lon double precision, p_acc double precision)
returns void language sql security definer set search_path = public as $fn$
  select phone_put(lower(auth.jwt()->>'email'), p_lat, p_lon, p_acc, null, now());
$fn$;

-- The background tracker app (Traccar Client) posts here. "id" is that phone's own secret code.
-- An unknown code is ignored without an error, so a phone that stopped sharing leaves nothing behind.
create or replace function public.phone_ping(id text, lat text default null, lon text default null, "timestamp" text default null,
  accuracy text default null, altitude text default null, speed text default null, bearing text default null,
  batt text default null, charge text default null, alarm text default null)
returns void language plpgsql security definer set search_path = public as $fn$
declare e text;
begin
  select s.email into e from phone_share s where s.token = phone_ping.id;
  if e is null then return; end if;
  perform phone_put(e, phone_ping.lat::double precision, phone_ping.lon::double precision, phone_ping.accuracy::double precision,
    phone_ping.batt::double precision, to_timestamp(phone_ping."timestamp"::double precision));
end $fn$;

revoke all on function public.phone_share_start(text) from public, anon;
revoke all on function public.phone_share_stop() from public, anon;
revoke all on function public.phone_here(double precision, double precision, double precision) from public, anon;
revoke all on function public.phone_ping(text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.phone_share_start(text) to authenticated;
grant execute on function public.phone_share_stop() to authenticated;
grant execute on function public.phone_here(double precision, double precision, double precision) to authenticated;
grant execute on function public.phone_ping(text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;
notify pgrst, 'reload schema';
