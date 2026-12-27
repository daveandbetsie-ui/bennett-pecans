create table if not exists public.cattle_treat (
  id uuid primary key default gen_random_uuid(), farm_id text not null default 'draken' references public.farms(id),
  treat_date date not null default current_date, owner text, tag text, condition text, signs text, temp numeric, weight numeric,
  product text, dose text, route text, withdraw_days int, safe_date date, follow_up date, note text, by_name text,
  photos text[] not null default '{}', status text not null default 'done', parent uuid, created_at timestamptz not null default now());
alter table public.cattle_treat add column if not exists status text not null default 'done';
alter table public.cattle_treat add column if not exists parent uuid;
create index if not exists cattle_treat_farm_idx on public.cattle_treat (farm_id);
alter table public.cattle_treat enable row level security;
revoke all on public.cattle_treat from anon;
grant select, insert, update, delete on public.cattle_treat to authenticated;
drop policy if exists "farm members" on public.cattle_treat;
create policy "farm members" on public.cattle_treat for all to authenticated
  using (farm_id in (select public.my_farms())) with check (farm_id in (select public.my_farms()));

create table if not exists public.doctor_req (
  id uuid primary key default gen_random_uuid(), farm_id text references public.farms(id), email text not null,
  part text, net_id bigint, status text not null default 'pending', answer text, created_at timestamptz not null default now());
alter table public.doctor_req enable row level security;
revoke all on public.doctor_req from anon, authenticated;
grant select on public.doctor_req to authenticated;
drop policy if exists "own" on public.doctor_req;
create policy "own" on public.doctor_req for select to authenticated using (email = lower(auth.jwt()->>'email'));

create or replace function public.doctor_ask(p_farm text, p_img text, p_part text, p_prompt text) returns uuid
language plpgsql security definer set search_path = public, extensions as '
declare e text := lower(auth.jwt()->>''email''); k text; nid bigint; rid uuid;
begin
  if e is null then raise exception ''sign in first''; end if;
  if p_farm is null or p_farm not in (select my_farms()) then raise exception ''not your farm''; end if;
  if (select count(*) from doctor_req where email = e and created_at > now() - interval ''1 day'') >= 40 then
    raise exception ''daily limit of 40 diagnoses reached, try again tomorrow''; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = ''anthropic_key'' order by created_at desc limit 1;
  k := regexp_replace(coalesce(k, ''''), ''\s'', '''', ''g'');
  if k = '''' then raise exception ''the Tree Doctor key has not been set up yet''; end if;
  nid := net.http_post(
    url := ''https://api.anthropic.com/v1/messages'',
    body := jsonb_build_object(''model'', ''claude-sonnet-5-5'', ''max_tokens'', 1500,
      ''system'', ''You are Tree Doctor, a careful farm adviser for pecan orchards and cattle in KwaZulu-Natal, South Africa. Look at the photo and the farmer''''s note. First say plainly whether anything is actually wrong; healthy or normal-for-the-stage is a valid answer and you must not invent a problem. If something is wrong, give the most likely cause, how sure you are, what else it could be, how serious it is, and practical steps. Name products registered in South Africa where relevant and say to check the label and the agronomist or vet. Short paragraphs and bullet points, plain English, no more than 250 words.'',
      ''messages'', jsonb_build_array(jsonb_build_object(''role'', ''user'', ''content'', jsonb_build_array(
        jsonb_build_object(''type'', ''image'', ''source'', jsonb_build_object(''type'', ''base64'', ''media_type'', ''image/jpeg'', ''data'', p_img)),
        jsonb_build_object(''type'', ''text'', ''text'', left(p_prompt, 3000)))))),
    headers := jsonb_build_object(''x-api-key'', k, ''anthropic-version'', ''2023-06-01'', ''content-type'', ''application/json''),
    timeout_milliseconds := 90000);
  insert into doctor_req (farm_id, email, part, net_id) values (p_farm, e, left(p_part, 40), nid) returning id into rid;
  return rid;
end';

create or replace function public.doctor_result(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as '
declare e text := lower(auth.jwt()->>''email''); q doctor_req; r record; j jsonb; a text;
begin
  select * into q from doctor_req where id = p_id and email = e;
  if q.id is null then return jsonb_build_object(''status'', ''error'', ''message'', ''not found''); end if;
  if q.status <> ''pending'' then return jsonb_build_object(''status'', q.status, ''answer'', q.answer); end if;
  select status_code, content, error_msg, timed_out into r from net._http_response where id = q.net_id;
  if not found then
    if q.created_at < now() - interval ''3 minutes'' then
      update doctor_req set status = ''error'', answer = ''No answer came back. Try again.'' where id = q.id;
      return jsonb_build_object(''status'', ''error'', ''answer'', ''No answer came back. Try again.''); end if;
    return jsonb_build_object(''status'', ''pending''); end if;
  begin j := r.content::jsonb; exception when others then j := null; end;
  if r.status_code = 200 and j is not null then
    select string_agg(x->>''text'', E''\n'') into a from jsonb_array_elements(j->''content'') x where x->>''type'' = ''text'';
    update doctor_req set status = ''done'', answer = a where id = q.id;
    return jsonb_build_object(''status'', ''done'', ''answer'', a); end if;
  a := coalesce(j->''error''->>''message'', r.error_msg, case when r.timed_out then ''timed out'' end, ''error '' || r.status_code);
  update doctor_req set status = ''error'', answer = a where id = q.id;
  return jsonb_build_object(''status'', ''error'', ''answer'', a);
end';

create or replace function public.doctor_set_key(p_key text) returns text
language plpgsql security definer set search_path = public as '
declare k text := regexp_replace(coalesce(p_key, ''''), ''\s'', '''', ''g''); sid uuid;
begin
  if not is_farm_owner(''draken'') then raise exception ''only Dave or Betsie can do that''; end if;
  if k !~ ''^sk-ant-'' or length(k) < 40 then raise exception ''that does not look like a Claude key (it should start with sk-ant-)''; end if;
  select id into sid from vault.secrets where name = ''anthropic_key'' limit 1;
  if sid is null then perform vault.create_secret(k, ''anthropic_key''); else perform vault.update_secret(sid, k); end if;
  return ''saved'';
end';
create or replace function public.doctor_key_ok() returns boolean
language sql stable security definer set search_path = public as '
  select exists (select 1 from vault.decrypted_secrets where name = ''anthropic_key'' and regexp_replace(decrypted_secret, ''\s'', '''', ''g'') ~ ''^sk-ant-'');
';
revoke all on function public.doctor_ask(text, text, text, text), public.doctor_result(uuid), public.doctor_set_key(text), public.doctor_key_ok() from public, anon;
grant execute on function public.doctor_ask(text, text, text, text), public.doctor_result(uuid), public.doctor_set_key(text), public.doctor_key_ok() to authenticated;
do 'begin alter publication supabase_realtime add table public.cattle_treat; exception when others then null; end';
notify pgrst, 'reload schema';
select 'Done: cattle treatments and Tree Doctor are set up' as result;
