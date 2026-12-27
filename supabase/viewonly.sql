alter table public.farm_members drop constraint if exists farm_members_role_check;
alter table public.farm_members add constraint farm_members_role_check check (role in ('owner', 'member', 'guest', 'viewer'));
alter table public.farm_invites drop constraint if exists farm_invites_role_check;
alter table public.farm_invites add constraint farm_invites_role_check check (role in ('member', 'guest', 'viewer'));

create or replace function public.my_edit_farms() returns setof text language sql stable security definer set search_path = public as '
  select farm_id from farm_members where email = lower(auth.jwt()->>''email'') and role <> ''viewer'';
';

create or replace function public.farm_invite(p_farm text, p_email text, p_role text default 'viewer') returns void
language plpgsql security definer set search_path = public as '
declare e text := lower(trim(p_email));
begin
  if not is_farm_owner(p_farm) then raise exception ''only the farm owner can share it''; end if;
  if e !~ ''^[^@\s]+@[^@\s]+\.[^@\s]+$'' then raise exception ''that email address does not look right''; end if;
  if exists (select 1 from farm_members where farm_id = p_farm and email = e) then raise exception ''that person can already open this farm''; end if;
  update farm_invites set status = ''cancelled'', answered_at = now() where farm_id = p_farm and email = e and status = ''pending'';
  insert into farm_invites (farm_id, email, role, invited_by) values (p_farm, e, case when p_role in (''member'', ''guest'') then p_role else ''viewer'' end, lower(auth.jwt()->>''email''));
end ';

create or replace function public.farm_set_role(p_farm text, p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as '
declare e text := lower(trim(p_email));
begin
  if not is_farm_owner(p_farm) then raise exception ''only the farm owner can change this''; end if;
  if p_role not in (''member'', ''guest'', ''viewer'') then raise exception ''unknown role''; end if;
  update farm_members set role = p_role where farm_id = p_farm and email = e and role <> ''owner'';
  update farm_invites set role = p_role where farm_id = p_farm and email = e and status = ''pending'';
end ';

grant execute on function public.my_edit_farms() to authenticated;
grant execute on function public.farm_set_role(text, text, text) to authenticated;

update public.farm_members set role = 'viewer' where farm_id = 'draken' and email in ('kotiedt@gmail.com', 'elsadt@gmail.com') and role <> 'owner';
update public.farm_invites set role = 'viewer' where farm_id = 'draken' and email in ('kotiedt@gmail.com', 'elsadt@gmail.com') and status = 'pending';

do '
declare t text;
begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
    where c.table_schema = ''public'' and c.column_name = ''farm_id'' and x.table_type = ''BASE TABLE''
      and c.table_name not in (''farms'', ''farm_members'', ''farm_invites'', ''farm_creators'', ''module_ideas'', ''doctor_req'')
  loop
    execute format(''drop policy if exists "no viewer add" on public.%I'', t);
    execute format(''drop policy if exists "no viewer change" on public.%I'', t);
    execute format(''drop policy if exists "no viewer delete" on public.%I'', t);
    execute format(''create policy "no viewer add" on public.%I as restrictive for insert to authenticated with check (farm_id in (select public.my_edit_farms()))'', t);
    execute format(''create policy "no viewer change" on public.%I as restrictive for update to authenticated using (farm_id in (select public.my_edit_farms())) with check (farm_id in (select public.my_edit_farms()))'', t);
    execute format(''create policy "no viewer delete" on public.%I as restrictive for delete to authenticated using (farm_id in (select public.my_edit_farms()))'', t);
  end loop;
  foreach t in array array[''wage_workers'',''wage_days'',''clock_staff'',''clock_events'',''wage_consents'',''probe_req'',''probe_snap'',''probe_log'',''phone_share'',''phone_pos'',''pdocs'',''private_members'']
  loop
    if to_regclass(''public.'' || t) is not null then
      execute format(''drop policy if exists "draken only" on public.%I'', t);
      execute format(''create policy "draken only" on public.%I as restrictive for all to authenticated using (%L in (select public.my_edit_farms())) with check (%L in (select public.my_edit_farms()))'', t, ''draken'', ''draken'');
    end if;
  end loop;
end ';

do ' begin
  drop policy if exists "no viewer files add" on storage.objects;
  drop policy if exists "no viewer files change" on storage.objects;
  drop policy if exists "no viewer files delete" on storage.objects;
  create policy "no viewer files add" on storage.objects as restrictive for insert to authenticated
    with check (bucket_id not in (''photos'',''docs'') or (storage.foldername(name))[1] in (select public.my_edit_farms())
      or (not public.is_farm_id(coalesce((storage.foldername(name))[1], '''')) and ''draken'' in (select public.my_edit_farms())));
  create policy "no viewer files change" on storage.objects as restrictive for update to authenticated
    using (bucket_id not in (''photos'',''docs'') or (storage.foldername(name))[1] in (select public.my_edit_farms())
      or (not public.is_farm_id(coalesce((storage.foldername(name))[1], '''')) and ''draken'' in (select public.my_edit_farms())));
  create policy "no viewer files delete" on storage.objects as restrictive for delete to authenticated
    using (bucket_id not in (''photos'',''docs'') or (storage.foldername(name))[1] in (select public.my_edit_farms())
      or (not public.is_farm_id(coalesce((storage.foldername(name))[1], '''')) and ''draken'' in (select public.my_edit_farms())));
exception when others then raise notice ''storage step skipped: %'', sqlerrm; end ';

select 'Done: view only is ready. Kotie and Elsa on Draken: ' || coalesce((select string_agg(email || ' = ' || role, ', ') from public.farm_members where farm_id = 'draken' and email in ('kotiedt@gmail.com', 'elsadt@gmail.com')), 'not joined yet') || ' | waiting: ' || coalesce((select string_agg(email || ' = ' || role, ', ') from public.farm_invites where farm_id = 'draken' and status = 'pending'), 'none') as result;
