-- Managed-service pilot. Old command implementations remain private for compatibility.
alter table public.profiles add column gender text not null default 'prefer_not_to_say' check(gender in ('male','female','prefer_not_to_say'));
alter table public.profiles add column body_form text not null default 'masculine' check(body_form in ('masculine','feminine'));
alter table public.orders add column customer_context jsonb not null default '{}';
alter table public.orders add column revision integer not null default 0;
alter table public.orders add column reservation_expires_at timestamptz;
alter table public.orders add column measurement_review jsonb;
alter table public.pilot_settings drop constraint pilot_settings_capacity_check;
alter table public.pilot_settings add constraint pilot_capacity check(capacity between 1 and 100);
alter table public.pilot_settings add column backup_operator text not null default '';
alter table public.pilot_settings add column inspection_location text not null default '';
alter table public.pilot_settings add column reservation_hours integer not null default 48 check(reservation_hours between 1 and 168);
update public.orders set reservation_expires_at=now()+interval '48 hours' where status='awaiting_payment';
create table public.command_receipts (
 user_id uuid not null references public.profiles, request_id uuid not null,
 action text not null, payload jsonb not null, result jsonb not null,
 created_at timestamptz not null default now(), primary key(user_id,request_id)
);
alter table public.command_receipts enable row level security;
revoke all on public.command_receipts from public,anon,authenticated;

create function public.expire_reservations() returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders; n integer:=0; begin
 for o in select * from orders where status='awaiting_payment' and reservation_expires_at<=now() order by id for update skip locked loop
  update quotes set status='superseded' where id=o.quote_id;
  update orders set status='assigned',quote_id=null,approved_spec=null,reservation_expires_at=null,revision=revision+1 where id=o.id;
  insert into events(order_id,kind,detail) values(o.id,'reservation_expired','{}');
  perform notify_order(o.id,'Your unpaid quote expired. Operations can prepare a fresh quote.');
  n:=n+1;
 end loop; return n;
end$$;
revoke all on function public.expire_reservations() from public,anon,authenticated;
grant execute on function public.expire_reservations() to service_role;

alter function public.command(text,jsonb) rename to command_inbox;
revoke all on function public.command_inbox(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); a boolean:=is_admin(); result jsonb; receipt command_receipts; rid uuid; o orders; q quotes; cfg pilot_settings; target uuid; clean jsonb; m measurement_versions; k text; begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 rid:=nullif(payload->>'request_id','')::uuid; clean:=payload-'request_id';
 if rid is not null then
  perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
  select * into receipt from command_receipts where user_id=uid and request_id=rid;
  if found then
   if receipt.action<>action or receipt.payload<>clean then raise exception 'Request ID was already used for different input.';end if;
   return receipt.result;
  end if;
 end if;
 -- Serialize capacity/expiry/payment paths using one lock, always before order locks.
 if action in ('publish_quote','approve_quote','withdraw_quote','assign','cancel','revise_measurements') then
  perform pg_advisory_xact_lock(710210005);
  perform expire_reservations();
 end if;
 if clean ? 'order_id' then
  select * into o from orders where id=(clean->>'order_id')::uuid for update;
  if o.id is null or not can_order(o.id) then raise exception 'Order unavailable.';end if;
  if clean ? 'expected_revision' and (clean->>'expected_revision')::integer<>o.revision then raise exception 'Order changed. Refresh and review before continuing.';end if;
 end if;
 if action='apply_maker' then raise exception 'Tailors are onboarded through the back office.';
 elsif action='onboard_maker' and a then
  target:=(clean->>'user_id')::uuid;
  update profiles set maker_status='pending' where id=target and maker_status in ('none','rejected');
  if not found then raise exception 'Choose an existing invited account without active maker access.';end if;
  insert into maker_settings(user_id) values(target) on conflict do nothing;
  result:=jsonb_build_object('id',target);
 elsif action='suspend_maker' and a then
  target:=(clean->>'user_id')::uuid;
  if length(trim(coalesce(clean->>'reason','')))<10 then raise exception 'Record suspension reason.';end if;
  update profiles set maker_status='rejected' where id=target and maker_status='approved';
  update maker_settings set paused=true where user_id=target;
  insert into events(order_id,kind,detail,actor_id) select id,'maker_suspended',clean,uid from orders where tailor_id=target and status not in ('delivered','cancelled','refunded');
  result:='{}';
 elsif action='revise_measurements' and o.customer_id=uid then
  if o.status not in ('requested','assigned','quoted','awaiting_payment') or coalesce((clean->>'confirmed')::boolean,false) is not true then raise exception 'Confirm revised measurements before payment; paid orders require support review.';end if;
  select * into m from measurement_versions where user_id=uid order by confirmed_at desc,id desc limit 1;
  if m.id is null then raise exception 'Save measurements first.';end if;
  foreach k in array required_measurements(o.garment) loop if not(m.values_cm ? k) then raise exception 'Missing measurement: %',k;end if;end loop;
  update quotes set status='superseded' where order_id=o.id;
  update orders set measurement_version_id=m.id,measurement_snapshot=(select jsonb_object_agg(key,value) from jsonb_each(m.values_cm) where key=any(required_measurements(o.garment))),
   customer_context=(select jsonb_build_object('gender',gender,'body_form',body_form,'guide_version','procedural-v1') from profiles where id=uid),measurement_review=null,quote_id=null,approved_spec=null,reservation_expires_at=null,status=case when tailor_id is null then 'requested' else 'assigned' end where id=o.id;
  insert into events(order_id,kind,detail,actor_id) values(o.id,action,jsonb_build_object('previous_measurement_version_id',o.measurement_version_id,'measurement_version_id',m.id),uid);
  perform notify_order(o.id,'Customer revised measurements. A new review, quote and approval are required.');
  result:=jsonb_build_object('id',o.id);
 elsif action='review_measurements'  and (a or o.tailor_id=uid) then
  if o.status not in ('assigned','quoted') or length(trim(coalesce(clean->>'notes','')))<10 then raise exception 'Review measurements before publishing and record findings.';end if;
  update orders set measurement_review=jsonb_build_object('reviewer',uid,'reviewed_at',now(),'notes',clean->>'notes','measurement_version_id',measurement_version_id) where id=o.id;
  insert into events(order_id,kind,detail,actor_id) values(o.id,action,clean,uid);
  result:=jsonb_build_object('id',o.id);
 else
  if action in ('profile','measurements') then
   update profiles set gender=coalesce(clean->>'gender',gender),body_form=coalesce(clean->>'body_form',body_form) where id=uid;
  end if;
  if action='publish_quote' and a then
   if not pilot_open() then raise exception 'Complete all pilot launch gates before publishing payable quotes.';end if;
   if o.measurement_review is null then raise exception 'Review order measurements before publishing.';end if;
   if exists(select 1 from orders where tailor_id=o.tailor_id and status='awaiting_payment' and id<>o.id) then raise exception 'Maker already has an unpaid reservation.';end if;
   select * into cfg from pilot_settings where id for update;
   if length(trim(cfg.backup_operator))<2 or length(trim(cfg.inspection_location))<5 then raise exception 'Name a backup operator and inspection location before opening paid ordering.';end if;
  end if;
  if action='ledger' and a and clean->>'kind'='maker_advance' then
   select * into q from quotes where id=o.quote_id;
   if coalesce((clean->>'materials_kobo')::bigint,0)+coalesce((clean->>'making_kobo')::bigint,0) is distinct from (clean->>'amount_kobo')::bigint then raise exception 'Allocate the full payment between materials and making.';end if;
   if coalesce((clean->>'making_kobo')::bigint,0)+coalesce((select sum((detail->>'making_kobo')::bigint) from events where order_id=o.id and kind='maker_advance'),0)>floor(q.making_kobo*0.30) then raise exception 'Advance cannot exceed 30 percent of making fees.';end if;
   if coalesce((clean->>'materials_kobo')::bigint,0)>0 and length(trim(coalesce(clean->>'materials_evidence','')))<10 then raise exception 'Record evidence for material costs.';end if;
  end if;
  if action='issue' and o.delivered_at<now()-interval '7 days' and not a then
   clean:=clean||jsonb_build_object('exception_review',true); -- Preserve access to support and statutory rights.
  end if;
  result:=command_inbox(action,clean);
  if action='pilot' and a then
   update pilot_settings set capacity=coalesce((clean->>'capacity')::int,capacity),backup_operator=coalesce(clean->>'backup_operator',backup_operator),inspection_location=coalesce(clean->>'inspection_location',inspection_location) where id;
  elsif action='request' then
   update orders set customer_context=(select jsonb_build_object('gender',gender,'body_form',body_form,'guide_version','procedural-v1') from profiles where id=uid) where id=(result->>'id')::uuid;
  elsif action='publish_quote' then
   update orders set reservation_expires_at=now()+make_interval(hours=>(select reservation_hours from pilot_settings where id)) where id=o.id;
  elsif action in ('withdraw_quote','cancel') then
   update orders set reservation_expires_at=null where id=o.id and status<>'awaiting_payment';
  end if;
 end if;
 if o.id is not null then update orders set revision=revision+1 where id=o.id;end if;
 if rid is not null then insert into command_receipts(user_id,request_id,action,payload,result) values(uid,rid,action,clean,result);end if;
 return result;
end$$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;

alter function public.prepare_checkout(uuid,uuid) rename to prepare_checkout_unexpired;
revoke all on function public.prepare_checkout_unexpired(uuid,uuid) from public,anon,authenticated,service_role;
create function public.prepare_checkout(customer uuid,oid uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(710210005);
 perform 1 from orders where id=oid for update;
 if exists(select 1 from orders where id=oid and status='awaiting_payment' and reservation_expires_at<=now()) then raise exception 'Quote reservation expired. Request a new quote.';end if;
 return prepare_checkout_unexpired(customer,oid);
end$$;
revoke all on function public.prepare_checkout(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_checkout(uuid,uuid) to service_role;
alter function public.settle_payment(text,bigint,text,bigint) rename to settle_payment_unexpired;
revoke all on function public.settle_payment_unexpired(text,bigint,text,bigint) from public,anon,authenticated,service_role;
create function public.settle_payment(ref text,verified_amount bigint,verified_currency text,verified_fees bigint default 0) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(710210005);
 perform expire_reservations();
 perform settle_payment_unexpired(ref,verified_amount,verified_currency,verified_fees);
end$$;
revoke all on function public.settle_payment(text,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.settle_payment(text,bigint,text,bigint) to service_role;
