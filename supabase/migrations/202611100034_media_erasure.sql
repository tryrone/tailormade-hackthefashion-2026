-- Minimal tombstones prevent another active uploader resurrecting an erased identity.
create table public.media_erasure_tombstones(logical_bucket text not null,logical_path text not null,erased_at timestamptz not null default now(),primary key(logical_bucket,logical_path));
alter table public.media_erasure_tombstones enable row level security;
revoke all on public.media_erasure_tombstones from public,anon,authenticated,service_role;
create or replace function public.begin_media_upload(lb text,lp text,uid uuid,bucket_name text,key_name text,mime text,size_bytes bigint,digest text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare existing media_upload_intents; customer uuid;begin
 perform pg_advisory_xact_lock(hashtextextended(lb||'/'||lp,0));
 if exists(select 1 from media_erasure_tombstones where logical_bucket=lb and logical_path=lp) then raise exception 'Media identity permanently erased';end if;
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found then raise exception 'Active media owner required';end if;
 -- An administrator/maker may upload for a different customer. Serialize the
 -- reservation against that customer's disable-and-delete profile lock too.
 if lb in ('order-images','preview-assets') then
  select customer_id into customer from orders where id::text=split_part(lp,'/',1);
  if customer is null then
   select customer_id into customer from request_drafts where id::text=split_part(lp,'/',1);
  end if;
  if customer is null then raise exception 'Related media request required';end if;
  perform 1 from profiles where id=customer and disabled_at is null for share;
  if not found then raise exception 'Active media customer required';end if;
 end if;

 if lb='automatic-images' then
  perform 1 from automatic_image_jobs where owner_id=uid and owner_id::text=split_part(lp,'/',1)
   and id::text=split_part(lp,'/',2) and expires_at>now()
   and split_part(lp,'/',3) in ('reference.png','avatar.png','result.png')
   and array_length(string_to_array(lp,'/'),1)=3 for share;
  if not found then raise exception 'Unexpired owned automatic image job required';end if;
 end if;
 insert into media_upload_intents(logical_bucket,logical_path,owner_id,physical_bucket,object_key,content_type,byte_size,sha256)
 values(lb,lp,uid,bucket_name,key_name,mime,size_bytes,digest) on conflict(logical_bucket,logical_path) do nothing;
 select * into existing from media_upload_intents where logical_bucket=lb and logical_path=lp for share;
 if (existing.owner_id,existing.physical_bucket,existing.object_key,existing.content_type,existing.byte_size,existing.sha256)
 is distinct from (uid,bucket_name,key_name,mime,size_bytes,digest) then raise exception 'Upload intent conflicts with reserved content';end if;
end $$;
revoke all on function public.begin_media_upload(text,text,uuid,text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.begin_media_upload(text,text,uuid,text,text,text,bigint,text) to service_role;
create or replace function public.register_verified_media(lb text,lp text,uid uuid,provider_name text,bucket_name text,key_name text,mime text,size_bytes bigint,digest text,version_id text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare existing media_registry;
begin
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found then raise exception 'Active media owner required';end if;
 if provider_name='s3' then perform begin_media_upload(lb,lp,uid,bucket_name,key_name,mime,size_bytes,digest);end if;
 insert into media_registry(logical_bucket,logical_path,owner_id,provider,physical_bucket,object_key,content_type,byte_size,sha256,object_version_id)
 values(lb,lp,uid,provider_name,bucket_name,key_name,mime,size_bytes,digest,version_id)
 on conflict(logical_bucket,logical_path) do nothing;
 select * into existing from media_registry where logical_bucket=lb and logical_path=lp for share;
 if (existing.owner_id,existing.provider,existing.physical_bucket,existing.object_key,existing.content_type,existing.byte_size,existing.sha256,existing.object_version_id)
 is distinct from (uid,provider_name,bucket_name,key_name,mime,size_bytes,digest,version_id) then
 raise exception 'Media identity already registered with different content';end if;
delete from media_upload_intents where logical_bucket=lb and logical_path=lp
 and owner_id=uid and physical_bucket=bucket_name and object_key=key_name
 and content_type=mime and byte_size=size_bytes and sha256=digest and provider_name='s3';
end $$;
revoke all on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text,text) to service_role;



create function public.media_erasure_inventory(uid uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with namespaces as (select id::text id from orders where customer_id=uid union select id::text from request_drafts where customer_id=uid),
 descriptors as (
 select logical_bucket,logical_path,owner_id,physical_bucket,object_key,object_version_id,sha256,verified_at created_at from media_registry where provider='s3'
 union all select logical_bucket,logical_path,owner_id,physical_bucket,object_key,null,sha256,created_at from media_upload_intents)
 select coalesce(jsonb_agg(to_jsonb(d)),'[]'::jsonb) from descriptors d where owner_id=uid or split_part(logical_path,'/',1) in(select id from namespaces)
$$;
create or replace function public.assert_media_erasure_ready(uid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if jsonb_array_length(media_erasure_inventory(uid))>0 then raise exception 'S3 version erasure or pending upload reconciliation required';end if;
end $$;
create function public.assert_media_erasure_quiescent(lb text,lp text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare descriptor record; customer uuid; disabled boolean; expired boolean;begin
 -- Row locks span finalization; eligibility prevents any future reservation.
 perform 1 from media_registry where logical_bucket=lb and logical_path=lp for update;
 perform 1 from media_upload_intents where logical_bucket=lb and logical_path=lp for update;
 select customer_id into customer from orders where id::text=split_part(lp,'/',1);
 if customer is null then select customer_id into customer from request_drafts where id::text=split_part(lp,'/',1);end if;
 for descriptor in
  select owner_id,verified_at created_at from media_registry where logical_bucket=lb and logical_path=lp and provider='s3'
  union all select owner_id,created_at from media_upload_intents where logical_bucket=lb and logical_path=lp
 loop
  if descriptor.created_at>now()-interval '5 minutes' then raise exception 'Media upload is draining; retry after five minutes';end if;
  select exists(select 1 from profiles where id in (descriptor.owner_id,customer) and disabled_at is not null) into disabled;
  select lb='automatic-images' and exists(select 1 from automatic_image_jobs where id::text=split_part(lp,'/',2) and owner_id=descriptor.owner_id and owner_id::text=split_part(lp,'/',1) and expires_at<=now()) into expired;
  if not disabled and not expired then raise exception 'Media owner must be disabled or automatic image expired';end if;
 end loop;
end $$;
create function public.finalize_media_erasure(lb text,lp text,bucket_name text,key_name text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lb||'/'||lp,0));
 perform assert_media_erasure_quiescent(lb,lp);
 if exists(select 1 from media_registry where logical_bucket=lb and logical_path=lp and (provider<>'s3' or physical_bucket<>bucket_name or object_key<>key_name))
 or exists(select 1 from media_upload_intents where logical_bucket=lb and logical_path=lp and (physical_bucket<>bucket_name or object_key<>key_name)) then raise exception 'Media erasure identity mismatch';end if;
 -- Trusted worker calls only AFTER enumerating/removing all versions and delete markers,
 -- then repeating enumeration to verify emptiness. HEAD 404 is not proof of erasure.
 insert into media_erasure_tombstones(logical_bucket,logical_path) values(lb,lp) on conflict do nothing;
 delete from media_registry where logical_bucket=lb and logical_path=lp and provider='s3' and physical_bucket=bucket_name and object_key=key_name;
 delete from media_upload_intents where logical_bucket=lb and logical_path=lp and physical_bucket=bucket_name and object_key=key_name;
end $$;
revoke all on function public.media_erasure_inventory(uuid),public.assert_media_erasure_quiescent(text,text),public.finalize_media_erasure(text,text,text,text) from public,anon,authenticated;
grant execute on function public.media_erasure_inventory(uuid),public.assert_media_erasure_quiescent(text,text),public.finalize_media_erasure(text,text,text,text) to service_role;
