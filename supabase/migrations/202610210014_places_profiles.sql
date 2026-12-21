-- Private address coordinates for customer delivery and tailor pickup planning.
alter table public.delivery_addresses add column location jsonb;
alter table public.orders add column delivery_location jsonb;
create table public.places_rate_limits(user_id uuid primary key references public.profiles on delete cascade, window_start timestamptz not null, requests integer not null);
alter table public.places_rate_limits enable row level security;
revoke all on public.places_rate_limits from public,anon,authenticated;
create function public.claim_places_request(uid uuid) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 if not exists(select 1 from profiles where id=uid and disabled_at is null) then return false;end if;
 insert into places_rate_limits values(uid,date_trunc('minute',now()),1)
 on conflict(user_id) do update set requests=case when places_rate_limits.window_start=date_trunc('minute',now()) then places_rate_limits.requests+1 else 1 end,window_start=date_trunc('minute',now()) returning requests into n;
 return n<=30;
end $$;
revoke all on function public.claim_places_request(uuid) from public,anon,authenticated;
grant execute on function public.claim_places_request(uuid) to service_role;
create function public.valid_place(p jsonb) returns boolean language sql immutable as $$
 select p is null or (jsonb_typeof(p)='object' and length(p->>'place_id') between 1 and 256 and length(p->>'formatted_address') between 5 and 500 and jsonb_typeof(p->'latitude')='number' and jsonb_typeof(p->'longitude')='number' and (p->>'latitude')::numeric between -90 and 90 and (p->>'longitude')::numeric between -180 and 180) is true;
$$;
alter table delivery_addresses add constraint address_location_valid check(valid_place(location));
alter table orders add constraint order_location_valid check(valid_place(delivery_location));
create function public.save_place_address(address_id uuid,address_label text,recipient_name text,phone_number text,street_address text,city_name text,place jsonb default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid;
begin
 if not valid_place(place) then raise exception 'Invalid address location.';end if;
 result:=save_address(address_id,address_label,recipient_name,phone_number,street_address,city_name);
 update delivery_addresses set location=place where id=result and user_id=auth.uid();return result;
end $$;
revoke all on function public.save_place_address(uuid,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.save_place_address(uuid,text,text,text,text,text,jsonb) to authenticated;
-- Keep profile and future measurement snapshots aligned; no user-facing body toggle.
create function public.sync_profile_body() returns trigger language plpgsql as $$
begin
 if new.gender in ('male','female') then new.body_form:=case when new.gender='female' then 'feminine' else 'masculine' end;end if;
 return new;
end $$;
create trigger sync_profile_body before insert or update on public.profiles for each row execute function public.sync_profile_body();
-- Wrap the existing command so order addresses keep immutable courier coordinates.
alter function public.command(text,jsonb) rename to command_before_places;
revoke all on function public.command_before_places(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if action='request' and not valid_place(payload->'delivery_location') then raise exception 'Invalid delivery location.';end if;
 result:=command_before_places(action,payload);
 if action='request' and payload ? 'delivery_location' then
  update orders set delivery_location=payload->'delivery_location' where id=(result->>'id')::uuid and customer_id=auth.uid() and delivery_location is null;
 end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
-- Preserve the existing separation: makers do not receive customer delivery coordinates.
do $$ declare definition text;begin
 definition:=pg_get_functiondef('public.workspace_before_deletion(timestamptz,uuid,integer,uuid)'::regprocedure);
 definition:=replace(definition,'to_jsonb(o)-''address''','to_jsonb(o)-''delivery_location''-''address''');
 execute definition;
end $$;
create function public.operator_addresses(owner_id uuid) returns setof public.delivery_addresses language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not is_admin() then raise exception 'Administrator MFA required.';end if;
 return query select * from delivery_addresses where user_id=owner_id order by created_at;
end $$;
revoke all on function public.operator_addresses(uuid) from public,anon;
grant execute on function public.operator_addresses(uuid) to authenticated;
-- Coordinates follow the existing personal-data deletion job.
do $$ declare definition text;begin
 definition:=pg_get_functiondef('public.complete_deletion_data(uuid)'::regprocedure);
 definition:=replace(definition,'address=''[removed]''','delivery_location=null,address=''[removed]''');
 execute definition;
end $$;
-- Clear pins when older clients edit the text through the legacy address RPC.
create function public.clear_stale_address_pin() returns trigger language plpgsql as $$
begin
 if new.street is distinct from old.street or new.city is distinct from old.city then new.location:=null;end if;
 return new;
end $$;
create trigger clear_stale_address_pin before update of street,city on public.delivery_addresses for each row execute function public.clear_stale_address_pin();
