-- Local source only. Activation requires verified version-aware erasure and backup.
alter table public.media_registry add column object_version_id text;
alter table public.media_registry add constraint s3_version_required check(provider<>'s3' or (object_version_id is not null and length(object_version_id)>0 and object_version_id<>'null'));
drop function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text);
create function public.register_verified_media(lb text,lp text,uid uuid,provider_name text,bucket_name text,key_name text,mime text,size_bytes bigint,digest text,version_id text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare existing media_registry;
begin
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found then raise exception 'Active media owner required';end if;
 insert into media_registry(logical_bucket,logical_path,owner_id,provider,physical_bucket,object_key,content_type,byte_size,sha256,object_version_id)
 values(lb,lp,uid,provider_name,bucket_name,key_name,mime,size_bytes,digest,version_id)
 on conflict(logical_bucket,logical_path) do nothing;
 select * into existing from media_registry where logical_bucket=lb and logical_path=lp for share;
 if (existing.owner_id,existing.provider,existing.physical_bucket,existing.object_key,existing.content_type,existing.byte_size,existing.sha256,existing.object_version_id)
 is distinct from (uid,provider_name,bucket_name,key_name,mime,size_bytes,digest,version_id) then
 raise exception 'Media identity already registered with different content';end if;
end $$;
revoke all on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text,text) to service_role;

-- Trusted existence surface, not fabricated storage.objects rows. Registry takes precedence.
create view public.verified_media_objects as
 select bucket_id,name,owner_id from storage.objects s where not exists(select 1 from public.media_registry m where m.logical_bucket=s.bucket_id and m.logical_path=s.name)
 union all select logical_bucket,logical_path,owner_id::text from public.media_registry;
revoke all on public.verified_media_objects from public,anon,authenticated;
grant select on public.verified_media_objects to service_role;
-- Preserve every historical command wrapper and its authorization checks. Replace only the
-- private existence/inventory source, never storage RLS policies or physical storage rows.
do $$declare f record; definition text; expected jsonb := '{"command_pilot": 1, "deletion_control": 1, "claim_deletion_jobs": 1, "complete_deletion_before_reference_preview": 1, "register_reference_asset": 1, "deletion_preview_asset_paths": 1, "complete_deletion_before_local_garments": 1, "finish_reconstruction": 1, "deletion_automatic_image_paths": 1, "command_before_reviewed_measurements": 2}'; seen integer:=0; reconstruction_functions integer; reconstruction_tables integer;begin
 -- Migration 025 is an optional, deliberately undeployed feature in staging.
 -- Accept only its complete absence or its complete known function/table surface.
 select count(*) into reconstruction_functions from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prokind='f' and p.proname=any(array[
 'freeze_reconstruction_input','request_reconstruction','reconstruction_page','cancel_reconstruction',
 'claim_reconstruction','reconstruction_heartbeat','advance_reconstruction','finish_reconstruction',
 'complete_deletion_before_reconstruction','record_local_garment_diagnostic']);
 reconstruction_tables:=(case when to_regclass('public.reconstruction_jobs') is null then 0 else 1 end)
 +(case when to_regclass('public.reconstruction_settings') is null then 0 else 1 end);
 if reconstruction_functions=0 and reconstruction_tables=0 then
  expected:=expected-'finish_reconstruction';
 elsif reconstruction_functions<>10 or reconstruction_tables<>2 then
  raise exception 'Partial reconstruction feature drift; review optional migration 025';
 end if;
 for f in select p.oid,p.proname,p.prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.prosrc like '%storage.objects%' loop
  if not expected ? f.proname or (length(f.prosrc)-length(replace(f.prosrc,'from storage.objects','')))/length('from storage.objects') <> (expected->>f.proname)::integer then raise exception 'Unexpected media gate definition: %',f.proname;end if;
  seen:=seen+1;
  definition:=pg_get_functiondef(f.oid);
  definition:=replace(definition,'from storage.objects','from public.verified_media_objects');
  -- FOR SHARE cannot lock a union view. Registration is immutable; active-profile locks
  -- already serialize these commands with account deletion.
  definition:=replace(definition, 'and owner_id=uid::text for share;', 'and owner_id=uid::text;');
  execute definition;
 end loop;
 if seen<>(select count(*) from jsonb_object_keys(expected)) then raise exception 'Missing expected media gates';end if;
end $$;
-- Do not allow an old worker to claim successful erasure of versioned S3 content.
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_s3;
revoke all on function public.complete_deletion_before_s3(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;begin
 select user_id into target from deletion_jobs where id=job_id for update;
 if exists(select 1 from media_registry where provider='s3' and (owner_id=target or split_part(logical_path,'/',1) in(select id::text from orders where customer_id=target))) then
 raise exception 'Version-aware S3 erasure has not been verified. Keep deletion pending.';end if;
 perform complete_deletion_before_s3(job_id);
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
create function public.media_read_allowed(lb text,lp text) returns boolean language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not active_account() then return false;end if;
 if lb='order-images' then return can_order(split_part(lp,'/',1)::uuid) or (owns_request_draft(split_part(lp,'/',1)::uuid) and exists(select 1 from verified_media_objects where bucket_id=lb and name=lp and owner_id=auth.uid()::text));
 elsif lb='preview-assets' then return can_preview_asset(lp);
 elsif lb='automatic-images' then return exists(select 1 from automatic_image_jobs where owner_id=auth.uid() and id::text=split_part(lp,'/',2) and result_path=lp and status='ready' and expires_at>now());
 end if;return false;
exception when invalid_text_representation then return false;
end $$;
create function public.media_upload_owner(lb text,lp text) returns uuid language plpgsql stable security definer set search_path=public,pg_temp as $$
declare oid uuid;begin
 if not active_account() then return null;end if;
 oid:=split_part(lp,'/',1)::uuid;
 if lb='order-images' and (owns_request_draft(oid) or can_upload(oid,'reference') or can_upload(oid,'progress') or can_upload(oid,'issue')) then return auth.uid();end if;
 if lb='preview-assets' and is_admin() and exists(select 1 from reference_preview_jobs where order_id=oid and id::text=split_part(lp,'/',2) and status='review') then return auth.uid();end if;
 return null;
exception when invalid_text_representation then return null;
end $$;
revoke all on function public.media_read_allowed(text,text),public.media_upload_owner(text,text) from public,anon;
grant execute on function public.media_read_allowed(text,text),public.media_upload_owner(text,text) to authenticated;
