-- Bennett pecans: live soil-probe readings from IrriCheck (Pulse).
-- Supabase fetches the readings every 15 minutes; the app reads them from probe_snap.
-- Replace PASTE_TOKEN_HERE with the IrriCheck token before running. Safe to run again.
create extension if not exists pg_net;
create extension if not exists pg_cron;

do $do$ declare sid uuid; begin
  select id into sid from vault.secrets where name = 'irricheck_token';
  if sid is null then perform vault.create_secret('PASTE_TOKEN_HERE', 'irricheck_token', 'IrriCheck API');
  else perform vault.update_secret(sid, 'PASTE_TOKEN_HERE'); end if;
end $do$;

create table if not exists public.probe_req (id bigint primary key, made_at timestamptz default now());
create table if not exists public.probe_snap (id int primary key default 1, data jsonb, fetched_at timestamptz);
create table if not exists public.probe_log (fetched_at timestamptz primary key, data jsonb);
alter table public.probe_req enable row level security;
alter table public.probe_snap enable row level security;
alter table public.probe_log enable row level security;
drop policy if exists "signed in read" on public.probe_snap;
create policy "signed in read" on public.probe_snap for select to authenticated using (true);
drop policy if exists "signed in read" on public.probe_log;
create policy "signed in read" on public.probe_log for select to authenticated using (true);
revoke all on public.probe_req, public.probe_snap, public.probe_log from anon;
grant select on public.probe_snap, public.probe_log to authenticated;

create or replace function public.probe_tick() returns timestamptz
language plpgsql security definer set search_path = public, extensions as $fn$
declare r record; res record; tok text; pend timestamptz; snap_at timestamptz;
begin
  for r in select id from public.probe_req order by made_at desc limit 5 loop
    select status_code, content into res from net._http_response where id = r.id;
    if found and res.status_code = 200 and left(res.content, 1) = '{' then
      insert into public.probe_snap (id, data, fetched_at) values (1, res.content::jsonb, now())
        on conflict (id) do update set data = excluded.data, fetched_at = excluded.fetched_at;
      if not exists (select 1 from public.probe_log where fetched_at > now() - interval '55 minutes') then
        insert into public.probe_log values (now(), res.content::jsonb);
      end if;
      delete from public.probe_req where id <= r.id;
      exit;
    end if;
  end loop;
  delete from public.probe_req where made_at < now() - interval '1 day';
  select max(made_at) into pend from public.probe_req;
  select fetched_at into snap_at from public.probe_snap where id = 1;
  if (pend is null or pend < now() - interval '60 seconds')
     and (snap_at is null or snap_at < now() - interval '5 minutes') then
    select decrypted_secret into tok from vault.decrypted_secrets where name = 'irricheck_token';
    insert into public.probe_req (id) values (net.http_get(
      url := 'https://irricheck.co.za/api/oliviershoek.php',
      headers := jsonb_build_object('Authorization', 'Bearer ' || tok),
      timeout_milliseconds := 20000));
  end if;
  return snap_at;
end $fn$;
revoke all on function public.probe_tick() from public, anon;
grant execute on function public.probe_tick() to authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'irricheck';
select cron.schedule('irricheck', '*/15 * * * *', 'select public.probe_tick()');
select public.probe_tick();
