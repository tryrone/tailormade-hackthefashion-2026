-- Provider-neutral verified media. Server-only until consumer authorization is integrated.
-- This migration does not redirect reads/writes or mutate storage.objects.
create table public.media_registry (
 logical_bucket text not null check(logical_bucket in ('order-images','automatic-images','preview-assets')),
 logical_path text not null check(length(logical_path) between 1 and 240 and logical_path !~ '(^/|\.\.|[?%#])'),
 owner_id uuid not null references public.profiles(id),
 provider text not null check(provider in ('supabase','s3')),
 physical_bucket text not null check(length(physical_bucket) between 3 and 63),
 object_key text not null check(length(object_key) between 1 and 1024 and object_key !~ '(^/|\.\.|[?%#])'),
 content_type text not null,
 byte_size bigint not null check(byte_size > 0),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 verified_at timestamptz not null default now(),
 primary key(logical_bucket,logical_path),
 unique(provider,physical_bucket,object_key),
 check((logical_bucket='order-images' and byte_size<=8388608 and content_type in ('image/jpeg','image/png','image/webp'))
 or (logical_bucket='automatic-images' and byte_size<=4194304 and content_type='image/png')
 or (logical_bucket='preview-assets' and byte_size<=10485760 and content_type in ('model/gltf-binary','application/octet-stream')))
);
alter table public.media_registry enable row level security;
revoke all on public.media_registry from public,anon,authenticated;
grant select,insert,delete on public.media_registry to service_role;
-- Registration is immutable and idempotent only for identical verified content.
create function public.register_verified_media(lb text,lp text,uid uuid,provider_name text,bucket_name text,key_name text,mime text,size_bytes bigint,digest text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare existing media_registry;
begin
 perform 1 from profiles where id=uid and disabled_at is null for share;
 if not found then raise exception 'Active media owner required';end if;
 insert into media_registry(logical_bucket,logical_path,owner_id,provider,physical_bucket,object_key,content_type,byte_size,sha256)
 values(lb,lp,uid,provider_name,bucket_name,key_name,mime,size_bytes,digest)
 on conflict(logical_bucket,logical_path) do nothing;
 select * into existing from media_registry where logical_bucket=lb and logical_path=lp for share;
 if (existing.owner_id,existing.provider,existing.physical_bucket,existing.object_key,existing.content_type,existing.byte_size,existing.sha256)
 is distinct from (uid,provider_name,bucket_name,key_name,mime,size_bytes,digest) then
 raise exception 'Media identity already registered with different content';end if;
end $$;
revoke all on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.register_verified_media(text,text,uuid,text,text,text,text,bigint,text) to service_role;
