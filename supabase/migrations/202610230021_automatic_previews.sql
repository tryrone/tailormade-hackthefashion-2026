-- Separate opt-in for NEW jobs. Historical candidates retain MFA review.
alter table reference_preview_settings add column automatic_mode boolean not null default false;
alter table reference_preview_settings add column automatic_release_enabled boolean not null default false;
alter table reference_preview_settings add column analysis_enabled boolean not null default false;
alter table reference_preview_jobs add column automatic_release boolean not null default false;
alter table reference_preview_jobs add column release_policy text;
alter table reference_preview_jobs add column analysis_id uuid;
alter table notifications add column preview_id uuid;
create unique index preview_notification_once on notifications(user_id,preview_id) where preview_id is not null;

-- No seeded/approved policies: visual and signed-device evidence is required.
create table preview_release_policies (
 id text primary key, enabled boolean not null default false,
 pipeline text not null, model text not null, form text not null,
 fit text not null, design jsonb not null, measurement_bounds jsonb not null,
 evidence text not null check(length(trim(evidence))>=40)
);
alter table preview_release_policies enable row level security;
revoke all on preview_release_policies from public,anon,authenticated;
grant all on preview_release_policies to service_role;

create table reference_design_analyses (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references profiles,
 order_id uuid not null references orders, reference_id uuid not null references attachments,
 request_id uuid not null, status text not null default 'queued' check(status in ('queued','processing','ready','unavailable')),
 consent_version text not null check(consent_version='openai-design-v1'),
 model text not null default 'gpt-4.1-mini-2025-04-14', reference_hash text,
 result jsonb, token uuid, lease_until timestamptz,
 created_at timestamptz not null default now(), unique(customer_id,request_id)
);
alter table reference_design_analyses enable row level security;
revoke all on reference_design_analyses from public,anon,authenticated;
grant all on reference_design_analyses to service_role;
alter table reference_preview_jobs add constraint preview_analysis_fk foreign key(analysis_id) references reference_design_analyses;

create function public.reference_design_analysis(reference uuid, request uuid default null, consent text default null, analysis uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a reference_design_analyses; oid uuid;
begin
 if not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Verified active customer required.';end if;
 if analysis is not null then
  select * into a from reference_design_analyses where id=analysis and customer_id=auth.uid();
  if a.id is null then raise exception 'Analysis unavailable.';end if;
 else
  if request is null or consent is distinct from 'openai-design-v1' then raise exception 'Accept OpenAI image processing before analysis.';end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||'analysis',0));
  select * into a from reference_design_analyses where customer_id=auth.uid() and request_id=request;
  if a.id is not null then
   if a.reference_id<>reference then raise exception 'Request ID already used.';end if;
  else
   if not exists(select 1 from reference_preview_settings where id and enabled and analysis_enabled) then raise exception 'Image analysis unavailable.';end if;
   select o.id into oid from attachments t join orders o on o.id=t.order_id where t.id=reference and t.kind='reference' and t.uploader_id=auth.uid() and o.customer_id=auth.uid() and o.status not in ('cancelled','refunded');
   if oid is null then raise exception 'Customer-owned reference required.';end if;
   if (select count(*) from reference_design_analyses where customer_id=auth.uid() and created_at>now()-interval '1 day')>=10 then raise exception 'Daily analysis limit reached.';end if;
   select * into a from reference_design_analyses where customer_id=auth.uid() and reference_id=reference and status in ('queued','processing');
   if a.id is not null then return jsonb_build_object('id',a.id,'status',a.status,'result',a.result,'model',a.model);end if;
   insert into reference_design_analyses(customer_id,order_id,reference_id,request_id,consent_version) values(auth.uid(),oid,reference,request,consent) returning * into a;
  end if;
 end if;
 return jsonb_build_object('id',a.id,'status',a.status,'result',a.result,'model',a.model);
end $$;
revoke all on function reference_design_analysis(uuid,uuid,text,uuid) from public,anon;
grant execute on function reference_design_analysis(uuid,uuid,text,uuid) to authenticated;

create function public.claim_design_analysis() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a reference_design_analyses; p text; g text;
begin
 update reference_design_analyses set status='unavailable',token=null,lease_until=null where status='processing' and lease_until<now();
 select q.* into a from reference_design_analyses q join profiles p on p.id=q.customer_id where q.status='queued' and p.disabled_at is null and exists(select 1 from reference_preview_settings where id and enabled and analysis_enabled) order by q.created_at for update of q skip locked limit 1;
 if a.id is null then return null;end if;
 update reference_design_analyses set status='processing',token=gen_random_uuid(),lease_until=now()+interval '2 minutes' where id=a.id returning * into a;
 select path into p from attachments where id=a.reference_id;
 select garment into g from orders where id=a.order_id;
 return jsonb_build_object('id',a.id,'token',a.token,'path',p,'garment',g,'model',a.model);
end $$;
revoke all on function claim_design_analysis() from public,anon,authenticated;
grant execute on function claim_design_analysis() to service_role;

alter function public.command(text,jsonb) rename to command_before_automatic_previews;
do $$ begin
 execute replace(pg_get_functiondef('public.command_before_automatic_previews(text,jsonb)'::regprocedure),'command.payload','command_before_automatic_previews.payload');
end $$;
revoke all on function command_before_automatic_previews(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb; a reference_design_analyses; automatic boolean;
begin
 if action<>'reference_preview_request' or exists(select 1 from command_receipts where user_id=auth.uid() and request_id=(command.payload->>'request_id')::uuid) then return command_before_automatic_previews(action,payload);end if;
 select automatic_mode into automatic from reference_preview_settings where id for share;
 if automatic then
  if payload->>'template_mode' is distinct from 'supported' then raise exception 'Choose supported details or continue without a preview.';end if;
  if payload->>'analysis_id' is not null then
   select * into a from reference_design_analyses where id=(payload->>'analysis_id')::uuid and customer_id=auth.uid() and reference_id=(payload->>'reference_id')::uuid and status='ready';
   if a.id is null then raise exception 'Confirmed reference analysis unavailable.';end if;
  end if;
 end if;
 r:=command_before_automatic_previews(action,payload);
 if automatic then update reference_preview_jobs set automatic_release=true,analysis_id=a.id where id=(r->>'id')::uuid and pipeline='local_blender';end if;
 return r;
end $$;
revoke all on function command(text,jsonb) from public,anon;
grant execute on function command(text,jsonb) to authenticated;

create function public.notify_preview(jid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs; nid uuid;
begin
 select * into j from reference_preview_jobs where id=jid;
 insert into notifications(user_id,order_id,preview_id,body) values(j.customer_id,j.order_id,j.id,case when j.status='ready' then 'Your outfit preview is ready. Tap to view it.' else 'Your preview could not be prepared. Your outfit order can continue.' end) on conflict(user_id,preview_id) where preview_id is not null do nothing returning id into nid;
 if nid is not null then insert into push_outbox(notification_id,token) select nid,token from push_tokens where user_id=j.customer_id;end if;
end $$;
revoke all on function notify_preview(uuid) from public,anon,authenticated;

-- Existing validated registration remains the integrity/lease boundary; publication
-- happens in the SAME transaction, only for new automatic jobs in a calibrated range.
alter function finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb) rename to finish_local_garment_before_automatic;
revoke all on function finish_local_garment_before_automatic(uuid,uuid,integer,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
do $$ begin
 execute replace(pg_get_functiondef('public.finish_local_garment_before_automatic(uuid,uuid,integer,text,text,jsonb,jsonb)'::regprocedure),
 'manifest->''provenance''->>''pipeline'' is distinct from ''tm-pattern-blender-v1''',
 'not coalesce(manifest->''provenance''->>''pipeline'' in (''tm-pattern-blender-v1'',''tm-pattern-blender-v2''),false)');
end $$;
create function public.finish_local_garment(job_id uuid,token uuid,expected_revision integer,path text,hash text,manifest jsonb,report jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs; policy text;
begin
 select * into j from reference_preview_jobs where id=job_id for update;
 -- Retry after lost response is a no-op only for the identical completed object.
 if j.automatic_release and j.status in ('ready','unavailable') and j.asset_path=path and j.asset_hash=hash then return;end if;
 perform finish_local_garment_before_automatic(job_id,token,expected_revision,path,hash,manifest,report);
 if not j.automatic_release then return;end if;
 if j.analysis_id is not null and not exists(select 1 from reference_design_analyses where id=j.analysis_id and customer_id=j.customer_id and reference_id=j.reference_id and reference_hash=manifest->'provenance'->>'reference_sha256' and status='ready') then raise exception 'Reference changed after analysis.';end if;
 select p.id into policy from preview_release_policies p where p.enabled
 and exists(select 1 from reference_preview_settings where id and enabled and automatic_release_enabled)
 and p.pipeline='tm-pattern-blender-v2' and p.pipeline=manifest->'provenance'->>'pipeline' and p.model=j.snapshot->>'model' and p.form=j.snapshot->>'form' and p.fit=j.snapshot->>'fit' and p.design=j.design
 and jsonb_typeof(p.measurement_bounds)='object' and p.measurement_bounds<>'{}'::jsonb
 and not exists(select 1 from jsonb_each(j.snapshot->'measurements') m where not p.measurement_bounds ? m.key or jsonb_typeof(p.measurement_bounds->m.key)<>'array' or jsonb_array_length(p.measurement_bounds->m.key)<>2 or (m.value::text)::numeric not between (p.measurement_bounds->m.key->>0)::numeric and (p.measurement_bounds->m.key->>1)::numeric)
 and report->'automated_quality_pass'='true'::jsonb and report->'independent_asset_pass'='true'::jsonb
 and report->'dimensions_pass'='true'::jsonb
 and (report->>'surface_components')::integer=case when j.snapshot->>'garment'='matching_set' then 2 else 1 end
 and (report->>'penetration_fraction')::numeric between 0 and .015
 and (report->>'max_seam_gap_m')::numeric between 0 and .025
 order by p.id limit 1;
 update reference_preview_jobs set status=case when policy is null then 'unavailable' else 'ready' end,release_policy=policy,reason=case when policy is null then 'This design and measurement range has not passed automatic preview validation. Your order can continue.' else null end where id=j.id;
 perform notify_preview(j.id);
end $$;
revoke all on function finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb) to service_role;

create or replace function public.fail_local_garment(job_id uuid,token uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs;
begin
 update reference_preview_jobs set status=case when automatic_release then 'unavailable' else 'review' end,reason='Preparation could not complete. Your order can continue.',generation_token=null,lease_until=null,revision=revision+1 where id=job_id and generation_token=token and pipeline='local_blender' and status='processing' returning * into j;
 if j.automatic_release then perform notify_preview(j.id);end if;
end $$;

-- Delete analyses before their references disappear; no image bytes/provider response retained.
alter function complete_deletion_data(uuid) rename to complete_deletion_before_analysis;
revoke all on function complete_deletion_before_analysis(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 if exists(select 1 from reference_design_analyses where customer_id=target and status='processing' and lease_until>now()) then raise exception 'Wait for image analysis lease to quiesce.';end if;
 update reference_preview_jobs set analysis_id=null where customer_id=target;
 delete from reference_design_analyses where customer_id=target;
 perform complete_deletion_before_analysis(job_id);
end $$;
revoke all on function complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function complete_deletion_data(uuid) to service_role;

-- An expired automatic run fails closed rather than returning to operator review.
alter function claim_local_garment() rename to claim_local_garment_before_automatic;
revoke all on function claim_local_garment_before_automatic() from public,anon,authenticated,service_role;
create function public.claim_local_garment() returns setof reference_preview_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare jid uuid;
begin
 for jid in update reference_preview_jobs set status='unavailable',reason='Preparation timed out. Your order can continue.',generation_token=null,lease_until=null,revision=revision+1 where automatic_release and status='processing' and lease_until<now() returning id loop
  perform notify_preview(jid);
 end loop;
 return query select * from claim_local_garment_before_automatic();
end $$;
revoke all on function claim_local_garment() from public,anon,authenticated;
grant execute on function claim_local_garment() to service_role;

alter function operations_health() rename to operations_health_before_analysis;
revoke all on function operations_health_before_analysis() from public,anon,authenticated,service_role;
create function public.operations_health() returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select operations_health_before_analysis() || jsonb_build_object(
 'analysis_stalled',(select count(*) from reference_design_analyses where (status='queued' and created_at<now()-interval '10 minutes') or (status='processing' and lease_until<now())),
 'automatic_preview_failures_24h',(select count(*) from reference_preview_jobs where automatic_release and status='unavailable' and created_at>now()-interval '24 hours'))
$$;
revoke all on function operations_health() from public,anon,authenticated;
grant execute on function operations_health() to service_role;
