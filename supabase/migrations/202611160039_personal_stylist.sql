-- Real, operator-curated discovery and sourcing. Independent of paid custom-order state.
create table public.style_looks (
 id uuid primary key default gen_random_uuid(), title text not null check(length(trim(title)) between 3 and 120),
 category text not null check(category in ('dress','shirt','trousers','matching_set','accessory')),
 description text not null default '' check(length(description)<=3000), image_url text not null default '',
 published boolean not null default false, created_by uuid not null references public.profiles,
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp()
);
create table public.style_saves (
 user_id uuid not null references public.profiles,look_id uuid not null references public.style_looks on delete cascade,
 created_at timestamptz not null default clock_timestamp(),primary key(user_id,look_id)
);
create table public.sourcing_requests (
 id uuid primary key, customer_id uuid not null references public.profiles,
 title text not null check(length(trim(title)) between 3 and 120), brief text not null check(length(trim(brief)) between 5 and 3000),
 size text not null check(length(trim(size)) between 1 and 80),budget_kobo bigint not null check(budget_kobo between 100 and 1000000000),
 desired_date date not null, reference_path text unique, reference_url text not null default '',
 status text not null default 'requested' check(status in ('requested','options_ready','selected','closed')),
 selected_option_id uuid, revision integer not null default 1,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp()
);
create table public.sourcing_options (
 id uuid primary key,request_id uuid not null references public.sourcing_requests on delete cascade,
 title text not null check(length(trim(title)) between 3 and 120),retailer text not null check(length(trim(retailer)) between 2 and 120),
 retailer_url text not null,image_url text not null default '',size text not null check(length(trim(size)) between 1 and 80),
 price_kobo bigint not null check(price_kobo between 100 and 1000000000),delivery_notes text not null default '' check(length(delivery_notes)<=2000),
 published boolean not null default false,created_at timestamptz not null default clock_timestamp()
);
alter table public.sourcing_requests add foreign key(selected_option_id) references public.sourcing_options;
create table public.sourcing_messages (
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.sourcing_requests on delete cascade,
 sender_id uuid not null references public.profiles,body text not null check(length(trim(body)) between 1 and 5000),
 created_at timestamptz not null default clock_timestamp()
);
create table public.style_receipts (
 user_id uuid not null references public.profiles,request_id uuid not null,action text not null,payload jsonb not null,result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),primary key(user_id,request_id)
);
create index sourcing_customer_time on public.sourcing_requests(customer_id,created_at desc,id desc);
create index sourcing_messages_request on public.sourcing_messages(request_id,created_at desc);
create index sourcing_options_request on public.sourcing_options(request_id);

-- No direct writes, including for administrators. Every mutation passes the same account/MFA gate.
alter table public.style_looks enable row level security;
alter table public.style_saves enable row level security;
alter table public.sourcing_requests enable row level security;
alter table public.sourcing_options enable row level security;
alter table public.sourcing_messages enable row level security;
alter table public.style_receipts enable row level security;
revoke all on public.style_looks,public.style_saves,public.sourcing_requests,public.sourcing_options,public.sourcing_messages,public.style_receipts from public,anon,authenticated;

create function public.style_https_url(value text, optional boolean default false) returns boolean
language sql immutable set search_path=public,pg_temp as $$
 select (optional and coalesce(value,'')='') or (length(value)<=2048 and value ~ '^https://[A-Za-z0-9][A-Za-z0-9.\-]*\.[A-Za-z]{2,}([/?#][^[:space:]<>]*)?$')
$$;
revoke all on function public.style_https_url(text,boolean) from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('style-references','style-references',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create function public.style_reference_upload_allowed(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and not is_admin_member() and (storage.foldername(path))[1]=auth.uid()::text
 and exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null)
$$;
revoke all on function public.style_reference_upload_allowed(text) from public,anon;
grant execute on function public.style_reference_upload_allowed(text) to authenticated;
create policy style_reference_upload on storage.objects for insert to authenticated with check(
 bucket_id='style-references' and public.style_reference_upload_allowed(name));
create policy style_reference_read on storage.objects for select to authenticated using(
 bucket_id='style-references' and public.active_account() and
 ((not public.is_admin_member() and (storage.foldername(name))[1]=auth.uid()::text)
 or (public.is_admin() and exists(select 1 from public.sourcing_requests where reference_path=name))));
-- RLS policy helpers need a narrowly scoped read through a security-definer function.
create function public.style_reference_visible(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and is_admin() and exists(select 1 from sourcing_requests where reference_path=path)
$$;
revoke all on function public.style_reference_visible(text) from public,anon;
grant execute on function public.style_reference_visible(text) to authenticated;
alter policy style_reference_read on storage.objects using(
 bucket_id='style-references' and public.active_account() and
 ((not public.is_admin_member() and (storage.foldername(name))[1]=auth.uid()::text) or public.style_reference_visible(name)));
create policy style_orphan_reference_delete on storage.objects for delete to authenticated using(
 bucket_id='style-references' and public.active_account() and (storage.foldername(name))[1]=auth.uid()::text
 and not public.style_reference_visible(name));
-- Submitted references are immutable to the owner as well as operators.
create function public.style_reference_pinned(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and ((storage.foldername(path))[1]=auth.uid()::text or is_admin()) and exists(select 1 from sourcing_requests where reference_path=path)
$$;
revoke all on function public.style_reference_pinned(text) from public,anon;
grant execute on function public.style_reference_pinned(text) to authenticated;
alter policy style_orphan_reference_delete on storage.objects using(
 bucket_id='style-references' and public.active_account() and (storage.foldername(name))[1]=auth.uid()::text and not public.style_reference_pinned(name));

create function public.style_workspace(detail_id uuid default null, before_time timestamptz default null,
 before_id uuid default null, look_id uuid default null, saved_only boolean default false,
 looks_before_time timestamptz default null, looks_before_id uuid default null) returns jsonb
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
 select array_agg(id) into looks from(select id from style_looks l where (published or a)
 and (look_id is null or id=look_id)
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
revoke all on function public.style_workspace(uuid,timestamptz,uuid,uuid,boolean,timestamptz,uuid) from public,anon;
grant execute on function public.style_workspace(uuid,timestamptz,uuid,uuid,boolean,timestamptz,uuid) to authenticated;

create function public.style_command(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_variable
declare uid uuid:=auth.uid();a boolean:=is_admin();key uuid;rid uuid;oid uuid;result jsonb;receipt style_receipts;r sourcing_requests;begin
 if uid is null or not active_account() or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verified active account required.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 perform 1 from profiles where id=uid for update;
 key:=(payload->>'request_id')::uuid;if key is null then raise exception 'Request identity required.';end if;
 select * into receipt from style_receipts where user_id=uid and request_id=key;
 if found then if receipt.action<>action or receipt.payload<>payload then raise exception 'Request identity conflict.';end if;return receipt.result;end if;
 rid:=nullif(payload->>'sourcing_id','')::uuid;oid:=nullif(payload->>'id','')::uuid;
 if rid is not null then
  select * into r from sourcing_requests where id=rid for update;
  if not found or (r.customer_id<>uid and not a) then raise exception 'Sourcing request unavailable.';end if;
 end if;
 if action='look_save' then
  if not exists(select 1 from style_looks where id=oid and published) then raise exception 'Look unavailable.';end if;
  if coalesce((payload->>'saved')::boolean,false) then insert into style_saves(user_id,look_id) values(uid,oid) on conflict do nothing;
  else delete from style_saves where user_id=uid and look_id=oid;end if;result:=jsonb_build_object('id',oid);
 elsif action='look_upsert' and a then
  if not style_https_url(payload->>'image_url',true) then raise exception 'Use a public HTTPS image URL.';end if;
  insert into style_looks(id,title,category,description,image_url,published,created_by) values(coalesce(oid,gen_random_uuid()),trim(payload->>'title'),payload->>'category',coalesce(payload->>'description',''),coalesce(payload->>'image_url',''),coalesce((payload->>'published')::boolean,false),uid)
  on conflict(id) do update set title=excluded.title,category=excluded.category,description=excluded.description,image_url=excluded.image_url,published=excluded.published,updated_at=clock_timestamp() returning id into oid;
  result:=jsonb_build_object('id',oid);
 elsif action='source_submit' and not is_admin_member() then
  if oid is null or (payload->>'desired_date')::date<current_date or not style_https_url(payload->>'reference_url',true) then raise exception 'Choose a future date and a valid HTTPS reference link.';end if;
  if nullif(payload->>'reference_path','') is not null and (
   (storage.foldername(payload->>'reference_path'))[1]<>uid::text or not exists(select 1 from storage.objects where bucket_id='style-references' and name=payload->>'reference_path')) then raise exception 'Upload your private reference first.';end if;
  insert into sourcing_requests(id,customer_id,title,brief,size,budget_kobo,desired_date,reference_path,reference_url)
  values(oid,uid,trim(payload->>'title'),trim(payload->>'brief'),trim(payload->>'size'),(payload->>'budget_kobo')::bigint,(payload->>'desired_date')::date,nullif(payload->>'reference_path',''),coalesce(payload->>'reference_url',''));
  result:=jsonb_build_object('id',oid);
 elsif action='source_option' and a and r.id is not null then
  if r.status not in ('requested','options_ready') then raise exception 'This request is no longer open for options.';end if;
  if not style_https_url(payload->>'retailer_url') or not style_https_url(payload->>'image_url',true) then raise exception 'Use public HTTPS retailer and image URLs.';end if;
  if exists(select 1 from sourcing_options where id=oid and request_id<>r.id) then raise exception 'Option belongs to another request.';end if;
  if exists(select 1 from sourcing_options where id=oid and published) then raise exception 'Published options are immutable. Add a new option instead.';end if;
  insert into sourcing_options(id,request_id,title,retailer,retailer_url,image_url,size,price_kobo,delivery_notes) values(coalesce(oid,gen_random_uuid()),r.id,trim(payload->>'title'),trim(payload->>'retailer'),payload->>'retailer_url',coalesce(payload->>'image_url',''),trim(payload->>'size'),(payload->>'price_kobo')::bigint,coalesce(payload->>'delivery_notes',''))
  on conflict(id) do update set title=excluded.title,retailer=excluded.retailer,retailer_url=excluded.retailer_url,image_url=excluded.image_url,size=excluded.size,price_kobo=excluded.price_kobo,delivery_notes=excluded.delivery_notes returning id into oid;
  result:=jsonb_build_object('id',oid);
 elsif action in ('source_publish','source_select','source_close') and r.id is not null then
  if (payload->>'revision')::integer is distinct from r.revision then raise exception 'Request changed. Refresh and review again.';end if;
  if action='source_publish' and a then
   if r.status not in ('requested','options_ready') or not exists(select 1 from sourcing_options where request_id=r.id) then raise exception 'Add an option to an open request before publishing.';end if;
   update sourcing_options set published=true where request_id=r.id;
   update sourcing_requests set status='options_ready',revision=revision+1,updated_at=clock_timestamp() where id=r.id;
   insert into notifications(user_id,body) values(r.customer_id,'Your sourcing options are ready. Open Find it to review the retailer links.');
  elsif action='source_select' and r.customer_id=uid and not a then
   if r.status<>'options_ready' or not exists(select 1 from sourcing_options where id=oid and request_id=r.id and published) then raise exception 'Choose a published option from this request.';end if;
   update sourcing_requests set status='selected',selected_option_id=oid,revision=revision+1,updated_at=clock_timestamp() where id=r.id;
  elsif action='source_close' then
   if r.status='closed' then raise exception 'Request already closed.';end if;
   update sourcing_requests set status='closed',revision=revision+1,updated_at=clock_timestamp() where id=r.id;
  else raise exception 'Action not allowed.';end if;result:=jsonb_build_object('id',r.id);
 elsif action='source_message' and r.id is not null then
  if r.status='closed' then raise exception 'This request is closed.';end if;
  insert into sourcing_messages(request_id,sender_id,body) values(r.id,uid,trim(payload->>'body')) returning id into oid;result:=jsonb_build_object('id',oid);
 else raise exception 'Action not allowed.';end if;
 insert into style_receipts(user_id,request_id,action,payload,result) values(uid,key,action,payload,result);return result;
end $$;
revoke all on function public.style_command(text,jsonb) from public,anon;
grant execute on function public.style_command(text,jsonb) to authenticated;

-- Include abandoned source-reference uploads in deletion, not just submitted references.
create function public.deletion_style_reference_paths(uid uuid) returns text[] language sql security definer set search_path=public,pg_temp as $$
 select coalesce(array_agg(name),'{}') from storage.objects where bucket_id='style-references' and (storage.foldername(name))[1]=uid::text
$$;
revoke all on function public.deletion_style_reference_paths(uuid) from public,anon,authenticated;
grant execute on function public.deletion_style_reference_paths(uuid) to service_role;
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_stylist;
revoke all on function public.complete_deletion_before_stylist(uuid) from public,anon,authenticated;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;begin
 select user_id into target from deletion_jobs where id=job_id for update;
 perform complete_deletion_before_stylist(job_id);
 if cardinality(deletion_style_reference_paths(target))>0 then raise exception 'Style references must be erased first.';end if;
 delete from style_receipts where user_id=target or payload->>'sourcing_id' in(select id::text from sourcing_requests where customer_id=target);
 delete from sourcing_requests where customer_id=target;
 delete from style_saves where user_id=target;
 delete from sourcing_messages where sender_id=target;
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
