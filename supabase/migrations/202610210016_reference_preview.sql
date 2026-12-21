-- Provider selection and paid dispatch remain closed until a real garment trial passes.
create table public.reference_preview_settings (
 id boolean primary key default true check(id), enabled boolean not null default false,
 processor text not null default 'TailorMade studio', disclosure text not null default 'Private operator preparation. No external generation provider has been approved.',
 consent_version text not null default 'studio-v1', route text not null default 'manual' check(route='manual')
);
insert into public.reference_preview_settings(id) values(true);
create table public.reference_preview_jobs (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references orders,
 reference_id uuid not null references attachments, customer_id uuid not null references profiles,
 attempt integer not null check(attempt between 1 and 3),
 status text not null default 'queued' check(status in ('queued','processing','review','ready','unavailable','cancelled')),
 interpretation text not null check(length(interpretation) between 10 and 2000),
 inferred_details text not null check(length(inferred_details) between 3 and 1000),
 processor text not null, disclosure text not null, consent_version text not null, consented_at timestamptz not null default now(),
 snapshot jsonb not null check(valid_outfit_preview(snapshot)), revision integer not null default 1,
 asset_path text unique,asset_hash text,asset_manifest jsonb,review_evidence jsonb,reviewed_by uuid references profiles,
 reason text,claimed_at timestamptz,created_at timestamptz not null default clock_timestamp(),
 unique(reference_id,attempt)
);
create index reference_preview_page_idx on reference_preview_jobs(created_at desc,id desc);
alter table reference_preview_settings enable row level security;
alter table reference_preview_jobs enable row level security;
revoke all on reference_preview_settings,reference_preview_jobs from public,anon,authenticated;
grant all on reference_preview_settings,reference_preview_jobs to service_role;
create function public.reference_preview_page(oid uuid default null,before_time timestamptz default null,before_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Active account and administrator MFA required.';end if;
 if oid is null and not is_admin() then raise exception 'Order required.';end if;
 if oid is not null and not can_order(oid) then raise exception 'Order unavailable.';end if;
 return jsonb_build_object('settings',(select to_jsonb(s)-'id'-'route' from reference_preview_settings s where id),
 'jobs',coalesce((select jsonb_agg(to_jsonb(j)-'review_evidence'-'reviewed_by'-'claimed_at'-'customer_id'-'disclosure'-'consented_at' order by created_at desc,id desc)
 from(select * from reference_preview_jobs where (oid is null or order_id=oid) and (before_time is null or (created_at,id)<(before_time,before_id)) order by created_at desc,id desc limit 25)j),'[]'));
end $$;
revoke all on function public.reference_preview_page(uuid,timestamptz,uuid) from public,anon;
grant execute on function public.reference_preview_page(uuid,timestamptz,uuid) to authenticated;
-- A rejected or unreviewed candidate is never downloadable by a customer/tailor.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('preview-assets','preview-assets',false,10485760,array['model/gltf-binary','application/octet-stream']);
create function public.can_preview_asset(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and (not is_admin_member() or is_admin()) and (is_admin() or exists(select 1 from reference_preview_jobs j where j.asset_path=path and j.status='ready' and can_order(j.order_id)))
$$;
revoke all on function public.can_preview_asset(text) from public,anon;
grant execute on function public.can_preview_asset(text) to authenticated;
create policy preview_asset_read on storage.objects for select to authenticated using(bucket_id='preview-assets' and can_preview_asset(name));
create policy preview_asset_upload on storage.objects for insert to authenticated with check(bucket_id='preview-assets' and active_account() and is_admin() and owner_id=auth.uid()::text);
create function public.can_remove_preview_orphan(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and is_admin() and not exists(select 1 from reference_preview_jobs where asset_path=path)
$$;
revoke all on function public.can_remove_preview_orphan(text) from public,anon;
grant execute on function public.can_remove_preview_orphan(text) to authenticated;
create policy preview_orphan_delete on storage.objects for delete to authenticated using(bucket_id='preview-assets' and can_remove_preview_orphan(name));
alter function public.command(text,jsonb) rename to command_before_reference_preview;
revoke all on function public.command_before_reference_preview(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); rid uuid;clean jsonb:=payload-'request_id';receipt command_receipts;result jsonb;
 j reference_preview_jobs;o orders;cfg reference_preview_settings;m measurement_versions;snapshot jsonb;n integer;
begin
 if action not in ('reference_preview_request','reference_preview_cancel','reference_preview_review','reference_preview_prepare') then return command_before_reference_preview(action,payload);end if;
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) or (is_admin_member() and not is_admin()) then raise exception 'Verified active account and administrator MFA required.';end if;
 rid:=(payload->>'request_id')::uuid;
 if rid is null then raise exception 'A request ID is required.';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
 select * into receipt from command_receipts where user_id=uid and request_id=rid;
 if found then
  if receipt.action<>action or receipt.payload<>clean then raise exception 'Request ID was already used for different input.';end if;
  return receipt.result;
 end if;
 if action='reference_preview_request' then
  select * into cfg from reference_preview_settings where id;
  if not cfg.enabled then raise exception 'Reference previews are not available yet. Ordering remains available.';end if;
  select * into o from orders where id=(clean->>'order_id')::uuid for update;
  if o.id is null or o.customer_id<>uid then raise exception 'Customer-owned order required.';end if;
  if o.status in ('cancelled','refunded') then raise exception 'This order is closed.';end if;
  if clean->'consent' is distinct from 'true'::jsonb or clean->>'consent_version' is distinct from cfg.consent_version or clean->>'processor' is distinct from cfg.processor then raise exception 'Review and accept the current processor disclosure.';end if;
  if not exists(select 1 from attachments where id=(clean->>'reference_id')::uuid and order_id=o.id and kind='reference' and uploader_id=uid) then raise exception 'Choose your uploaded outfit reference.';end if;
  if exists(select 1 from reference_preview_jobs where reference_id=(clean->>'reference_id')::uuid and status in ('queued','processing','review')) then raise exception 'A preview is already in progress for this reference.';end if;
  select count(*)+1 into n from reference_preview_jobs where reference_id=(clean->>'reference_id')::uuid;
  if n>3 then raise exception 'This reference has used its initial preview and two revisions.';end if;
  select * into m from measurement_versions where id=o.measurement_version_id;
  snapshot:=jsonb_build_object('version',1,'model','hm08-shaped-v1','form',case o.customer_context->>'gender' when 'female' then 'feminine' when 'male' then 'masculine' else null end,'garment',o.garment,'fit',o.fit,'colour','navy','measurements',o.measurement_snapshot||jsonb_build_object('height',m.values_cm->'height'));
  if snapshot is null or not valid_outfit_preview(snapshot) then raise exception 'The order needs a supported saved gender, height and measurement snapshot before previewing.';end if;
  insert into reference_preview_jobs(order_id,reference_id,customer_id,attempt,interpretation,inferred_details,processor,disclosure,consent_version,snapshot)
   values(o.id,(clean->>'reference_id')::uuid,uid,n,trim(clean->>'interpretation'),trim(clean->>'inferred_details'),cfg.processor,cfg.disclosure,cfg.consent_version,snapshot) returning * into j;
 elsif action='reference_preview_prepare' then
  if not is_admin() then raise exception 'Administrator MFA required.';end if;
  select * into j from reference_preview_jobs where id=(clean->>'job_id')::uuid for update;
  if j.id is null or j.status<>'queued' or j.revision is distinct from (clean->>'expected_revision')::integer then raise exception 'Preview changed. Refresh before preparing.';end if;
  if not exists(select 1 from profiles where id=j.customer_id and disabled_at is null) then raise exception 'Customer account disabled.';end if;
  update reference_preview_jobs set status='review',reason='Operator preparation and quality review pending.',revision=revision+1 where id=j.id returning * into j;
 elsif action='reference_preview_cancel' then
  select * into j from reference_preview_jobs where id=(clean->>'job_id')::uuid for update;
  if j.id is null or (j.customer_id<>uid and not is_admin()) then raise exception 'Preview unavailable.';end if;
  if j.status not in ('queued','processing','review') then raise exception 'Preview is no longer pending.';end if;
  update reference_preview_jobs set status='cancelled',reason='Cancelled before publication.',revision=revision+1 where id=j.id returning * into j;
 else
  if not is_admin() then raise exception 'Administrator MFA required.';end if;
  select * into j from reference_preview_jobs where id=(clean->>'job_id')::uuid for update;
  if j.id is null or j.status<>'review' or j.revision is distinct from (clean->>'expected_revision')::integer then raise exception 'Preview changed. Refresh before reviewing.';end if;
  if not exists(select 1 from profiles where id=j.customer_id and disabled_at is null) then raise exception 'Customer account disabled.';end if;
  if clean->>'status'='ready' then
   if j.asset_path is null or j.asset_hash is null or j.asset_manifest is null then raise exception 'Upload a validated garment asset first.';end if;
   if not coalesce(clean->'checks' @> '{"reference_identity":true,"openings_and_joins":true,"no_clipping":true,"body_and_size_matrix":true,"all_fits":true,"ios_android_web":true,"rights_and_privacy":true}',false) or length(trim(coalesce(clean->>'evidence','')))<20 then raise exception 'Complete every quality check and record evidence.';end if;
  elsif clean->>'status'<>'unavailable' or length(trim(coalesce(clean->>'reason','')))<10 then raise exception 'Record why the preview is unavailable.';end if;
  update reference_preview_jobs set status=clean->>'status',reason=case when clean->>'status'='unavailable' then left(clean->>'reason',500) else null end,
   review_evidence=jsonb_build_object('checks',clean->'checks','evidence',left(clean->>'evidence',4000)),reviewed_by=uid,revision=revision+1 where id=j.id returning * into j;
  perform notify_order(j.order_id,case when j.status='ready' then 'Your outfit preview is ready. Open the order to view it.' else 'Your outfit preview is unavailable. Your order can continue; open it for details.' end);
 end if;
 result:=jsonb_build_object('id',j.id);
 insert into command_receipts(user_id,request_id,action,payload,result) values(uid,rid,action,clean,result);
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
-- Manual pilot worker claims at most five; no provider calls or paid retries are permitted.
create function public.claim_reference_previews() returns setof reference_preview_jobs language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update reference_preview_jobs set status='review',reason='Preparation interrupted; operator reconciliation required.',revision=revision+1 where status='processing' and claimed_at<now()-interval '10 minutes';
 return query update reference_preview_jobs j set status='processing',claimed_at=now(),revision=j.revision+1
 where j.id in(select q.id from reference_preview_jobs q join profiles p on p.id=q.customer_id where q.status='queued' and p.disabled_at is null and exists(select 1 from reference_preview_settings where id and enabled) order by q.created_at for update of q skip locked limit 5) returning j.*;
end $$;
revoke all on function public.claim_reference_previews() from public,anon,authenticated;
grant execute on function public.claim_reference_previews() to service_role;
-- Return only the photo/design to a future provider adapter: measurement snapshots stay private.
create function public.reference_preview_input(job uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return (select jsonb_build_object('reference_path',a.path,'interpretation',j.interpretation,'inferred_details',j.inferred_details) from reference_preview_jobs j join attachments a on a.id=j.reference_id join profiles p on p.id=j.customer_id where j.id=job and j.status='processing' and p.disabled_at is null);
end $$;
revoke all on function public.reference_preview_input(uuid) from public,anon,authenticated;
grant execute on function public.reference_preview_input(uuid) to service_role;
-- Keep asset cleanup inside existing resumable storage verification, using its existing bucket.
-- Preview assets have a separate bucket; deletion cannot finish until it is empty for the order.
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_reference_preview;
revoke all on function public.complete_deletion_before_reference_preview(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 if exists(select 1 from storage.objects where bucket_id='preview-assets' and split_part(name,'/',1) in(select id::text from orders where customer_id=target)) then raise exception 'Remove preview assets before completing deletion.';end if;
 delete from command_receipts where payload->>'job_id' in(select id::text from reference_preview_jobs where customer_id=target);
 delete from reference_preview_jobs where customer_id=target or reference_id in(select id from attachments where uploader_id=target);
 perform complete_deletion_before_reference_preview(job_id);
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;

-- Only the asset-validation function holds service credentials for this registration step.
create function public.register_reference_asset(job_id uuid,expected_revision integer,path text,hash text,manifest jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs;
begin
 select * into j from reference_preview_jobs where id=job_id for update;
 perform 1 from profiles where id=j.customer_id and disabled_at is null for share;
 if not found or j.status<>'review' or j.revision<>expected_revision then raise exception 'Preview changed or account disabled.';end if;
 if split_part(path,'/',1)<>j.order_id::text or split_part(path,'/',2)<>j.id::text or path!~'^[a-f0-9-]+/[a-f0-9-]+/[a-f0-9-]+\.glb$' or hash!~'^[a-f0-9]{64}$' or manifest->>'model'<>'hm08-shaped-v1' or manifest->>'form' is distinct from j.snapshot->>'form' or manifest->>'garment' is distinct from j.snapshot->>'garment' or not exists(select 1 from storage.objects where bucket_id='preview-assets' and name=path) then raise exception 'Invalid validated garment.';end if;
 -- Candidates are immutable after registration; replace only through a new review revision.
 update reference_preview_jobs set asset_path=path,asset_hash=hash,asset_manifest=manifest,revision=revision+1 where id=j.id;
end $$;
revoke all on function public.register_reference_asset(uuid,integer,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.register_reference_asset(uuid,integer,text,text,jsonb) to service_role;
create function public.deletion_preview_asset_paths(job_id uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running';
 if target is null then raise exception 'Running deletion job required.';end if;
 return coalesce((select jsonb_agg(name) from storage.objects where bucket_id='preview-assets' and split_part(name,'/',1) in(select id::text from orders where customer_id=target)),'[]');
end $$;
revoke all on function public.deletion_preview_asset_paths(uuid) from public,anon,authenticated;
grant execute on function public.deletion_preview_asset_paths(uuid) to service_role;

alter function public.operations_health() rename to operations_health_before_reference_preview;
revoke all on function public.operations_health_before_reference_preview() from public,anon,authenticated,service_role;
create function public.operations_health() returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select operations_health_before_reference_preview() || jsonb_build_object(
  'preview_stalled',(select count(*) from reference_preview_jobs where (status='queued' and created_at<now()-interval '30 minutes') or (status='processing' and claimed_at<now()-interval '15 minutes')),
  'preview_review_overdue',(select count(*) from reference_preview_jobs where status='review' and created_at<now()-interval '24 hours'))
$$;
revoke all on function public.operations_health() from public,anon,authenticated;
grant execute on function public.operations_health() to service_role;
