-- Null legacy service-owner IDs require database-backed attribution, not path guessing.
create function public.legacy_media_owner(lb text,lp text,stored_owner text) returns uuid language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result uuid;begin
 if nullif(stored_owner,'') is not null then return stored_owner::uuid;end if;
 if lb='automatic-images' then
  select owner_id into result from automatic_image_jobs where id::text=split_part(lp,'/',2) and owner_id::text=split_part(lp,'/',1)
  and split_part(lp,'/',3) in ('reference.png','avatar.png','result.png') and array_length(string_to_array(lp,'/'),1)=3;
 elsif lb='preview-assets' then
  select j.customer_id into result from reference_preview_jobs j join orders o on o.id=j.order_id and o.customer_id=j.customer_id
  where j.id::text=split_part(lp,'/',2) and o.id::text=split_part(lp,'/',1)
  and lp ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.glb$';
 elsif lb='order-images' then
  select a.uploader_id into result from attachments a join orders o on o.id=a.order_id where a.path=lp and o.id::text=split_part(lp,'/',1);
  if result is null then
   select customer_id into result from request_drafts where id::text=split_part(lp,'/',1)
   and (reference_path=lp or lp=id::text||'/'||(payload->>'reference_upload_id')||case payload->>'reference_content_type' when 'image/png' then '.png' when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' end);
  end if;
 end if;return result;
exception when invalid_text_representation then return null;
end $$;
revoke all on function public.legacy_media_owner(text,text,text) from public,anon,authenticated,service_role;
-- Local maintenance interface. Originals are retained; no provider activation occurs.
alter table public.media_registry add column retained_source_id uuid;
alter table public.media_registry add column retained_source_updated_at timestamptz;
alter table public.media_registry add column retained_source_sha256 text check(retained_source_sha256 is null or retained_source_sha256 ~ '^[a-f0-9]{64}$');
create function public.media_maintenance_inventory(after_bucket text default null,after_path text default null,page_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if page_limit<1 or page_limit>500 or (after_bucket is null)<>(after_path is null) then raise exception 'Invalid media inventory page';end if;
 return (with identities as (
 select logical_bucket,logical_path from media_registry
 union select logical_bucket,logical_path from media_upload_intents
 union select bucket_id,name from storage.objects where bucket_id in ('order-images','automatic-images','preview-assets')
 ), page as (
 select * from identities where after_bucket is null or (logical_bucket,logical_path)>(after_bucket,after_path)
 order by logical_bucket,logical_path limit page_limit
 ), rows as (
 select p.logical_bucket,p.logical_path,coalesce(r.owner_id,i.owner_id,legacy_media_owner(p.logical_bucket,p.logical_path,s.owner_id)) owner_id,
 coalesce(r.provider,case when i.logical_path is not null then 's3' else 'supabase' end) provider,
 coalesce(r.physical_bucket,i.physical_bucket,s.bucket_id) physical_bucket,
 coalesce(r.object_key,i.object_key,s.name) object_key,
 coalesce(r.byte_size,i.byte_size) byte_size,coalesce(r.content_type,i.content_type) content_type,
 coalesce(r.sha256,i.sha256) sha256,r.object_version_id,
 case when s.id is null then null else jsonb_build_object('id',s.id,'bucket',s.bucket_id,'path',s.name,
 'updated_at',to_jsonb(s)->'updated_at','metadata',to_jsonb(s)->'metadata','owner_id',s.owner_id) end legacy_source,
 i.logical_path is not null pending_intent
 from page p left join media_registry r using(logical_bucket,logical_path)
 left join media_upload_intents i using(logical_bucket,logical_path)
 left join storage.objects s on s.bucket_id=p.logical_bucket and s.name=p.logical_path
 ) select coalesce(jsonb_agg(to_jsonb(rows) order by logical_bucket,logical_path),'[]'::jsonb) from rows);
end $$;
create function public.register_migrated_media(lb text,lp text,uid uuid,provider_name text,bucket_name text,key_name text,mime text,size_bytes bigint,digest text,version_id text,source_id uuid,source_updated_at timestamptz,source_sha256 text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare source_record record; existing media_registry;begin
 if provider_name<>'s3' or source_sha256 is distinct from digest then raise exception 'Verified source digest required';end if;
 select * into source_record from storage.objects where bucket_id=lb and name=lp for share;
 if not found or source_record.id is distinct from source_id or
 (to_jsonb(source_record)->>'updated_at')::timestamptz is distinct from source_updated_at then
 raise exception 'Legacy source changed; migration refused';end if;
 if legacy_media_owner(lb,lp,source_record.owner_id) is distinct from uid or uid is null then raise exception 'Legacy source owner mismatch';end if;
 perform register_verified_media(lb,lp,uid,provider_name,bucket_name,key_name,mime,size_bytes,digest,version_id);
 select * into existing from media_registry where logical_bucket=lb and logical_path=lp for update;
 if existing.retained_source_id is not null and
 (existing.retained_source_id,existing.retained_source_updated_at,existing.retained_source_sha256)
 is distinct from (source_id,source_updated_at,source_sha256) then raise exception 'Retained source identity is immutable';end if;
 update media_registry set retained_source_id=source_id,retained_source_updated_at=source_updated_at,retained_source_sha256=source_sha256
 where logical_bucket=lb and logical_path=lp;
end $$;
revoke all on function public.media_maintenance_inventory(text,text,integer),public.register_migrated_media(text,text,uuid,text,text,text,text,bigint,text,text,uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.media_maintenance_inventory(text,text,integer),public.register_migrated_media(text,text,uuid,text,text,text,text,bigint,text,text,uuid,timestamptz,text) to service_role;

-- Refresh a DB-clock deadline for EVERY physical PUT, including retries of old intents.
alter table public.media_upload_intents add column last_attempt_at timestamptz;
create function public.reserve_media_write(lb text,lp text,uid uuid,bucket_name text,key_name text,mime text,size_bytes bigint,digest text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare started timestamptz;begin
 perform begin_media_upload(lb,lp,uid,bucket_name,key_name,mime,size_bytes,digest);
 started:=clock_timestamp();
 update media_upload_intents set last_attempt_at=started where logical_bucket=lb and logical_path=lp;
 return jsonb_build_object('write_expires_at',started+interval '30 seconds');
end $$;
revoke all on function public.reserve_media_write(text,text,uuid,text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.reserve_media_write(text,text,uuid,text,text,text,bigint,text) to service_role;
create or replace function public.assert_media_erasure_quiescent(lb text,lp text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare descriptor record; customer uuid; disabled boolean; expired boolean;begin
 -- Row locks span finalization; eligibility prevents any future reservation.
 perform 1 from media_registry where logical_bucket=lb and logical_path=lp for update;
 perform 1 from media_upload_intents where logical_bucket=lb and logical_path=lp for update;
 select customer_id into customer from orders where id::text=split_part(lp,'/',1);
 if customer is null then select customer_id into customer from request_drafts where id::text=split_part(lp,'/',1);end if;
 for descriptor in
  select owner_id,verified_at created_at from media_registry where logical_bucket=lb and logical_path=lp and provider='s3'
  union all select owner_id,greatest(created_at,last_attempt_at) created_at from media_upload_intents where logical_bucket=lb and logical_path=lp
 loop
  if descriptor.created_at>now()-interval '5 minutes' then raise exception 'Media upload is draining; retry after five minutes';end if;
  select exists(select 1 from profiles where id in (descriptor.owner_id,customer) and disabled_at is not null) into disabled;
  select lb='automatic-images' and exists(select 1 from automatic_image_jobs where id::text=split_part(lp,'/',2) and owner_id=descriptor.owner_id and owner_id::text=split_part(lp,'/',1) and expires_at<=now()) into expired;
  if not disabled and not expired then raise exception 'Media owner must be disabled or automatic image expired';end if;
 end loop;
end $$;
