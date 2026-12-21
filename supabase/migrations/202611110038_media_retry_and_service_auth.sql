-- Reject conflicting immutable content before creating a new durable intent.
-- Keep the existing advisory/profile/customer/retention locks and erasure gates.
do $migration$
declare definition text; needle text := ' insert into media_upload_intents('; guard text := $guard$
 if exists(select 1 from media_registry where logical_bucket=lb and logical_path=lp and
  (provider is distinct from 's3' or
   (owner_id,physical_bucket,object_key,content_type,byte_size,sha256)
   is distinct from (uid,bucket_name,key_name,mime,size_bytes,digest))) then
  raise exception 'Media identity already registered with different content';
 end if;
$guard$;
begin
 definition:=pg_get_functiondef('public.begin_media_upload(text,text,uuid,text,text,text,bigint,text)'::regprocedure);
 if (length(definition)-length(replace(definition,needle,'')))/length(needle)<>1 then
  raise exception 'Unexpected media reservation definition';
 end if;
 execute replace(definition,needle,guard||needle);
end $migration$;

-- Validate existing service JWTs through PostgREST, not unverified JWT decoding.
-- Invoker rights are essential: this must never elevate an authenticated caller.
create function public.media_service_authorized() returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select current_user='service_role'
$$;
revoke all on function public.media_service_authorized() from public,anon,authenticated;
grant execute on function public.media_service_authorized() to service_role;
