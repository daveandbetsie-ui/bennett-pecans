-- Draken Farming App: wages sheet.
-- Only Dave and Betsie can see it.
-- Safe to run again.
create table if not exists public.wage_workers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  rate numeric not null default 220,
  active boolean not null default true,
  created_at timestamptz default now());

create table if not exists public.wage_days (
  id text primary key,
  worker uuid not null
    references public.wage_workers(id),
  day date not null,
  work text not null
    check (work in ('cattle', 'pecan')),
  rate numeric not null,
  unique (worker, day));

alter table public.wage_workers
  enable row level security;
alter table public.wage_days
  enable row level security;

drop policy if exists "members only"
  on public.wage_workers;
create policy "members only"
  on public.wage_workers
  for all to authenticated
  using (public.is_private_member())
  with check (public.is_private_member());

drop policy if exists "members only"
  on public.wage_days;
create policy "members only"
  on public.wage_days
  for all to authenticated
  using (public.is_private_member())
  with check (public.is_private_member());

revoke all on public.wage_workers from anon;
revoke all on public.wage_days from anon;
grant select, insert, update, delete
  on public.wage_workers to authenticated;
grant select, insert, update, delete
  on public.wage_days to authenticated;

notify pgrst, 'reload schema';
