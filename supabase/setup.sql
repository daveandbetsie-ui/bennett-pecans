-- Bennett pecans: one-time database setup. Paste into Supabase > SQL Editor > New query > Run.
create table if not exists public.obs (
  id uuid primary key default gen_random_uuid(),
  tree text, row_id text, cats text[] default '{}', sev text default 'med', note text,
  photos text[] default '{}', status text default 'open', fix text,
  obs_date date default current_date, lat double precision, lon double precision,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'), done_at timestamptz);
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  app_date date not null, type text, area text, blocks int[] default '{}', products jsonb default '[]',
  water text, applied_by text, note text,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));
create table if not exists public.rain (
  rain_date date primary key, mm numeric not null, note text,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  tree text not null, note_date date default current_date, body text not null,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));
create table if not exists public.docs (
  id uuid primary key default gen_random_uuid(),
  name text not null, kind text, orch text, doc_date date, note text, path text,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));

do $$ declare t text; begin
  foreach t in array array['obs','apps','rain','notes','docs'] loop
    execute format('alter table public.%I enable row level security', t);
    if to_regprocedure('public.my_farms()') is null then -- before farms.sql: anyone signed in; after it, farms.sql keeps each farm private
      execute format('drop policy if exists "signed in" on public.%I', t);
      execute format('create policy "signed in" on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null; end;
  end loop; end $$;

do $$ begin
  insert into storage.buckets (id, name, public) values ('photos','photos',false), ('docs','docs',false)
    on conflict (id) do nothing;
  if to_regprocedure('public.my_farms()') is null then
  drop policy if exists "signed in files" on storage.objects;
  create policy "signed in files" on storage.objects for all to authenticated
    using (bucket_id in ('photos','docs')) with check (bucket_id in ('photos','docs'));
  end if;
exception when others then raise notice 'storage step skipped: %', sqlerrm; end $$;
