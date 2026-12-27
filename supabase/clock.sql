-- Draken Farming App: photo clock-in.
-- Run wages.sql first. Safe to run again.
-- last day on the weekly list
alter table public.wage_workers
  add column if not exists last_on date;

create table if not exists public.clock_staff (
  email text primary key);
create table if not exists public.clock_events (
  id uuid primary key,
  worker uuid not null
    references public.wage_workers(id),
  kind text not null
    check (kind in ('in', 'out')),
  at timestamptz not null,
  lat double precision,
  lon double precision,
  acc double precision,
  path text,
  by_email text,
  received_at timestamptz default now());
alter table public.clock_staff
  enable row level security;
alter table public.clock_events
  enable row level security;

drop policy if exists "members only"
  on public.clock_staff;
create policy "members only"
  on public.clock_staff
  for all to authenticated
  using (public.is_private_member())
  with check (public.is_private_member());
drop policy if exists "members only"
  on public.clock_events;
create policy "members only"
  on public.clock_events
  for all to authenticated
  using (public.is_private_member())
  with check (public.is_private_member());
revoke all on public.clock_staff
  from anon, authenticated;
revoke all on public.clock_events
  from anon, authenticated;
grant select, insert, delete
  on public.clock_staff to authenticated;
grant select, delete
  on public.clock_events to authenticated;

create or replace function public.can_clock()
returns boolean language sql stable
security definer set search_path = public
as $fn$
  select is_private_member() or exists (
    select 1 from clock_staff
    where lower(email) =
      lower(auth.jwt()->>'email'));
$fn$;

-- Names and today's times only.
-- No pay, phone numbers or photos.
create or replace function
  public.clock_list(p_from timestamptz)
returns jsonb language plpgsql stable
security definer set search_path = public
as $fn$
begin
  if not can_clock() then
    raise exception 'not allowed';
  end if;
  return (select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', w.id, 'name', w.name,
      'wk', coalesce(w.last_on >=
        current_date - 61, false),
      'ev', (select coalesce(jsonb_agg(
        jsonb_build_object('id', e.id,
          'kind', e.kind, 'at', e.at)
        order by e.at), '[]'::jsonb)
        from clock_events e
        where e.worker = w.id
        and e.at >= p_from))
    order by w.name), '[]'::jsonb)
    from wage_workers w where w.active);
end $fn$;

create or replace function public.clock_add(
  p_id uuid, p_worker uuid, p_kind text,
  p_at timestamptz,
  p_lat double precision,
  p_lon double precision,
  p_acc double precision, p_path text)
returns void language plpgsql
security definer set search_path = public
as $fn$
begin
  if not can_clock() then
    raise exception 'not allowed';
  end if;
  insert into clock_events (id, worker, kind,
    at, lat, lon, acc, path, by_email)
  values (p_id, p_worker, p_kind,
    least(p_at, now()), p_lat, p_lon,
    p_acc, p_path,
    lower(auth.jwt()->>'email'))
  on conflict (id) do nothing;
  update wage_workers w set last_on =
    greatest(w.last_on, (least(p_at, now())
      at time zone 'Africa/Johannesburg')::date)
  where w.id = p_worker;
end $fn$;

revoke all on function public.can_clock()
  from public, anon;
revoke all on function
  public.clock_list(timestamptz)
  from public, anon;
revoke all on function public.clock_add(
  uuid, uuid, text, timestamptz,
  double precision, double precision,
  double precision, text)
  from public, anon;
grant execute on function public.can_clock()
  to authenticated;
grant execute on function
  public.clock_list(timestamptz)
  to authenticated;
grant execute on function public.clock_add(
  uuid, uuid, text, timestamptz,
  double precision, double precision,
  double precision, text)
  to authenticated;

insert into storage.buckets (id, name, public)
  values ('clock', 'clock', false)
  on conflict (id) do nothing;
drop policy if exists "clock add"
  on storage.objects;
create policy "clock add"
  on storage.objects
  for insert to authenticated
  with check (bucket_id = 'clock'
    and public.can_clock());
drop policy if exists "clock members"
  on storage.objects;
create policy "clock members"
  on storage.objects
  for all to authenticated
  using (bucket_id = 'clock'
    and public.is_private_member())
  with check (bucket_id = 'clock'
    and public.is_private_member());

notify pgrst, 'reload schema';
