-- New requests must have enough customer and delivery data for the full outfit journey.
-- Existing orders and idempotent retries retain their original immutable snapshots.
alter function public.command(text,jsonb) rename to command_before_request_details;
do $$ begin
 execute replace(pg_get_functiondef('public.command_before_request_details(text,jsonb)'::regprocedure),
  'command.payload','command_before_request_details.payload');
end $$;
revoke all on function public.command_before_request_details(text,jsonb) from public,anon,authenticated;

create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); p profiles; m measurement_versions; d jsonb:=payload->'delivery_details';
 rid uuid; result jsonb; delivery_text text;
begin
 if action='request' then
  if uid is null or not active_account() or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then
   raise exception 'Verify your email before continuing.';
  end if;
  select * into p from profiles where id=uid for update;
  rid:=nullif(payload->>'request_id','')::uuid;
  if rid is not null then
   perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
   if exists(select 1 from command_receipts where user_id=uid and request_id=rid) then
    return command_before_request_details(action,payload);
   end if;
  end if;
  if coalesce((payload->>'confirmed')::boolean,false) is not true then raise exception 'Confirm your current measurements.';end if;
  if length(trim(p.name))<2 then raise exception 'Complete your full name in Personal details.';end if;
  if p.gender not in ('male','female') or p.body_form not in ('masculine','feminine') then raise exception 'Save your body model in Personal details.';end if;
  select * into m from measurement_versions where user_id=uid order by confirmed_at desc,id desc limit 1;
  if m.id is null or jsonb_typeof(m.values_cm->'height') is distinct from 'number' then
   raise exception 'Save your height and all required outfit measurements before sending your request.';
  end if;
  if (m.values_cm->>'height')::numeric<=0 or (m.values_cm->>'height')::numeric>230 then raise exception 'Enter a valid height in centimetres.';end if;
  if m.body_form<>p.body_form then raise exception 'Confirm measurements for your saved body model.';end if;
  if jsonb_typeof(d) is distinct from 'object' then raise exception 'Complete delivery details, including recipient and phone number.';end if;
  if length(trim(coalesce(d->>'recipient',''))) not between 2 and 120
   or length(trim(coalesce(d->>'street',''))) not between 5 and 300
   or length(trim(coalesce(d->>'city',''))) not between 2 and 120
   or length(trim(coalesce(d->>'label',''))) not between 1 and 40
   or length(coalesce(d->>'phone',''))>30
   or regexp_replace(coalesce(d->>'phone',''),'[[:space:]()+.\-]','','g') !~ '^[0-9]{7,15}$'
   or length(coalesce(d->>'unit',''))>120 or length(coalesce(d->>'landmark',''))>200
   or length(coalesce(d->>'instructions',''))>500 then
   raise exception 'Complete a valid delivery recipient, phone, street and city.';
  end if;
  delivery_text:=concat_ws(E'\n',trim(d->>'recipient')||', '||trim(d->>'phone'),
   concat_ws(', ',nullif(trim(d->>'unit'),''),trim(d->>'street'),trim(d->>'city')),
   case when nullif(trim(d->>'landmark'),'') is not null then 'Landmark: '||trim(d->>'landmark') end,
   case when nullif(trim(d->>'instructions'),'') is not null then 'Instructions: '||trim(d->>'instructions') end);
  if payload->>'address' is distinct from delivery_text then raise exception 'Review your delivery address again.';end if;
 end if;
 result:=command_before_request_details(action,payload);
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
