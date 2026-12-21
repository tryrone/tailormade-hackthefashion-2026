-- Opt-in owned template/Blender route. Never makes a candidate customer-visible automatically.
alter table reference_preview_settings drop constraint reference_preview_settings_route_check;
alter table reference_preview_settings add constraint reference_preview_settings_route_check check(route in ('manual','local_blender'));
alter table reference_preview_jobs add column pipeline text not null default 'manual' check(pipeline in ('manual','local_blender'));
alter table reference_preview_jobs add column design jsonb;
alter table reference_preview_jobs add column generation_token uuid;
alter table reference_preview_jobs add column lease_until timestamptz;
alter table reference_preview_jobs add column generation_report jsonb;

create function public.valid_garment_design(d jsonb,g text) returns boolean language plpgsql immutable set search_path=public,pg_temp as $$
begin
 if jsonb_typeof(d)<>'object' or (select count(*) from jsonb_object_keys(d))<>6
 or d->'version' is distinct from '1'::jsonb or d->'confirmed' is distinct from 'true'::jsonb
 or d->>'fabric' is distinct from 'illustrative_medium_weight' or d->>'hidden_details' is distinct from 'plain_back_standard_seams'
 or not d ?& array['version','top','bottom','fabric','hidden_details','confirmed'] or g not in ('shirt','trousers','matching_set') then return false;end if;
 if (g='trousers') is distinct from (d->'top'='null'::jsonb) or (g='shirt') is distinct from (d->'bottom'='null'::jsonb) then return false;end if;
 if g<>'trousers' then
  if jsonb_typeof(d->'top')<>'object' or (select count(*) from jsonb_object_keys(d->'top'))<>3 or not (d->'top') ?& array['template','colour','buttons']
   or d->'top'->>'template' is distinct from 'polo_short_sleeve' or not coalesce(d->'top'->>'colour' in ('black','brown','navy','cream','white'),false) or d->'top'->'buttons' not in ('2'::jsonb,'3'::jsonb) then return false;end if;
 end if;
 if g<>'shirt' then
  if jsonb_typeof(d->'bottom')<>'object' or (select count(*) from jsonb_object_keys(d->'bottom'))<>3 or not (d->'bottom') ?& array['template','colour','leg']
   or d->'bottom'->>'template' is distinct from 'trousers' or not coalesce(d->'bottom'->>'colour' in ('black','brown','navy','cream','white'),false) or not coalesce(d->'bottom'->>'leg' in ('straight','tapered'),false) then return false;end if;
 end if;
 return true;
exception when others then return false;
end $$;
revoke all on function public.valid_garment_design(jsonb,text) from public,anon,authenticated;
alter table reference_preview_jobs add constraint local_design_required check(pipeline='manual' or coalesce(valid_garment_design(design,snapshot->>'garment'),false));

alter function public.command(text,jsonb) rename to command_before_local_garments;
revoke all on function public.command_before_local_garments(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg reference_preview_settings;result jsonb;g text;
begin
 if action<>'reference_preview_request' then return command_before_local_garments(action,payload);end if;
 -- Preserve original recovery semantics, including after the route/settings change.
 if exists(select 1 from command_receipts where user_id=auth.uid() and request_id=(command.payload->>'request_id')::uuid) then return command_before_local_garments(action,payload);end if;
 select * into cfg from reference_preview_settings where id for share;
 if cfg.route='local_blender' then
  select garment into g from orders where id=(payload->>'order_id')::uuid and customer_id=auth.uid();
  if g is null then raise exception 'Customer-owned order required.';end if;
  if cfg.consent_version<>'local-blender-v1' then raise exception 'Local processor disclosure must be configured before requesting previews.';end if;
  if payload->>'template_mode' is distinct from 'studio_review' and not coalesce(valid_garment_design(payload->'design',g),false) then raise exception 'Confirm supported polo/trouser details and assumed fabric. Unsupported designs require studio review.';end if;
 end if;
 result:=command_before_local_garments(action,payload);
 if cfg.route='local_blender' and payload->>'template_mode' is distinct from 'studio_review' then
  update reference_preview_jobs set pipeline='local_blender',design=payload->'design' where id=(result->>'id')::uuid;
 end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;

-- Keep frozen inputs immutable once assigned. Initial pipeline assignment is in the request transaction.
create function public.freeze_local_garment_input() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if old.pipeline='local_blender' and (new.design is distinct from old.design or new.pipeline<>old.pipeline or new.snapshot<>old.snapshot or new.reference_id<>old.reference_id or new.order_id<>old.order_id or new.customer_id<>old.customer_id or new.interpretation<>old.interpretation or new.inferred_details<>old.inferred_details or new.consent_version<>old.consent_version or new.processor<>old.processor) then raise exception 'Submitted garment inputs are immutable.';end if;
 return new;
end $$;
create trigger freeze_local_garment_input before update on reference_preview_jobs for each row execute function freeze_local_garment_input();

create or replace function public.reference_preview_page(oid uuid default null,before_time timestamptz default null,before_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Active account and administrator MFA required.';end if;
 if oid is null and not is_admin() then raise exception 'Order required.';end if;
 if oid is not null and not can_order(oid) then raise exception 'Order unavailable.';end if;
 return jsonb_build_object('settings',(select to_jsonb(s)-'id' from reference_preview_settings s where id),
 'jobs',coalesce((select jsonb_agg((to_jsonb(j)-'review_evidence'-'reviewed_by'-'claimed_at'-'customer_id'-'disclosure'-'consented_at'-'generation_token'-'lease_until'-'generation_report') || case when is_admin() then jsonb_build_object('generation_report',j.generation_report) else '{}'::jsonb end order by created_at desc,id desc)
 from(select * from reference_preview_jobs where (oid is null or order_id=oid) and (before_time is null or (created_at,id)<(before_time,before_id)) order by created_at desc,id desc limit 25)j),'[]'));
end $$;

-- The Edge manual worker never consumes local Blender jobs.
create or replace function public.claim_reference_previews() returns setof reference_preview_jobs language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update reference_preview_jobs set status='review',reason='Preparation interrupted; operator reconciliation required.',revision=revision+1 where pipeline='manual' and status='processing' and claimed_at<now()-interval '10 minutes';
 return query update reference_preview_jobs j set status='processing',claimed_at=now(),revision=j.revision+1
 where j.id in(select q.id from reference_preview_jobs q join profiles p on p.id=q.customer_id where q.pipeline='manual' and q.status='queued' and p.disabled_at is null and exists(select 1 from reference_preview_settings where id and enabled) order by q.created_at for update of q skip locked limit 5) returning j.*;
end $$;

create function public.claim_local_garment() returns setof reference_preview_jobs language plpgsql security definer set search_path=public,pg_temp as $$
begin
 -- No automatic retry after a crash; operators reconcile the private candidate first.
 update reference_preview_jobs set status='review',reason='Local preparation interrupted; studio review required.',generation_token=null,lease_until=null,revision=revision+1 where pipeline='local_blender' and status='processing' and lease_until<now();
 return query update reference_preview_jobs j set status='processing',claimed_at=now(),generation_token=gen_random_uuid(),lease_until=now()+interval '3 minutes',revision=j.revision+1
 where j.id in(select q.id from reference_preview_jobs q join profiles p on p.id=q.customer_id where q.pipeline='local_blender' and q.status='queued' and p.disabled_at is null and exists(select 1 from reference_preview_settings where id and enabled and route='local_blender' and consent_version='local-blender-v1') order by q.created_at for update of q skip locked limit 1) returning j.*;
end $$;
create function public.local_garment_heartbeat(job_id uuid,token uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs;path text;
begin
 update reference_preview_jobs q set lease_until=least(now()+interval '3 minutes',q.claimed_at+interval '25 minutes')
 where q.id=job_id and q.generation_token=token and q.pipeline='local_blender' and q.status='processing' and q.lease_until>now() and q.claimed_at>now()-interval '25 minutes'
 and exists(select 1 from profiles where id=q.customer_id and disabled_at is null)
 and exists(select 1 from reference_preview_settings where id and enabled and route='local_blender') returning q.* into j;
 if j.id is null then raise exception 'Local preview lease expired, cancelled, or disabled.';end if;
 select a.path into path from attachments a where a.id=j.reference_id and a.order_id=j.order_id and a.uploader_id=j.customer_id;
 if path is null then raise exception 'Approved reference unavailable.';end if;
 return jsonb_build_object('reference_path',path);
end $$;
create function public.finish_local_garment(job_id uuid,token uuid,expected_revision integer,path text,hash text,manifest jsonb,report jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs;
begin
 select * into j from reference_preview_jobs where id=job_id for update;
 perform 1 from profiles where id=j.customer_id and disabled_at is null for share;
 if not found or j.status<>'processing' or j.pipeline<>'local_blender' or j.generation_token is distinct from token or j.lease_until<=now() or j.revision is distinct from expected_revision then raise exception 'Local preview changed, cancelled, disabled, or lease expired.';end if;
 if not exists(select 1 from reference_preview_settings where id and enabled and route='local_blender') then raise exception 'Local previews disabled.';end if;
 if manifest->>'version' is distinct from '2' or manifest->>'mode' is distinct from 'simulated_snapshot' or manifest->'snapshot' is distinct from j.snapshot or manifest->'provenance'->'design' is distinct from j.design or manifest->'provenance'->>'pipeline' is distinct from 'tm-pattern-blender-v1' or not coalesce(manifest->'provenance'->>'reference_sha256' ~ '^[a-f0-9]{64}$',false) or report->'automated_quality_pass' is distinct from 'true'::jsonb or jsonb_typeof(report)<>'object' or octet_length(report::text)>16384 then raise exception 'Invalid local preview provenance.';end if;
 update reference_preview_jobs set status='review',reason=case when report->'automated_quality_pass'='true'::jsonb then 'Simulation complete; reference and device review required.' else 'Simulation needs correction; do not approve until quality issues are resolved.' end,generation_report=report,generation_token=null,lease_until=null,revision=revision+1 where id=j.id;
 perform register_reference_asset(j.id,expected_revision+1,path,hash,manifest);
end $$;
create function public.fail_local_garment(job_id uuid,token uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update reference_preview_jobs set status='review',reason='Automatic preparation could not complete. Studio review required; your order can continue.',generation_token=null,lease_until=null,revision=revision+1 where id=job_id and generation_token=token and pipeline='local_blender' and status='processing';
end $$;
revoke all on function public.claim_local_garment(),public.local_garment_heartbeat(uuid,uuid),public.finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb),public.fail_local_garment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_local_garment(),public.local_garment_heartbeat(uuid,uuid),public.finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb),public.fail_local_garment(uuid,uuid) to service_role;

-- Quiesce local upload leases before final deletion; even a cancelled process may
-- have a bounded storage request in flight. Expired leases are never resumed.
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_local_garments;
revoke all on function public.complete_deletion_before_local_garments(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 if exists(select 1 from reference_preview_jobs where customer_id=target and pipeline='local_blender' and lease_until>now()) then raise exception 'Wait for local garment upload leases to quiesce before deletion.';end if;
 perform complete_deletion_before_local_garments(job_id);
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
