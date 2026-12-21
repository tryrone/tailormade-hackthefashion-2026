-- A selected Google place needs no duplicate postal/contact form. Keep only its ID.
create function public.place_only_delivery(d jsonb,p jsonb) returns boolean language sql immutable as $$
 select jsonb_typeof(d)='object' and jsonb_typeof(p)='object' and valid_place(p)
 and coalesce(trim(d->>'street'),'')='' and coalesce(trim(d->>'city'),'')='';
$$;
create function public.valid_delivery_details(d jsonb,p jsonb) returns boolean language sql immutable as $$
 select coalesce(jsonb_typeof(d)='object'
 and length(trim(coalesce(d->>'label',''))) between 1 and 40
 and length(coalesce(d->>'recipient',''))<=120
 and length(coalesce(d->>'phone',''))<=30
 and length(coalesce(d->>'unit',''))<=120 and length(coalesce(d->>'landmark',''))<=200
 and length(coalesce(d->>'instructions',''))<=500
 and (
  (place_only_delivery(d,p) and (coalesce(d->>'phone','')='' or regexp_replace(d->>'phone','[[:space:]()+.\-]','','g') ~ '^[0-9]{7,15}$'))
  or (length(trim(coalesce(d->>'recipient',''))) between 2 and 120
   and length(trim(coalesce(d->>'street',''))) between 5 and 300
   and length(trim(coalesce(d->>'city',''))) between 2 and 120
   and regexp_replace(coalesce(d->>'phone',''),'[[:space:]()+.\-]','','g') ~ '^[0-9]{7,15}$')
 ),false);
$$;
create function public.delivery_address_text(d jsonb,p jsonb) returns text language sql immutable as $$
 select concat_ws(E'\n',nullif(concat_ws(', ',nullif(trim(d->>'recipient'),''),nullif(trim(d->>'phone'),'')),''),
 case when place_only_delivery(d,p) then 'Selected Google location'
 else concat_ws(', ',nullif(trim(d->>'unit'),''),trim(d->>'street'),trim(d->>'city')) end,
 case when nullif(trim(d->>'landmark'),'') is not null then 'Landmark: '||trim(d->>'landmark') end,
 case when nullif(trim(d->>'instructions'),'') is not null then 'Instructions: '||trim(d->>'instructions') end);
$$;

alter table public.delivery_addresses drop constraint delivery_addresses_recipient_check,
 drop constraint delivery_addresses_phone_check,drop constraint delivery_addresses_street_check,
 drop constraint delivery_addresses_city_check;
alter table public.delivery_addresses add constraint delivery_address_details_valid check(valid_delivery_details(
 jsonb_build_object('label',label,'recipient',recipient,'phone',phone,'street',street,'city',city,'unit',unit,'landmark',landmark,'instructions',instructions),location));

create or replace function public.clear_stale_address_pin() returns trigger language plpgsql as $$
begin
 if (new.street is distinct from old.street or new.city is distinct from old.city)
 and (new.street<>'' or new.city<>'') then new.location:=null;end if;
 return new;
end $$;
create or replace function public.save_place_address(address_id uuid,address_label text,recipient_name text,phone_number text,street_address text,city_name text,place jsonb default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); result uuid;
begin
 if uid is null then raise exception 'Sign in to save an address.';end if;
 if not valid_place(place) then raise exception 'Invalid address location.';end if;
 if address_id is null then
  insert into delivery_addresses(user_id,label,recipient,phone,street,city,location)
  values(uid,trim(address_label),trim(coalesce(recipient_name,'')),trim(coalesce(phone_number,'')),trim(coalesce(street_address,'')),trim(coalesce(city_name,'')),place) returning id into result;
 else
  update delivery_addresses set label=trim(address_label),recipient=trim(coalesce(recipient_name,'')),phone=trim(coalesce(phone_number,'')),street=trim(coalesce(street_address,'')),city=trim(coalesce(city_name,'')),location=place
  where id=address_id and user_id=uid returning id into result;
  if result is null then raise exception 'Address is unavailable.';end if;
 end if;
 return result;
end $$;

-- Update the two existing validators, preserving every other request/idempotency gate.
do $$ declare target text;definition text;start_at integer;end_at integer;tail text;
begin
 foreach target in array array['command_before_request_finalization','command_before_reviewed_measurements'] loop
  definition:=pg_get_functiondef(('public.'||target||'(text,jsonb)')::regprocedure);
  start_at:=strpos(definition,'if length(trim(coalesce(d->>''recipient'',''''))) not between 2 and 120');
  if start_at=0 then raise exception 'Expected delivery validator missing in %',target;end if;
  tail:=substr(definition,start_at);end_at:=strpos(tail,'delivery_text:=concat_ws');
  if end_at=0 then raise exception 'Expected delivery text assignment missing in %',target;end if;
  definition:=substr(definition,1,start_at-1)||'if not valid_delivery_details(d,payload->''delivery_location'') then raise exception ''Complete a valid delivery recipient, phone, street and city, or choose a Google place.'';end if;'||E'\n'||substr(tail,end_at);
  start_at:=strpos(definition,'delivery_text:=concat_ws');tail:=substr(definition,start_at);
  end_at:=strpos(tail,'if payload->>''address'' is distinct from delivery_text');
  if end_at=0 then raise exception 'Expected address comparison missing in %',target;end if;
  definition:=substr(definition,1,start_at-1)||'delivery_text:=delivery_address_text(d,payload->''delivery_location'');'||E'\n'||substr(tail,end_at);
  execute definition;
 end loop;
end $$;
