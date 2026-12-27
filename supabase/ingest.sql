-- Lets the daily Pulse reading write rainfall and irrigation figures, and nothing else.
create table if not exists public.irr_log (
  irr_date date, block int, amount numeric, unit text default 'L/tree', note text,
  created_at timestamptz default now(), primary key (irr_date, block));
alter table public.irr_log enable row level security;
do $$ begin if to_regprocedure('public.my_farms()') is null then
  drop policy if exists "signed in" on public.irr_log;
  create policy "signed in" on public.irr_log for all to authenticated using (true) with check (true);
end if; end $$;
grant select, insert, update, delete on public.irr_log to authenticated;
revoke all on public.irr_log from anon;

do $do$ declare sid uuid; begin
  select id into sid from vault.secrets where name = 'ingest_key';
  if sid is null then perform vault.create_secret('KEY_PLACEHOLDER', 'ingest_key', 'Daily Pulse reading');
  else perform vault.update_secret(sid, 'KEY_PLACEHOLDER'); end if;
end $do$;

create or replace function public.ingest_pulse(k text, rain jsonb, irr jsonb)
returns text language plpgsql security definer set search_path = public as $fn$
declare x jsonb; n int := 0;
begin
  if k is null or k <> (select decrypted_secret from vault.decrypted_secrets where name = 'ingest_key') then
    raise exception 'not allowed'; end if;
  for x in select * from jsonb_array_elements(coalesce(rain, '[]')) loop
    insert into public.rain (rain_date, mm, note) values ((x->>'d')::date, (x->>'mm')::numeric, 'Block 2 gauge (Pulse)')
      on conflict (rain_date) do update set mm = excluded.mm, note = excluded.note; n := n + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(irr, '[]')) loop
    insert into public.irr_log (irr_date, block, amount, note) values ((x->>'d')::date, (x->>'b')::int, (x->>'v')::numeric, 'Pulse flow meter, litres per tree')
      on conflict (irr_date, block) do update set amount = excluded.amount; n := n + 1;
  end loop;
  return n || ' saved';
end $fn$;
revoke all on function public.ingest_pulse(text, jsonb, jsonb) from public;
grant execute on function public.ingest_pulse(text, jsonb, jsonb) to anon, authenticated;
