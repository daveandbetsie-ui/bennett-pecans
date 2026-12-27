-- Draken Farming App: spray and fertiliser plans, SAPA product list, imported leaf sap results.
-- Run once in Supabase > SQL Editor. Safe to run again.
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  app_date date not null, type text, area text, blocks int[] default '{}', products jsonb default '[]',
  water text, applied_by text, note text,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(), title text, source text, plan_date date, area text default 'both',
  blocks int[], note text, status text default 'open', created_at timestamptz default now(),
  by_email text default (auth.jwt()->>'email'));
create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(), plan_id uuid references public.plans(id) on delete cascade,
  seq int, cat text, products jsonb, note text, status text default 'planned',
  done_app uuid, done_at timestamptz, done_by text, created_at timestamptz default now());
create table if not exists public.sapa_list (
  id uuid primary key default gen_random_uuid(), product text not null, active text, cat text,
  target text, rate text, reg_no text, src text, created_at timestamptz default now());
create table if not exists public.leaf_import (
  orch text, sample_date date, sym text, val text, std text, created_at timestamptz default now(),
  primary key (orch, sample_date, sym));
create table if not exists public.leaf_recs (
  orch text, rec_date date, sec text, product text, rate text, created_at timestamptz default now(),
  primary key (orch, rec_date, sec, product));
alter table public.apps add column if not exists plan_item uuid;
alter table public.apps add column if not exists target text;

do $do$ declare t text; begin
  foreach t in array array['apps','plans','plan_items','sapa_list','leaf_import','leaf_recs'] loop
    execute format('alter table public.%I enable row level security', t);
    if to_regprocedure('public.my_farms()') is null then -- before farms.sql: anyone signed in; after it, farms.sql keeps each farm private
      execute format('drop policy if exists "signed in" on public.%I', t);
      execute format('create policy "signed in" on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['apps','plans','plan_items'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null; end;
  end loop;
end $do$;

-- Sprayer, tank size, number of tanks and hectares for each application
alter table public.apps add column if not exists rig jsonb;
-- Shortlands recommendation kept with the plan, and planned water per pass
alter table public.plans add column if not exists rec jsonb;
alter table public.plan_items add column if not exists water numeric;
