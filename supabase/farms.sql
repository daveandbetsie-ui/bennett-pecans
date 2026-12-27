-- Draken Farming App: more than one farm in the same app.
-- Paste into Supabase > SQL Editor > New query > Run. Safe to run again.
-- Each farm sees only its own entries. A farm owner can offer to share a farm with someone else,
-- and it only opens for them once they accept. Ideas for new parts of the app are shared by all farms.
-- Everyone who can sign in today becomes part of Draken Farming. Dave and Betsie become its owners.

create table if not exists public.farms (
  id text primary key, name text not null, created_at timestamptz not null default now());
create table if not exists public.farm_members (
  farm_id text not null references public.farms(id) on delete cascade, email text not null,
  role text not null default 'member' check (role in ('owner', 'member', 'guest')),
  added_at timestamptz not null default now(), primary key (farm_id, email));
create table if not exists public.farm_invites (
  id uuid primary key default gen_random_uuid(), farm_id text not null references public.farms(id) on delete cascade,
  email text not null, role text not null default 'guest' check (role in ('member', 'guest')),
  invited_by text not null, status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(), answered_at timestamptz);
create table if not exists public.module_ideas (
  id uuid primary key default gen_random_uuid(), module text not null, idea text not null,
  by_name text, by_email text not null default lower(auth.jwt()->>'email'), created_at timestamptz not null default now());

-- Who may start a farm of their own (family). Draken owners add people from the app.
create table if not exists public.farm_creators (email text primary key, added_by text, added_at timestamptz not null default now());

insert into public.farms (id, name) values ('draken', 'Draken Farming') on conflict (id) do nothing;
-- Only the first time this runs: everyone who can sign in today joins Draken Farming.
-- (Later sign-ups don't. They join a farm when its owner invites them and they accept.)
insert into public.farm_members (farm_id, email, role)
  select 'draken', lower(u.email), 'member' from auth.users u
  where u.email is not null and lower(u.email) not in ('kotiedt@gmail.com', 'elsadt@gmail.com')
    and not exists (select 1 from public.farm_members where farm_id = 'draken')
  on conflict (farm_id, email) do nothing;
insert into public.farm_creators (email, added_by) values ('kotiedt@gmail.com', 'setup'), ('elsadt@gmail.com', 'setup')
  on conflict (email) do nothing;
do $$ begin
  update public.farm_members m set role = 'owner'
    where m.farm_id = 'draken' and lower(m.email) in (select lower(email) from public.private_members);
exception when others then raise notice 'owner step skipped: %', sqlerrm; end $$;

create or replace function public.my_farms() returns setof text
language sql stable security definer set search_path = public as $fn$
  select farm_id from farm_members where email = lower(auth.jwt()->>'email');
$fn$;
create or replace function public.is_farm_id(f text) returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from farms where id = f);
$fn$;
create or replace function public.is_farm_owner(f text) returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from farm_members where farm_id = f and email = lower(auth.jwt()->>'email') and role = 'owner');
$fn$;

alter table public.farms enable row level security;
alter table public.farm_members enable row level security;
alter table public.farm_invites enable row level security;
alter table public.module_ideas enable row level security;
alter table public.farm_creators enable row level security;
revoke all on public.farm_creators from anon, authenticated;
grant select on public.farm_creators to authenticated;
drop policy if exists "draken owners" on public.farm_creators;
create policy "draken owners" on public.farm_creators for select to authenticated using (public.is_farm_owner('draken') or email = lower(auth.jwt()->>'email'));
revoke all on public.farms, public.farm_members, public.farm_invites, public.module_ideas from anon, authenticated;
grant select on public.farms, public.farm_members, public.farm_invites to authenticated;
grant select, insert, delete on public.module_ideas to authenticated;
drop policy if exists "my farms" on public.farms;
create policy "my farms" on public.farms for select to authenticated
  using (id in (select public.my_farms()) or id in (select farm_id from public.farm_invites where email = lower(auth.jwt()->>'email') and status = 'pending'));
drop policy if exists "my farms" on public.farm_members;
create policy "my farms" on public.farm_members for select to authenticated using (farm_id in (select public.my_farms()));
drop policy if exists "mine or my farms" on public.farm_invites;
create policy "mine or my farms" on public.farm_invites for select to authenticated
  using (email = lower(auth.jwt()->>'email') or public.is_farm_owner(farm_id));
drop policy if exists "everyone reads" on public.module_ideas;
create policy "everyone reads" on public.module_ideas for select to authenticated using (true);
drop policy if exists "own ideas" on public.module_ideas;
create policy "own ideas" on public.module_ideas for insert to authenticated with check (by_email = lower(auth.jwt()->>'email'));
drop policy if exists "delete own ideas" on public.module_ideas;
create policy "delete own ideas" on public.module_ideas for delete to authenticated using (by_email = lower(auth.jwt()->>'email'));

-- Anyone signed in may start a farm of their own and becomes its owner.
create or replace function public.farm_create(p_name text) returns text
language plpgsql security definer set search_path = public as $fn$
declare e text := lower(auth.jwt()->>'email'); n text := left(trim(coalesce(p_name, '')), 60); fid text;
begin
  if e is null then raise exception 'sign in first'; end if;
  if n = '' then raise exception 'give the farm a name'; end if;
  if not exists (select 1 from farm_creators where email = e) and not is_farm_owner('draken') then
    raise exception 'ask Dave to allow you to start a farm'; end if;
  if (select count(*) from farm_members where email = e and role = 'owner') >= 5 then raise exception 'you already own 5 farms'; end if;
  fid := left(regexp_replace(lower(n), '[^a-z0-9]+', '-', 'g'), 24) || '-' || substr(md5(random()::text), 1, 6);
  insert into farms (id, name) values (fid, n);
  insert into farm_members (farm_id, email, role) values (fid, e, 'owner');
  return fid;
end $fn$;

create or replace function public.farm_rename(p_farm text, p_name text) returns void
language plpgsql security definer set search_path = public as $fn$
begin
  if not is_farm_owner(p_farm) then raise exception 'only the farm owner can do that'; end if;
  update farms set name = left(trim(p_name), 60) where id = p_farm and trim(coalesce(p_name, '')) <> '';
end $fn$;

create or replace function public.farm_allow_creator(p_email text, p_allow boolean default true) returns void
language plpgsql security definer set search_path = public as $fn$
declare e text := lower(trim(p_email));
begin
  if not is_farm_owner('draken') then raise exception 'only Dave or Betsie can do that'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'that email address does not look right'; end if;
  if p_allow then insert into farm_creators (email, added_by) values (e, lower(auth.jwt()->>'email')) on conflict (email) do nothing;
  else delete from farm_creators where email = e; end if;
end $fn$;
create or replace function public.can_create_farm() returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from farm_creators where email = lower(auth.jwt()->>'email')) or is_farm_owner('draken');
$fn$;

-- The owner offers the farm to someone. Nothing opens until that person accepts.
-- role 'member' = works on the farm (staff); 'guest' = family sharing.
create or replace function public.farm_invite(p_farm text, p_email text, p_role text default 'guest') returns void
language plpgsql security definer set search_path = public as $fn$
declare e text := lower(trim(p_email));
begin
  if not is_farm_owner(p_farm) then raise exception 'only the farm owner can share it'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'that email address does not look right'; end if;
  if exists (select 1 from farm_members where farm_id = p_farm and email = e) then raise exception 'that person can already open this farm'; end if;
  update farm_invites set status = 'cancelled', answered_at = now() where farm_id = p_farm and email = e and status = 'pending';
  insert into farm_invites (farm_id, email, role, invited_by) values (p_farm, e, case when p_role = 'member' then 'member' else 'guest' end, lower(auth.jwt()->>'email'));
end $fn$;

create or replace function public.farm_answer(p_invite uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $fn$
declare e text := lower(auth.jwt()->>'email'); r farm_invites;
begin
  select * into r from farm_invites where id = p_invite and email = e and status = 'pending';
  if r.id is null then raise exception 'that invitation is no longer open'; end if;
  update farm_invites set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now() where id = r.id;
  if p_accept then insert into farm_members (farm_id, email, role) values (r.farm_id, e, r.role) on conflict (farm_id, email) do nothing; end if;
end $fn$;

create or replace function public.farm_cancel_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $fn$
begin
  update farm_invites set status = 'cancelled', answered_at = now()
  where id = p_invite and status = 'pending' and is_farm_owner(farm_id);
end $fn$;

-- The owner can take someone off the farm; anyone can leave a farm they don't own.
create or replace function public.farm_remove(p_farm text, p_email text) returns void
language plpgsql security definer set search_path = public as $fn$
declare me text := lower(auth.jwt()->>'email'); e text := lower(trim(p_email));
begin
  if e <> me and not is_farm_owner(p_farm) then raise exception 'only the farm owner can do that'; end if;
  if exists (select 1 from farm_members where farm_id = p_farm and email = e and role = 'owner')
     and (select count(*) from farm_members where farm_id = p_farm and role = 'owner') <= 1 then
    raise exception 'a farm must keep at least one owner'; end if;
  delete from farm_members where farm_id = p_farm and email = e;
end $fn$;

revoke all on function public.my_farms(), public.is_farm_id(text), public.is_farm_owner(text), public.farm_create(text), public.farm_rename(text, text),
  public.farm_invite(text, text, text), public.farm_answer(uuid, boolean), public.farm_cancel_invite(uuid), public.farm_remove(text, text), public.farm_allow_creator(text, boolean), public.can_create_farm() from public, anon;
grant execute on function public.my_farms(), public.is_farm_id(text), public.is_farm_owner(text), public.farm_create(text), public.farm_rename(text, text),
  public.farm_invite(text, text, text), public.farm_answer(uuid, boolean), public.farm_cancel_invite(uuid), public.farm_remove(text, text), public.farm_allow_creator(text, boolean), public.can_create_farm() to authenticated;

-- Every shared table gets a farm. What is already there belongs to Draken Farming.
do $$ declare t text; p record; begin
  foreach t in array array['obs','apps','rain','notes','docs','plans','plan_items','leaf_import','leaf_recs','irr_log'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I add column if not exists farm_id text not null default %L references public.farms(id)', t, 'draken');
    execute format('create index if not exists %I on public.%I (farm_id)', t || '_farm_idx', t);
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy "farm members" on public.%I for all to authenticated using (farm_id in (select public.my_farms())) with check (farm_id in (select public.my_farms()))', t);
  end loop;
end $$;

-- Rain is keyed by date, so each farm needs its own row per day.
do $$ begin
  if to_regclass('public.rain') is not null and exists (select 1 from pg_constraint where conrelid = 'public.rain'::regclass and contype = 'p'
      and array_length(conkey, 1) = 1) then
    alter table public.rain drop constraint if exists rain_pkey;
    alter table public.rain add primary key (farm_id, rain_date);
  end if;
exception when others then raise notice 'rain key step skipped: %', sqlerrm; end $$;

-- Parts of the app that so far exist only for Draken Farming stay Draken-only.
do $$ declare t text; begin
  foreach t in array array['wage_workers','wage_days','clock_staff','clock_events','wage_consents','probe_req','probe_snap','probe_log','phone_share','phone_pos','pdocs','private_members'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "draken only" on public.%I', t);
    execute format('create policy "draken only" on public.%I as restrictive for all to authenticated using (%L in (select public.my_farms())) with check (%L in (select public.my_farms()))', t, 'draken', 'draken');
  end loop;
end $$;

-- Photos and documents: new farms keep their files in a folder named after the farm. Older files belong to Draken.
do $$ begin
  drop policy if exists "signed in files" on storage.objects;
  drop policy if exists "farm files" on storage.objects;
  create policy "farm files" on storage.objects for all to authenticated
    using (bucket_id in ('photos','docs') and (
      (storage.foldername(name))[1] in (select public.my_farms())
      or (not public.is_farm_id(coalesce((storage.foldername(name))[1], '')) and 'draken' in (select public.my_farms()))))
    with check (bucket_id in ('photos','docs') and (
      (storage.foldername(name))[1] in (select public.my_farms())
      or (not public.is_farm_id(coalesce((storage.foldername(name))[1], '')) and 'draken' in (select public.my_farms()))));
exception when others then raise notice 'storage step skipped: %', sqlerrm; end $$;

do $$ begin
  alter publication supabase_realtime add table public.module_ideas;
exception when others then null; end $$;
notify pgrst, 'reload schema';
select 'Done: ' || (select count(*) from public.farm_members where farm_id = 'draken') || ' people are on Draken Farming' as result;
