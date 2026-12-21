-- Dormant reconstruction queue. Never changes template routes/settings or publishes assets.
create table public.reconstruction_settings (
 id boolean primary key default true check(id), enabled boolean not null default false,
 consent_version text not null default 'reconstruction-local-v1' check(consent_version='reconstruction-local-v1'),
 processor text not null default 'TailorMade local evaluation',
 disclosure text not null default 'Your private dress references and frozen body geometry are processed by the TailorMade local reconstruction worker. No external generation provider is approved. Hidden details and fabric properties remain uncertain. Candidates remain private until independently reviewed.'
);
insert into public.reconstruction_settings(id) values(true);
create table public.reconstruction_jobs (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references orders,
 customer_id uuid not null references profiles, request_id uuid not null,
 input jsonb not null check(jsonb_typeof(input)='object' and octet_length(input::text)<=131072),
 request_sha256 text not null check(request_sha256 ~ '^[a-f0-9]{64}$'),
 consent_version text not null check(consent_version='reconstruction-local-v1'),
 attempt integer not null check(attempt between 1 and 3), retry_of uuid references reconstruction_jobs,
 status text not null default 'queued' check(status in ('queued','preflight','reconstructing','fitting','appearance','validating','review','blocked','unsupported','failed','cancelled')),
 revision integer not null default 1, generation_token uuid, lease_until timestamptz, claimed_at timestamptz,
 diagnostic_code text check(diagnostic_code in ('provider_not_configured','weights_missing','gpu_unavailable','input_unsupported','reference_unavailable','body_mismatch','invalid_output','construction_failed','simulation_unstable','appearance_unavailable','quality_rejected','lease_expired','cancelled','runtime_failed')),
 result jsonb check(result is null or (jsonb_typeof(result)='object' and octet_length(result::text)<=262144)),
 candidate_path text unique, candidate_sha256 text, candidate_manifest jsonb check(candidate_manifest is null or (jsonb_typeof(candidate_manifest)='object' and octet_length(candidate_manifest::text)<=262144)), created_at timestamptz not null default clock_timestamp(),
 unique(customer_id,request_id), unique(retry_of),
 check(candidate_sha256 is null or candidate_sha256 ~ '^[a-f0-9]{64}$')
);
create index reconstruction_queue_idx on public.reconstruction_jobs(status,created_at,id);
alter table public.reconstruction_settings enable row level security;
alter table public.reconstruction_jobs enable row level security;
revoke all on public.reconstruction_settings,public.reconstruction_jobs from public,anon,authenticated;
grant all on public.reconstruction_settings,public.reconstruction_jobs to service_role;

create function public.freeze_reconstruction_input() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.input is distinct from old.input or new.request_sha256<>old.request_sha256 or new.order_id<>old.order_id or new.customer_id<>old.customer_id
 or new.request_id<>old.request_id or new.consent_version<>old.consent_version or new.attempt<>old.attempt
 or new.retry_of is distinct from old.retry_of then raise exception 'Reconstruction inputs are immutable.';end if;
 return new;
end $$;
create trigger freeze_reconstruction_input before update on public.reconstruction_jobs for each row execute function public.freeze_reconstruction_input();
revoke all on function public.freeze_reconstruction_input() from public,anon,authenticated;

-- The browser hashes are provenance claims until the service independently re-exports and
-- hashes the exact body and downloads/hashes references during preflight. No publication RPC exists.
create function public.request_reconstruction(oid uuid,rid uuid,input jsonb,input_hash text,consent text,retry_of uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); o orders; j reconstruction_jobs; previous reconstruction_jobs;
 expected jsonb; ref jsonb; n integer:=1;
begin
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found then raise exception 'Verified active customer required.';end if;
 if not active_account() or (is_admin_member() and not is_admin())
 or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verified active customer required.';end if;
 if rid is null then raise exception 'Request ID required.';end if;
 -- Serialize the customer's quota check across distinct request IDs and orders.
 perform pg_advisory_xact_lock(hashtextextended(uid::text||'reconstruction',0));
 select * into j from reconstruction_jobs where customer_id=uid and request_id=rid;
 if j.id is not null then
  if j.order_id is distinct from oid or j.input is distinct from input or j.request_sha256 is distinct from input_hash or j.retry_of is distinct from retry_of or consent is distinct from j.consent_version then raise exception 'Request ID already used for different reconstruction inputs.';end if;
  return jsonb_build_object('id',j.id);
 end if;
 if not exists(select 1 from reconstruction_settings where id and enabled and consent_version=consent) then raise exception 'Reconstruction is not enabled. No template will be substituted.';end if;
 select * into o from orders where id=oid and customer_id=uid for update;
 if o.id is null or o.status in ('cancelled','refunded') or o.garment<>'dress' then raise exception 'Open customer-owned dress order required.';end if;
 expected:=jsonb_build_object('version',1,'model','hm08-shaped-v1',
 'form',case o.customer_context->>'gender' when 'female' then 'feminine' when 'male' then 'masculine' else null end,
 'garment',o.garment,'fit',o.fit,'colour','navy','measurements',o.measurement_snapshot||jsonb_build_object('height',(select values_cm->'height' from measurement_versions where id=o.measurement_version_id)));
 if jsonb_typeof(input) is distinct from 'object' or octet_length(input::text)>131072
 or not coalesce(input_hash ~ '^[a-f0-9]{64}$',false)
 or not input ?& array['version','body','references','observations','edits','assumptions'] or (select count(*) from jsonb_object_keys(input))<>6
 or jsonb_typeof(input->'body') is distinct from 'object'
 or not (input->'body') ?& array['version','geometry_sha256','base_model_sha256','shaping_revision','units','up_axis','pose','transform','snapshot']
 or (select count(*) from jsonb_object_keys(input->'body'))<>9
 or jsonb_typeof(input->'observations') is distinct from 'array' or jsonb_typeof(input->'edits') is distinct from 'array'
 or jsonb_typeof(input->'assumptions') is distinct from 'array'
 or input->'version' is distinct from '1'::jsonb or input->'body'->'snapshot' is distinct from expected
 or not coalesce(valid_outfit_preview(expected),false)
 or input->'body'->'version' is distinct from '1'::jsonb
 or input->'body'->>'units' is distinct from 'm' or input->'body'->>'up_axis' is distinct from 'Y'
 or input->'body'->>'pose' is distinct from 'a_pose'
 or not coalesce(input->'body'->>'geometry_sha256' ~ '^[a-f0-9]{64}$',false)
 or not coalesce(input->'body'->>'base_model_sha256' ~ '^[a-f0-9]{64}$',false)
 or not coalesce(input->'body'->>'shaping_revision' ~ '^sha256:[a-f0-9]{64}$',false)
 or jsonb_typeof(input->'body'->'transform') is distinct from 'array'
 or jsonb_array_length(input->'body'->'transform')<>16
 or jsonb_typeof(input->'references') is distinct from 'array'
 or jsonb_array_length(input->'references') not between 1 and 8 then raise exception 'Invalid frozen reconstruction input.';end if;
 if (select count(distinct r->'artifact'->>'id') from jsonb_array_elements(input->'references') r)<>jsonb_array_length(input->'references') then raise exception 'Reference identifiers must be unique.';end if;
 for ref in select * from jsonb_array_elements(input->'references') loop
  if not coalesce(ref->'artifact'->>'id' ~ '^[a-fA-F0-9-]{36}$',false)
  or not coalesce(ref->'artifact'->>'sha256' ~ '^[a-f0-9]{64}$',false)
  or not exists(select 1 from attachments where id=(ref->'artifact'->>'id')::uuid and order_id=oid and uploader_id=uid and kind='reference') then raise exception 'Owned private reference required.';end if;
 end loop;
 if retry_of is not null then
  select * into previous from reconstruction_jobs where id=request_reconstruction.retry_of and customer_id=uid and order_id=oid for update;
  if previous.id is null or previous.status not in ('blocked','unsupported','failed','cancelled') then raise exception 'Retry requires a terminal owned reconstruction.';end if;
  if previous.input->'body' is distinct from input->'body' or previous.input->'references' is distinct from input->'references' then raise exception 'Retry must retain the frozen body and references. Start a new request for changed inputs.';end if;
  n:=previous.attempt+1;
  if n>3 or exists(select 1 from reconstruction_jobs where reconstruction_jobs.retry_of=previous.id) then raise exception 'Reconstruction retry limit reached or retry already exists.';end if;
 end if;
 if exists(select 1 from reconstruction_jobs where order_id=oid and status in ('queued','preflight','reconstructing','fitting','appearance','validating','review')) then raise exception 'A reconstruction is already pending.';end if;
 if (select count(*) from reconstruction_jobs where customer_id=uid and created_at>now()-interval '1 day')>=10 then raise exception 'Daily reconstruction request limit reached.';end if;
 insert into reconstruction_jobs(order_id,customer_id,request_id,input,request_sha256,consent_version,attempt,retry_of)
 values(oid,uid,rid,input,input_hash,consent,n,retry_of) returning * into j;
 return jsonb_build_object('id',j.id);
end $$;
revoke all on function public.request_reconstruction(uuid,uuid,jsonb,text,text,uuid) from public,anon;
grant execute on function public.request_reconstruction(uuid,uuid,jsonb,text,text,uuid) to authenticated;

create function public.reconstruction_page(oid uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not active_account() or (is_admin_member() and not is_admin()) or not can_order(oid) then raise exception 'Order unavailable.';end if;
 return (select to_jsonb(s)-'id' from reconstruction_settings s where id)||jsonb_build_object(
 'jobs',coalesce((select jsonb_agg(to_jsonb(j)-'customer_id'-'generation_token'-'lease_until'-'claimed_at'-'result'-'candidate_path'-'candidate_sha256'-'candidate_manifest' order by created_at desc,id desc)
 from(select * from reconstruction_jobs where order_id=oid order by created_at desc,id desc limit 25) j),'[]'));
end $$;
revoke all on function public.reconstruction_page(uuid) from public,anon;
grant execute on function public.reconstruction_page(uuid) to authenticated;

create function public.cancel_reconstruction(jid uuid,expected_revision integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare j reconstruction_jobs;
begin
 if not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Active account required.';end if;
 select * into j from reconstruction_jobs where id=jid and (customer_id=auth.uid() or is_admin()) for update;
 if j.id is null then raise exception 'Reconstruction unavailable.';end if;
 if j.status='cancelled' and j.revision=expected_revision+1 then return jsonb_build_object('id',j.id,'revision',j.revision);end if;
 if j.revision is distinct from expected_revision or j.status not in ('queued','preflight','reconstructing','fitting','appearance','validating','review') then raise exception 'Reconstruction changed or is no longer pending.';end if;
 -- Retain outstanding upload lease until its deadline so deletion cannot race an in-flight write.
 update reconstruction_jobs set status='cancelled',diagnostic_code='cancelled',revision=revision+1 where id=jid returning * into j;
 return jsonb_build_object('id',j.id,'revision',j.revision);
end $$;
revoke all on function public.cancel_reconstruction(uuid,integer) from public,anon;
grant execute on function public.cancel_reconstruction(uuid,integer) to authenticated;

create function public.claim_reconstruction() returns setof reconstruction_jobs language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update reconstruction_jobs set status='failed',diagnostic_code='lease_expired',generation_token=null,lease_until=null,revision=revision+1
 where status in ('preflight','reconstructing','fitting','appearance','validating') and lease_until<now();
 return query update reconstruction_jobs j set status='preflight',generation_token=gen_random_uuid(),claimed_at=now(),lease_until=now()+interval '3 minutes',revision=j.revision+1
 where j.id in(select q.id from reconstruction_jobs q join profiles p on p.id=q.customer_id join orders o on o.id=q.order_id
 where q.status='queued' and p.disabled_at is null and o.status not in ('cancelled','refunded')
 and exists(select 1 from reconstruction_settings where id and enabled) order by q.created_at,q.id for update of q skip locked limit 1) returning j.*;
end $$;

create function public.reconstruction_heartbeat(jid uuid,token uuid,expected_revision integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare j reconstruction_jobs;
begin
 update reconstruction_jobs q set lease_until=least(now()+interval '3 minutes',q.claimed_at+interval '25 minutes')
 where q.id=jid and q.generation_token=token and q.revision=expected_revision and q.status in ('preflight','reconstructing','fitting','appearance','validating')
 and q.lease_until>now() and q.claimed_at>now()-interval '25 minutes'
 and exists(select 1 from profiles where id=q.customer_id and disabled_at is null)
 and exists(select 1 from orders where id=q.order_id and status not in ('cancelled','refunded'))
 and exists(select 1 from reconstruction_settings where id and enabled) returning q.* into j;
 if j.id is null then raise exception 'Reconstruction lease expired, changed, cancelled, or disabled.';end if;
 if (select count(*) from attachments a where a.order_id=j.order_id and a.uploader_id=j.customer_id and a.kind='reference'
 and a.id::text in(select r->'artifact'->>'id' from jsonb_array_elements(j.input->'references') r))<>jsonb_array_length(j.input->'references') then raise exception 'Reconstruction reference unavailable.';end if;
 return jsonb_build_object('revision',j.revision,'references',(select jsonb_agg(jsonb_build_object('id',a.id,'path',a.path)) from attachments a
 where a.order_id=j.order_id and a.uploader_id=j.customer_id and a.kind='reference' and a.id::text in(select r->'artifact'->>'id' from jsonb_array_elements(j.input->'references') r)));
end $$;

create function public.advance_reconstruction(jid uuid,token uuid,expected_revision integer,next_stage text) returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare current_stage text; rev integer;
begin
 perform reconstruction_heartbeat(jid,token,expected_revision);
 select status into current_stage from reconstruction_jobs where id=jid for update;
 if next_stage is distinct from (case current_stage when 'preflight' then 'reconstructing' when 'reconstructing' then 'fitting' when 'fitting' then 'appearance' when 'appearance' then 'validating' else null end) then raise exception 'Invalid reconstruction stage transition.';end if;
 update reconstruction_jobs set status=next_stage,revision=revision+1 where id=jid returning revision into rev;
 return rev;
end $$;

create function public.finish_reconstruction(jid uuid,token uuid,expected_revision integer,outcome text,code text,result jsonb,candidate_path text default null,candidate_sha256 text default null,candidate_manifest jsonb default null)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare j reconstruction_jobs;
begin
 select * into j from reconstruction_jobs where id=jid for update;
 -- An uncertain completed response can be reconciled only with byte-identical completion inputs.
 if j.generation_token=token and j.revision=expected_revision+1 and j.status=outcome and j.diagnostic_code is not distinct from code
 and j.result is not distinct from result and j.candidate_path is not distinct from candidate_path and j.candidate_sha256 is not distinct from candidate_sha256 and j.candidate_manifest is not distinct from candidate_manifest then return j.revision;end if;
 perform reconstruction_heartbeat(jid,token,expected_revision);
 if outcome not in ('review','blocked','unsupported','failed') or outcome is null then raise exception 'Reconstruction cannot publish an asset.';end if;
 if jsonb_typeof(result) is distinct from 'object' or octet_length(result::text)>262144 or result->'version' is distinct from '1'::jsonb
 or result->'request' is distinct from j.input or result->>'status' is distinct from outcome then raise exception 'Completion input mismatch.';end if;
 if outcome='review' then
  if j.status<>'validating' or code is not null or candidate_path is null or candidate_sha256 is null
  or candidate_path !~ ('^'||j.order_id::text||'/'||j.id::text||'/[a-f0-9-]{36}\.glb$')
  or candidate_sha256 !~ '^[a-f0-9]{64}$'
  or not coalesce(result->'provider'->>'execution' in ('local_inference','captured_inference'),false)
  or result->'geometry' is null or result->'geometry'='null'::jsonb
  or jsonb_typeof(candidate_manifest) is distinct from 'object' or octet_length(candidate_manifest::text)>262144
  or candidate_manifest->'version' is distinct from '3'::jsonb or candidate_manifest->>'mode' is distinct from 'reconstructed_snapshot'
  or candidate_manifest->>'request_sha256' is distinct from j.request_sha256
  or candidate_manifest->'body' is distinct from j.input->'body' or candidate_manifest->'references' is distinct from j.input->'references'
  or candidate_manifest->'provider' is distinct from result->'provider'
  or not coalesce(candidate_manifest->'provider'->>'id' in ('garment_particles','aipparel','chatgarment','captured'),false)
  or not coalesce(candidate_manifest->'provider'->>'weights_sha256' ~ '^[a-f0-9]{64}$',false)
  or not coalesce(candidate_manifest->'provider'->>'assistance' in ('automatic','operator_assisted'),false)
  or candidate_manifest->>'geometry_kind' is distinct from result->'geometry'->>'kind'
  or candidate_manifest->'quality' is distinct from result->'quality'
  or jsonb_typeof(candidate_manifest->'quality') is distinct from 'object'
  or not coalesce(candidate_manifest->'quality' ?& array['topology','body_preservation','clipping','drape','reference_likeness','visual_review','measured_fit'],false)
  or (select count(*) from jsonb_object_keys(candidate_manifest->'quality'))<>7
  or candidate_manifest->'quality'->'measured_fit' is distinct from 'false'::jsonb
  or exists(select 1 from jsonb_each_text(candidate_manifest->'quality') q where q.key<>'measured_fit' and q.value not in ('pending','pass','fail'))
  or candidate_manifest->'intent' is distinct from result->'intent' or candidate_manifest->'appearance' is distinct from result->'appearance'
  or candidate_manifest->'uncertainty' is distinct from result->'uncertainty'
  or not exists(select 1 from storage.objects where bucket_id='preview-assets' and name=candidate_path) then raise exception 'Validated private reconstruction candidate required.';end if;
 else
  if code is null or candidate_path is not null or candidate_sha256 is not null or candidate_manifest is not null then raise exception 'Sanitized failure code required; failed candidates stay unregistered.';end if;
 end if;
 update reconstruction_jobs set status=outcome,diagnostic_code=code,result=finish_reconstruction.result,
 candidate_path=finish_reconstruction.candidate_path,candidate_sha256=finish_reconstruction.candidate_sha256,
 candidate_manifest=finish_reconstruction.candidate_manifest,
 lease_until=null,revision=revision+1 where id=jid returning * into j;
 return j.revision;
end $$;
revoke all on function public.claim_reconstruction(),public.reconstruction_heartbeat(uuid,uuid,integer),public.advance_reconstruction(uuid,uuid,integer,text),public.finish_reconstruction(uuid,uuid,integer,text,text,jsonb,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.claim_reconstruction(),public.reconstruction_heartbeat(uuid,uuid,integer),public.advance_reconstruction(uuid,uuid,integer,text),public.finish_reconstruction(uuid,uuid,integer,text,text,jsonb,text,text,jsonb) to service_role;

-- Existing preview-assets storage policies still deny customer/tailor access: no ready job exists.
-- Protect registered reconstruction evidence from the administrator orphan-cleanup shortcut.
create or replace function public.can_remove_preview_orphan(path text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and is_admin() and not exists(select 1 from reference_preview_jobs where asset_path=path)
 and not exists(select 1 from reconstruction_jobs where candidate_path=path)
$$;
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_reconstruction;
revoke all on function public.complete_deletion_before_reconstruction(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 if exists(select 1 from reconstruction_jobs where customer_id=target and lease_until>now()) then raise exception 'Wait for reconstruction upload leases to quiesce.';end if;
 -- Storage removal/verification remains with the existing worker, including every order-prefixed orphan.
 delete from reconstruction_jobs where customer_id=target;
 perform complete_deletion_before_reconstruction(job_id);
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;

-- Optional bounded legacy diagnostics. Old worker behavior remains compatible before migration.
create function public.record_local_garment_diagnostic(job_id uuid,token uuid,stage text,code text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not coalesce(stage in ('input','body','pattern','simulation','validation','upload','reconciliation','lease'),false)
 or not coalesce(code in ('invalid_design','reference_unavailable','body_preparation_failed','pattern_generation_failed','simulation_failed','simulation_timeout','quality_gate_failed','asset_validation_failed','reference_mismatch','upload_failed','completion_uncertain','lease_lost','worker_stopped','preparation_failed'),false) then raise exception 'Invalid sanitized diagnostic.';end if;
 update reference_preview_jobs set generation_report=jsonb_build_object('diagnostic',jsonb_build_object('version',1,'stage',stage,'code',code))
 where id=job_id and generation_token=token and pipeline='local_blender' and status='processing' and lease_until>now();
end $$;
revoke all on function public.record_local_garment_diagnostic(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_local_garment_diagnostic(uuid,uuid,text,text) to service_role;
