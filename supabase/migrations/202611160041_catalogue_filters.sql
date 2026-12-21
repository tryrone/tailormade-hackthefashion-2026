-- Filter before pagination. Defaulted arguments preserve existing client requests.
drop function public.style_workspace(uuid,timestamptz,uuid,uuid,boolean,timestamptz,uuid);
create function public.style_workspace(detail_id uuid default null, before_time timestamptz default null,
 before_id uuid default null, look_id uuid default null, saved_only boolean default false,
 looks_before_time timestamptz default null, looks_before_id uuid default null,
 search_text text default null, category_filter text default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid();a boolean:=is_admin();reqs uuid[];looks uuid[];request_cursor jsonb;look_cursor jsonb;begin
 if uid is null or not active_account() then raise exception 'Active account required.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 select array_agg(id) into reqs from(select id from sourcing_requests where (customer_id=uid or a)
 and (detail_id is null or id=detail_id)
 and (before_time is null or created_at<before_time or (created_at=before_time and id<before_id))
 order by created_at desc,id desc limit 51) t;
 if cardinality(reqs)>50 then
  select jsonb_build_object('time',created_at,'id',id) into request_cursor from sourcing_requests where id=reqs[50];
  reqs:=reqs[1:50];
 end if;
 if length(coalesce(search_text,''))>200 or (category_filter is not null and category_filter not in ('Occasion wear','Everyday favourites','Weekend plans','Accessories')) then raise exception 'Invalid catalogue filter.';end if;
 select array_agg(id) into looks from(select id from style_looks l where (published or a)
 and (look_id is null or id=look_id)
 and (nullif(trim(search_text),'') is null or strpos(lower(l.title||' '||l.description||' '||l.category),lower(trim(search_text)))>0)
 and (category_filter is null or case category_filter when 'Occasion wear' then l.category='dress' when 'Everyday favourites' then l.category in ('shirt','trousers') when 'Weekend plans' then l.category='matching_set' when 'Accessories' then l.category='accessory' else false end)
 and (not saved_only or exists(select 1 from style_saves s where s.user_id=uid and s.look_id=l.id))
 and (looks_before_time is null or updated_at<looks_before_time or (updated_at=looks_before_time and id<looks_before_id))
 order by updated_at desc,id desc limit 101) t;
 if cardinality(looks)>100 then
  select jsonb_build_object('time',updated_at,'id',id) into look_cursor from style_looks where id=looks[100];
  looks:=looks[1:100];
 end if;
 return jsonb_build_object(
 'next_requests',request_cursor,'next_looks',look_cursor,
 'looks',coalesce((select jsonb_agg(to_jsonb(l) order by l.updated_at desc,l.id desc) from style_looks l where id=any(looks)),'[]'),
 'saved_ids',coalesce((select jsonb_agg(s.look_id) from style_saves s where s.user_id=uid),'[]'),
 'requests',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc) from sourcing_requests r where id=any(reqs)),'[]'),
 'options',coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at desc) from sourcing_options o where request_id=any(reqs) and (published or a)),'[]'),
 'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from (select * from sourcing_messages where request_id=any(reqs) and (detail_id is null or request_id=detail_id) order by created_at desc,id desc limit 100) m),'[]'));
end $$;
revoke all on function public.style_workspace(uuid,timestamptz,uuid,uuid,boolean,timestamptz,uuid,text,text) from public,anon;
grant execute on function public.style_workspace(uuid,timestamptz,uuid,uuid,boolean,timestamptz,uuid,text,text) to authenticated;
