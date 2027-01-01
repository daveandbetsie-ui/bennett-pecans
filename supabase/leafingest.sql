create or replace function public.ingest_leaf(k text, vals jsonb, recs jsonb, plan jsonb default null, items jsonb default null)
returns text language plpgsql security definer set search_path = public as '
declare x jsonb; nv int := 0; nr int := 0; pid uuid; msg text := '''';
begin
  if k is null or k <> (select decrypted_secret from vault.decrypted_secrets where name = ''ingest_key'') then
    raise exception ''not allowed''; end if;
  for x in select * from jsonb_array_elements(coalesce(vals, ''[]'')) loop
    insert into public.leaf_import (orch, sample_date, sym, val, std) values (x->>''orch'', (x->>''sample_date'')::date, x->>''sym'', x->>''val'', x->>''std'')
      on conflict (orch, sample_date, sym) do update set val = excluded.val, std = excluded.std; nv := nv + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(recs, ''[]'')) loop
    insert into public.leaf_recs (orch, rec_date, sec, product, rate) values (x->>''orch'', (x->>''rec_date'')::date, x->>''sec'', x->>''product'', x->>''rate'')
      on conflict (orch, rec_date, sec, product) do update set rate = excluded.rate; nr := nr + 1;
  end loop;
  if plan is not null then
    select id into pid from public.plans where title = plan->>''title'' and coalesce(farm_id, ''draken'') = ''draken'' limit 1;
    if pid is null then
      insert into public.plans select * from jsonb_populate_record(null::public.plans, plan || jsonb_build_object(''created_at'', now(), ''farm_id'', ''draken''));
      for x in select * from jsonb_array_elements(coalesce(items, ''[]'')) loop
        insert into public.plan_items select * from jsonb_populate_record(null::public.plan_items, x || jsonb_build_object(''created_at'', now(), ''farm_id'', ''draken''));
      end loop;
      msg := '', plan made with '' || jsonb_array_length(coalesce(items, ''[]'')) || '' passes'';
    else msg := '', plan already there (not changed)''; end if;
  end if;
  return nv || '' results and '' || nr || '' recommendation lines saved'' || msg;
end ';
revoke all on function public.ingest_leaf(text, jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.ingest_leaf(text, jsonb, jsonb, jsonb, jsonb) to anon, authenticated;
select 'Done: leaf loading is ready' as result;
