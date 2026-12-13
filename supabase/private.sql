-- Bennett pecans: private section for Dave and Betsie only.
-- Paste into Supabase > SQL Editor > New query > Run. Safe to run again.
-- The two emails below must be exactly the logins in Authentication > Users.

create table if not exists public.private_members (email text primary key);
insert into public.private_members (email) values
  ('daveandbetsie@gmail.com'),
  ('bennettbetsie0@gmail.com')
on conflict do nothing;

alter table public.private_members enable row level security;
revoke all on public.private_members from anon, authenticated;

create or replace function public.is_private_member() returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.private_members
                 where lower(email) = lower(coalesce(auth.jwt()->>'email', '')));
$fn$;
revoke all on function public.is_private_member() from public, anon;
grant execute on function public.is_private_member() to authenticated;

create table if not exists public.pdocs (
  id uuid primary key default gen_random_uuid(),
  name text not null, kind text, doc_date date, note text, path text,
  created_at timestamptz default now(), by_email text default (auth.jwt()->>'email'));
alter table public.pdocs enable row level security;
drop policy if exists "members only" on public.pdocs;
create policy "members only" on public.pdocs for all to authenticated
  using (public.is_private_member()) with check (public.is_private_member());
revoke all on public.pdocs from anon;
grant select, insert, update, delete on public.pdocs to authenticated;

do $do$ begin
  insert into storage.buckets (id, name, public) values ('private', 'private', false)
    on conflict (id) do nothing;
  drop policy if exists "members only files" on storage.objects;
  create policy "members only files" on storage.objects for all to authenticated
    using (bucket_id = 'private' and public.is_private_member())
    with check (bucket_id = 'private' and public.is_private_member());
exception when others then raise notice 'storage step skipped: %', sqlerrm; end $do$;
