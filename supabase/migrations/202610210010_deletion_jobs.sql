-- Retain a non-identifying profile key for financial FKs after Auth identity deletion.
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.events drop constraint events_actor_id_fkey;
alter table public.events add constraint events_actor_profile foreign key(actor_id) references profiles;
alter table public.profiles add column disabled_at timestamptz;
create table public.deletion_jobs(
 id uuid primary key default gen_random_uuid(),request_id uuid not null unique references deletion_requests,user_id uuid not null references profiles,
 status text not null default 'pending' check(status in ('pending','running','failed','completed')),requested_by uuid not null references profiles,
 policy_reference text not null,legal_hold text not null default '',storage_paths jsonb not null default '[]',
 attempts integer not null default 0,claimed_at timestamptz,completed_at timestamptz,last_error text,
 identity_removed boolean not null default false,storage_removed boolean not null default false,data_removed boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.deletion_jobs enable row level security;
revoke all on public.deletion_jobs from public,anon,authenticated;
grant all on public.deletion_jobs to service_role;
create function public.deletion_preview(target uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare holds jsonb;begin

 -- Called inside SECURITY DEFINER helpers too; their callers are independently checked.
 select coalesce(jsonb_agg(reason),'[]') into holds from (
  select 'Active order or 12-month conversation/image retention' as reason where exists(select 1 from orders where (customer_id=target or tailor_id=target) and (status not in ('delivered','cancelled','refunded') or coalesce(delivered_at,created_at)>now()-interval '12 months'))
  union all select 'Unreconciled payment' where exists(select 1 from payments p join orders o on o.id=p.order_id where (o.customer_id=target or o.tailor_id=target) and p.status='initialized')
  union all select 'Unresolved dispute' where exists(select 1 from issues i join orders o on o.id=i.order_id where (o.customer_id=target or o.tailor_id=target) and i.resolution is null)
  union all select 'Open support ticket' where exists(select 1 from support_tickets where user_id=target and status='open')
  union all select 'Administrator accounts require explicit membership removal' where exists(select 1 from admins where user_id=target)
  union all select 'Legal hold: '||legal_hold from deletion_jobs where user_id=target and legal_hold<>''
 ) blockers;
 return jsonb_build_object('user_id',target,'holds',holds,'eligible',jsonb_array_length(holds)=0,'images',(select count(*) from attachments a join orders o on o.id=a.order_id where o.customer_id=target or a.uploader_id=target),'orders',(select count(*) from orders where customer_id=target or tailor_id=target),'policy_reviewed',(select policies_reviewed from pilot_settings where id));
end$$;
-- Keep eligibility evaluation private; public entry points enforce administrator MFA.
alter function public.deletion_preview(uuid) rename to deletion_preview_private;
revoke all on function public.deletion_preview_private(uuid) from public,anon,authenticated,service_role;
-- The internal helper has no exposed grant.
create function public.deletion_control(request uuid,operation text default 'preview',policy text default '',hold_reason text default '') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;preview jsonb;job deletion_jobs;begin
 if not is_admin() then raise exception 'Administrator MFA required.';end if;
 select user_id into target from deletion_requests where id=request and status<>'completed' for update;
 if target is null then raise exception 'Open deletion request required.';end if;
 preview:=deletion_preview_private(target);
 if operation='execute' then
  if not (preview->>'eligible')::boolean or not (preview->>'policy_reviewed')::boolean or length(trim(policy))<10 then raise exception 'Resolve holds and record the reviewed retention policy first.';end if;
  insert into deletion_jobs(request_id,user_id,requested_by,policy_reference,storage_paths)
   values(request,target,auth.uid(),trim(policy),coalesce((select jsonb_agg(path) from (select a.path from attachments a join orders o on o.id=a.order_id where o.customer_id=target or a.uploader_id=target union select name from storage.objects where bucket_id='order-images' and (owner_id=target::text or (storage.foldername(name))[1] in(select id::text from orders where customer_id=target))) paths),'[]'))
   on conflict(request_id) do update set policy_reference=excluded.policy_reference,status=case when deletion_jobs.status='failed' then 'pending' else deletion_jobs.status end,attempts=case when deletion_jobs.status='failed' then 0 else deletion_jobs.attempts end returning * into job;
  update deletion_requests set status='reviewing' where id=request;
 elsif operation='hold' then
  if exists(select 1 from deletion_jobs where request_id=request and status='running') then raise exception 'Cleanup is running; reconcile worker before adding a hold.';end if;
  if length(trim(hold_reason))<10 then raise exception 'Record legal hold reason.';end if;
  insert into deletion_jobs(request_id,user_id,requested_by,policy_reference,legal_hold,status) values(request,target,auth.uid(),'Hold only; execution requires reviewed policy',trim(hold_reason),'failed') on conflict(request_id) do update set legal_hold=excluded.legal_hold;
 elsif operation='release_hold' then
  update deletion_jobs set legal_hold='' where request_id=request and status<>'running';
 elsif operation<>'preview' then raise exception 'Unknown deletion operation.';
 end if;
 return deletion_preview_private(target)||jsonb_build_object('job',(select to_jsonb(j)-'storage_paths' from deletion_jobs j where request_id=request));
end$$;
revoke all on function public.deletion_control(uuid,text,text,text) from public,anon;
grant execute on function public.deletion_control(uuid,text,text,text) to authenticated;
create function public.claim_deletion_jobs() returns setof deletion_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare j deletion_jobs;preview jsonb;begin
 update deletion_jobs set status='pending' where status='running' and claimed_at<now()-interval '10 minutes';
 for j in select * from deletion_jobs where status='pending' and attempts<5 order by created_at for update skip locked limit 5 loop
  perform 1 from profiles where id=j.user_id for update;
  preview:=deletion_preview_private(j.user_id);
  if not (preview->>'eligible')::boolean or not (preview->>'policy_reviewed')::boolean then
   update deletion_jobs set status='failed',last_error='Eligibility changed; administrator review required.' where id=j.id;
   continue;
  end if;
  update profiles set disabled_at=coalesce(disabled_at,now()),reminders=false,maker_status='rejected' where id=j.user_id;
  select coalesce(jsonb_agg(path),'[]') into j.storage_paths from (select a.path from attachments a join orders o on o.id=a.order_id where o.customer_id=j.user_id or a.uploader_id=j.user_id union select name from storage.objects where bucket_id='order-images' and (owner_id=j.user_id::text or (storage.foldername(name))[1] in(select id::text from orders where customer_id=j.user_id))) paths;
  update deletion_jobs set storage_removed=false,storage_paths=j.storage_paths where id=j.id;
  delete from push_tokens where user_id=j.user_id;
  update push_outbox set status='cancelled' where notification_id in(select id from notifications where user_id=j.user_id) and status in ('pending','sending');
  update email_outbox set status='cancelled' where user_id=j.user_id and status in ('pending','sending');
  update deletion_jobs set status='running',claimed_at=now(),attempts=attempts+1 where id=j.id returning * into j;
  return next j;
 end loop;
end$$;
revoke all on function public.claim_deletion_jobs() from public,anon,authenticated;
grant execute on function public.claim_deletion_jobs() to service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j deletion_jobs;begin
 select * into j from deletion_jobs where id=job_id for update;
 if j.id is null or j.status<>'running' or not j.storage_removed or not j.identity_removed or j.legal_hold<>'' then raise exception 'Complete identity and storage cleanup first.';end if;
 if exists(select 1 from auth.users where id=j.user_id) or exists(select 1 from storage.objects where bucket_id='order-images' and (name in(select jsonb_array_elements_text(j.storage_paths)) or owner_id=j.user_id::text)) then raise exception 'Cleanup verification failed.';end if;
 update orders set measurement_version_id=null,measurement_snapshot=null,customer_context='{}',measurement_review=null,address='[removed]',brief='',preferences='',title='Closed outfit order',approved_spec=null,tracking=null where customer_id=j.user_id;
 delete from attachments where uploader_id=j.user_id or order_id in(select id from orders where customer_id=j.user_id);
 update messages set body='[removed]' where sender_id=j.user_id or order_id in(select id from orders where customer_id=j.user_id);
 update quotes set spec='{}' where order_id in(select id from orders where customer_id=j.user_id);
 update order_changes set spec='{}',reason='[removed]' where order_id in(select id from orders where customer_id=j.user_id);
 update issues set body='[removed]',resolution='[removed]' where order_id in(select id from orders where customer_id=j.user_id);
 -- Keep numeric/reference financial evidence, never arbitrary notes or full command payloads.
 update events e set detail=(select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(e.detail) where key in ('amount_kobo','fees_kobo','materials_kobo','making_kobo','reference','minutes','passed','outcome','rating','repeat','deduction_kobo')) where actor_id=j.user_id or order_id in(select id from orders where customer_id=j.user_id or tailor_id=j.user_id);
 delete from command_receipts where user_id=j.user_id or payload->>'user_id'=j.user_id::text or payload->>'maker_id'=j.user_id::text or payload->>'ticket_id' in(select id::text from support_tickets where user_id=j.user_id) or payload->>'order_id' in(select id::text from orders where customer_id=j.user_id or tailor_id=j.user_id);
 delete from delivery_addresses where user_id=j.user_id;
 delete from reminder_log where user_id=j.user_id;
 delete from measurement_versions where user_id=j.user_id and id not in(select measurement_version_id from orders where measurement_version_id is not null);
 update maker_settings set studio_name='',area='',phone='',payout_name='',payout_bank='',payout_last4='',payout_verified=false,paused=true where user_id=j.user_id;
 update maker_requests set body='[personal data removed]',response='[removed]' where maker_id=j.user_id;
 update maker_assessments set evidence='[removed]' where maker_id=j.user_id;
 update support_messages set body='[removed]' where sender_id=j.user_id or ticket_id in(select id from support_tickets where user_id=j.user_id);
 update support_tickets set subject='[removed]' where user_id=j.user_id;
 delete from push_outbox where notification_id in(select id from notifications where user_id=j.user_id);
 delete from email_outbox where user_id=j.user_id;
 update notifications set body='Account removed' where user_id=j.user_id;
 update profiles set name='',gender='prefer_not_to_say',body_form='masculine' where id=j.user_id;
 update deletion_jobs set status='completed',completed_at=now(),data_removed=true,last_error=null,storage_paths='[]' where id=j.id;
 update deletion_requests set status='completed' where id=j.request_id;
end$$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
-- Disabled identities cannot use existing JWTs to mutate or read workspace/order data.
alter function public.command(text,jsonb) rename to command_before_deletion;
revoke all on function public.command_before_deletion(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform 1 from profiles where id=auth.uid() and disabled_at is null for share;
 if not found then raise exception 'Account disabled. Local drafts must be removed.';end if;
 if action='deletion_review' and payload->>'status'='completed' then raise exception 'Use verified data removal through the deletion job to complete cleanup.';end if;
 return command_before_deletion(action,payload);
end$$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
alter function public.workspace_page(timestamptz,uuid,integer,uuid) rename to workspace_before_deletion;
revoke all on function public.workspace_before_deletion(timestamptz,uuid,integer,uuid) from public,anon,authenticated;
create function public.workspace_page(page_before timestamptz default null,page_before_id uuid default null,page_size integer default 25,detail_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from profiles where id=auth.uid() and disabled_at is null) then raise exception 'Account disabled. Local drafts must be removed.';end if;
 return workspace_before_deletion(page_before,page_before_id,page_size,detail_id);
end$$;
revoke all on function public.workspace_page(timestamptz,uuid,integer,uuid) from public,anon;
grant execute on function public.workspace_page(timestamptz,uuid,integer,uuid) to authenticated;
create or replace function public.can_order(oid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from profiles where id=auth.uid() and disabled_at is null) and exists(select 1 from orders where id=oid and (customer_id=auth.uid() or (tailor_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and maker_status='approved')) or is_admin()))
$$;
-- Guard remaining RPCs and storage policies against stale, still-valid access tokens.
alter function public.can_upload(uuid,text) rename to can_upload_before_deletion;
revoke all on function public.can_upload_before_deletion(uuid,text) from public,anon,authenticated;
create function public.can_upload(oid uuid,kind text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from profiles where id=auth.uid() and disabled_at is null) and can_upload_before_deletion(oid,kind)
$$;
grant execute on function public.can_upload(uuid,text) to authenticated;
alter function public.support_page(uuid,timestamptz,uuid) rename to support_before_deletion;
revoke all on function public.support_before_deletion(uuid,timestamptz,uuid) from public,anon,authenticated;
create function public.support_page(ticket uuid default null,before_time timestamptz default null,before_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from profiles where id=auth.uid() and disabled_at is null) then raise exception 'Account disabled. Local drafts must be removed.';end if;
 return support_before_deletion(ticket,before_time,before_id);
end$$;
revoke all on function public.support_page(uuid,timestamptz,uuid) from public,anon;
grant execute on function public.support_page(uuid,timestamptz,uuid) to authenticated;
-- Serialize authenticated writes with the worker's profile lock before cleanup starts.
create function public.guard_disabled_write() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is not null then
  perform 1 from profiles where id=auth.uid() and disabled_at is null for share;
  if not found then raise exception 'Account disabled. Local drafts must be removed.';end if;
 end if;
 return new;
end$$;
revoke all on function public.guard_disabled_write() from public,anon,authenticated;
create trigger guard_address_write before insert or update on public.delivery_addresses for each row execute function public.guard_disabled_write();
alter policy own_addresses on public.delivery_addresses using(user_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and disabled_at is null));
alter policy order_image_upload on storage.objects with check(bucket_id='order-images' and owner_id=auth.uid()::text and (public.can_upload((storage.foldername(name))[1]::uuid,'reference') or public.can_upload((storage.foldername(name))[1]::uuid,'progress') or public.can_upload((storage.foldername(name))[1]::uuid,'issue')));
-- RLS also denies direct table/storage access from a disabled but unexpired JWT.
create function public.active_account() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from profiles where id=auth.uid() and disabled_at is null)
$$;
revoke all on function public.active_account() from public,anon;
grant execute on function public.active_account() to authenticated;
do $$declare target record;begin
 for target in select tablename from pg_tables where schemaname='public' and rowsecurity loop
  execute format('create policy enabled_account on public.%I as restrictive for all to authenticated using(public.active_account()) with check(public.active_account())',target.tablename);
 end loop;
end$$;
create policy enabled_account on storage.objects as restrictive for all to authenticated using(public.active_account()) with check(public.active_account());
