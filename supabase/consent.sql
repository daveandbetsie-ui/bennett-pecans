
-- Draken Farming App: POPIA sign-off.
-- Run after clock.sql. Safe to run again.
create table if not exists public.wage_consents (
  id uuid primary key,
  worker uuid not null
    references public.wage_workers(id),
  name text not null,
  lang text not null,
  version text not null,
  photo boolean not null,
  card boolean not null,
  notice text not null,
  sig text not null,
  at timestamptz not null,
  witness text,
  received_at timestamptz default now());
alter table public.wage_consents
  enable row level security;
drop policy if exists "members read"
  on public.wage_consents;
create policy "members read"
  on public.wage_consents
  for select to authenticated
  using (public.is_private_member());
revoke all on public.wage_consents
  from anon, authenticated;
grant select on public.wage_consents
  to authenticated;
-- lets the app clear a deleted photo
grant update (path) on public.clock_events
  to authenticated;

-- Latest choice for each worker
create or replace function public.consent_list()
returns jsonb language plpgsql stable
security definer set search_path = public
as $fn$
begin
  if not can_clock() then
    raise exception 'not allowed';
  end if;
  return (select coalesce(jsonb_agg(
    jsonb_build_object('id', c.id,
      'worker', c.worker, 'photo', c.photo,
      'card', c.card, 'at', c.at)),
    '[]'::jsonb)
    from (select distinct on (worker) *
      from wage_consents
      order by worker, at desc,
        received_at desc) c);
end $fn$;

create or replace function public.consent_add(
  p_id uuid, p_worker uuid, p_lang text,
  p_version text, p_photo boolean,
  p_card boolean, p_notice text,
  p_sig text, p_at timestamptz)
returns void language plpgsql
security definer set search_path = public
as $fn$
begin
  if not can_clock() then
    raise exception 'not allowed';
  end if;
  insert into wage_consents (id, worker, name,
    lang, version, photo, card, notice, sig,
    at, witness)
  select p_id, w.id, w.name, p_lang,
    p_version, p_photo, p_card,
    left(p_notice, 8000), left(p_sig, 200000),
    least(p_at, now()),
    lower(auth.jwt()->>'email')
  from wage_workers w where w.id = p_worker
  on conflict (id) do nothing;
end $fn$;

revoke all on function public.consent_list()
  from public, anon;
revoke all on function public.consent_add(
  uuid, uuid, text, text, boolean, boolean,
  text, text, timestamptz)
  from public, anon;
grant execute on function
  public.consent_list() to authenticated;
grant execute on function public.consent_add(
  uuid, uuid, text, text, boolean, boolean,
  text, text, timestamptz)
  to authenticated;

notify pgrst, 'reload schema';
