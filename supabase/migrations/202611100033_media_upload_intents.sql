-- Persist intent BEFORE PUT. Unknown outcomes must survive retries and account cleanup.
create table public.media_upload_intents (
 logical_bucket text not null check(logical_bucket in ('order-images','automatic-images','preview-assets')),
 logical_path text not null check(length(logical_path) between 1 and 240),
 owner_id uuid not null references public.profiles(id),
 physical_bucket text not null, object_key text not null,
 content_type text not null, byte_size bigint not null check(byte_size>0 and byte_size<=10485760),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 primary key(logical_bucket,logical_path), unique(physical_bucket,object_key)
);
alter table public.media_upload_intents enable row level security;
revoke all on public.media_upload_intents from public,anon,authenticated,service_role;
grant select on public.media_upload_intents to service_role;
create function public.begin_media_upload(lb text,lp text,uid uuid,bucket_name text,key_name text,mime text,size_bytes bigint,digest text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare existing media_upload_intents; customer uuid;begin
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


create function public.assert_media_erasure_ready(uid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 -- Match both uploader ownership and customer-owned order namespaces.
 if exists(select 1 from media_registry where provider='s3' and (owner_id=uid or split_part(logical_path,'/',1) in(select id::text from orders where customer_id=uid)))
 or exists(select 1 from media_upload_intents where owner_id=uid or split_part(logical_path,'/',1) in(select id::text from orders where customer_id=uid)) then
 raise exception 'S3 version erasure or pending upload reconciliation required';end if;
end $$;
revoke all on function public.assert_media_erasure_ready(uuid) from public,anon,authenticated;
grant execute on function public.assert_media_erasure_ready(uuid) to service_role;
create or replace function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;begin
 select user_id into target from deletion_jobs where id=job_id for update;
 perform assert_media_erasure_ready(target);
 perform complete_deletion_before_s3(job_id);
end $$;
