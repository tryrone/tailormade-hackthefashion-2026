-- Persist exempt place IDs only. Google display details live in request memory.
create or replace function public.valid_place(p jsonb) returns boolean language sql immutable as $$
 select p is null or p='null'::jsonb or (
  jsonb_typeof(p)='object' and p ? 'place_id'
  and (p-'place_id')='{}'::jsonb and jsonb_typeof(p->'place_id')='string'
  and length(p->>'place_id') between 1 and 256 and (p->>'place_id') ~ '^[A-Za-z0-9_-]+$'
 ) is true;
$$;

create function public.scrub_google_content(p jsonb) returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare result jsonb; item record;
begin
 if p is null or p='null'::jsonb then return p;end if;
 if jsonb_typeof(p)='array' then
  select coalesce(jsonb_agg(scrub_google_content(value)),'[]'::jsonb) into result from jsonb_array_elements(p);return result;
 end if;
 if jsonb_typeof(p)<>'object' then return p;end if;
 if p ? 'place_id' then
  if length(p->>'place_id') between 1 and 256 and coalesce(p->>'place_id','') ~ '^[A-Za-z0-9_-]+$' then return jsonb_build_object('place_id',p->>'place_id');end if;
  return 'null'::jsonb;
 end if;
 result:='{}'::jsonb;
 for item in select * from jsonb_each(p) loop
  result:=result||jsonb_build_object(item.key,scrub_google_content(item.value));
 end loop;
 if jsonb_typeof(p->'location')='object' and ((p->'location')-'place_id')<>'{}'::jsonb then
  result:=result||'{"street":"","city":"","addressNeedsReview":true}'::jsonb;
 end if;
 if jsonb_typeof(p->'delivery_location')='object' and ((p->'delivery_location')-'place_id')<>'{}'::jsonb then
  result:=result||'{"address":"","addressNeedsReview":true}'::jsonb;
  if jsonb_typeof(result->'delivery_details')='object' then
   result:=jsonb_set(result,'{delivery_details}',result->'delivery_details'||'{"street":"","city":""}'::jsonb);
  end if;
 end if;
 return result;
end $$;

-- The staging preflight has zero saved/order provider records. Do not silently destroy
-- business address text if this migration is later used in another environment.
do $$ begin
 if exists(select 1 from delivery_addresses where location is not null and not valid_place(location))
 or exists(select 1 from orders where delivery_location is not null and not valid_place(delivery_location)) then
  raise exception 'Legacy Google address records require reviewed text provenance and re-entry migration before activation.';
 end if;
end $$;
update request_drafts set payload=scrub_google_content(payload) where payload is distinct from scrub_google_content(payload);

-- A legacy client must not copy Google's response into a newly persisted draft.
create function public.guard_google_draft_content() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.payload is distinct from scrub_google_content(new.payload) then
  raise exception 'Update TailorMade and enter your delivery details again. Google preview data cannot be saved.';
 end if;
 return new;
end $$;
create trigger guard_google_draft_content before insert or update of payload on public.request_drafts
 for each row execute function public.guard_google_draft_content();

-- Reject nested provider metadata on the legacy direct-request path as well.
alter function public.command(text,jsonb) rename to command_before_place_references;
revoke all on function public.command_before_place_references(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if action in ('request','request_draft') and payload is distinct from scrub_google_content(payload) then
  raise exception 'Update TailorMade and enter your delivery details again. Google preview data cannot be saved.';
 end if;
 return command_before_place_references(action,payload);
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
revoke all on function public.scrub_google_content(jsonb) from public,anon;
grant execute on function public.scrub_google_content(jsonb) to authenticated,service_role;
