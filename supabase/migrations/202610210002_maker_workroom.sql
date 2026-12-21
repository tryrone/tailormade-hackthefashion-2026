-- Maker workroom: explicit acceptance, private settings, requests and allocated payments.
alter table public.orders add column accepted_at timestamptz;
-- Existing quoted/paid work already had an implicit acceptance.
update public.orders set accepted_at=created_at where tailor_id is not null and status not in ('requested','assigned');
create table public.maker_settings (
 user_id uuid primary key references public.profiles,
 studio_name text not null default '' check(length(studio_name)<=120),
 area text not null default '' check(length(area)<=160), phone text not null default '' check(length(phone)<=40),
 categories text[] not null default '{}' check(categories <@ array['shirt','trousers','matching_set']::text[]),
 capacity integer not null default 2 check(capacity between 1 and 2),
 paused boolean not null default false, next_available date,
 payout_name text not null default '' check(length(payout_name)<=120),
 payout_bank text not null default '' check(length(payout_bank)<=120),
 payout_last4 text not null default '' check(payout_last4='' or payout_last4 ~ '^[0-9]{4}$'),
 alerts jsonb not null default '{"assignments":true,"quotes":true,"production":true,"payments":true}',
 payout_verified boolean not null default false
);
create table public.maker_requests (
 id uuid primary key default gen_random_uuid(), maker_id uuid not null references public.profiles,
 kind text not null check(kind in ('category','availability','payout','support')),
 body text not null check(length(body) between 10 and 2000),
 status text not null default 'requested' check(status in ('requested','resolved')),
 response text not null default '', created_at timestamptz not null default clock_timestamp()
);
alter table public.maker_settings enable row level security;
alter table public.maker_requests enable row level security;
create policy maker_settings_read on public.maker_settings for select to authenticated using(user_id=auth.uid() or is_admin());
create policy maker_requests_read on public.maker_requests for select to authenticated using(maker_id=auth.uid() or is_admin());
grant select on public.maker_settings,public.maker_requests to authenticated;
-- Existing approval does not silently approve new categories. Operators record the assessed categories.
insert into public.maker_settings(user_id) select id from profiles where maker_status='approved';

create unique index maker_transfer_reference on public.events ((detail->>'reference')) where kind in ('maker_advance','maker_balance') and detail->>'reference' is not null;

alter function public.command(text,jsonb) rename to command_pilot;
revoke all on function public.command_pilot(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); a boolean:=is_admin(); o orders; q quotes; s maker_settings; r maker_requests; result jsonb; materials bigint; making bigint; target uuid; begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 if action in ('maker_profile','maker_request','maker_notifications') then
  if not exists(select 1 from profiles where id=uid and maker_status='approved') then raise exception 'Approved makers only.';end if;
  insert into maker_settings(user_id) values(uid) on conflict do nothing;
  if action='maker_notifications' then
   if jsonb_typeof(payload->'alerts') is distinct from 'object' or not (payload->'alerts' ?& array['assignments','quotes','production','payments']) or exists(select 1 from jsonb_each(payload->'alerts') where key not in ('assignments','quotes','production','payments') or jsonb_typeof(value)<>'boolean') then raise exception 'Choose a value for each alert preference.';end if;
   update maker_settings set alerts=payload->'alerts' where user_id=uid;return '{}';
  end if;
  if action='maker_profile' then
   if length(trim(coalesce(payload->>'studio_name','')))<2 then raise exception 'Enter your studio name.';end if;
   update maker_settings set studio_name=trim(payload->>'studio_name'),area=trim(coalesce(payload->>'area','')),phone=trim(coalesce(payload->>'phone','')) where user_id=uid;
   return '{}';
  end if;
  insert into maker_requests(maker_id,kind,body) values(uid,payload->>'kind',trim(payload->>'body'));
  insert into notifications(user_id,body) select user_id,'Maker request: '||(payload->>'kind')||'. Review in Makers.' from admins;
  return '{}';
 elsif action='maker_config' and a then
  target:=(payload->>'user_id')::uuid;
  if not exists(select 1 from profiles where id=target and maker_status='approved') then raise exception 'Choose an approved maker.';end if;
  insert into maker_settings(user_id) values(target) on conflict do nothing;
  update maker_settings set categories=array(select jsonb_array_elements_text(payload->'categories')),capacity=(payload->>'capacity')::int,
   paused=coalesce((payload->>'paused')::boolean,false),next_available=nullif(payload->>'next_available','')::date,
   payout_name=trim(coalesce(payload->>'payout_name','')),payout_bank=trim(coalesce(payload->>'payout_bank','')),payout_last4=coalesce(payload->>'payout_last4',''),payout_verified=coalesce((payload->>'payout_verified')::boolean,false)
   where user_id=target;
  if (payload->>'payout_verified')::boolean and (length(trim(coalesce(payload->>'payout_name','')))<2 or length(trim(coalesce(payload->>'payout_bank','')))<2 or length(coalesce(payload->>'payout_last4',''))<>4) then raise exception 'Record verified masked payout details.';end if;
  return '{}';
 elsif action='resolve_maker_request' and a then
  if length(trim(coalesce(payload->>'response','')))<10 then raise exception 'Explain the outcome.';end if;
  update maker_requests set status='resolved',response=trim(payload->>'response') where id=(payload->>'id')::uuid and status='requested' returning * into r;
  if r.id is null then raise exception 'Request unavailable.';end if;
  insert into notifications(user_id,body) values(r.maker_id,'Your '||r.kind||' request was reviewed: '||r.response);
  return '{}';
 end if;
 if action='start' then
  select * into o from orders where id=(payload->>'order_id')::uuid for update;
  if o.id is null or not can_order(o.id) then raise exception 'Order unavailable.';end if;
  select * into s from maker_settings where user_id=o.tailor_id for update;
  if (select count(*) from orders where tailor_id=o.tailor_id and status in ('in_production','quality_check'))>=coalesce(s.capacity,2) then raise exception 'Maker production capacity is full.';end if;
 end if;
 if action in ('accept','decline','quote','assign','ledger') then
  select * into o from orders where id=(payload->>'order_id')::uuid for update;
  if o.id is null or not can_order(o.id) then raise exception 'Order unavailable.';end if;
  if action='accept' then
   if o.tailor_id is distinct from uid or o.status<>'assigned' or not exists(select 1 from profiles where id=uid and maker_status='approved') then raise exception 'Assignment unavailable.';end if;
   if o.accepted_at is null then
    update orders set accepted_at=clock_timestamp() where id=o.id;
    insert into events(order_id,kind,detail,actor_id) values(o.id,'accept','{}',uid);
    perform notify_order(o.id,'Maker accepted the assignment. Quote preparation is next.');
   end if;
   return jsonb_build_object('id',o.id);
  elsif action='decline' then
   if length(trim(coalesce(payload->>'reason','')))<5 then raise exception 'Give a reason for declining.';end if;
  elsif action='quote' and o.tailor_id=uid and not a then
   if o.accepted_at is null then raise exception 'Accept this assignment before preparing a quote.';end if;
  elsif action='assign' and a then
   if not exists(select 1 from profiles where id=(payload->>'tailor_id')::uuid and maker_status='approved') then raise exception 'Choose an approved maker.';end if;
   select * into s from maker_settings where user_id=(payload->>'tailor_id')::uuid for update;
   if s.paused then raise exception 'Maker is paused for new assignments.';end if;
   if s.user_id is null or not(o.garment=any(s.categories)) then raise exception 'Assess and approve this garment category for the maker first.';end if;
  elsif action='ledger' and a and payload->>'kind' in ('maker_advance','maker_balance') then
   materials:=coalesce((payload->>'materials_kobo')::bigint,0);making:=coalesce((payload->>'making_kobo')::bigint,0);
   if materials<0 or making<0 or materials+making is distinct from (payload->>'amount_kobo')::bigint then raise exception 'Allocate the full payment between materials and making.';end if;
   if length(trim(coalesce(payload->>'reference','')))<5 then raise exception 'Record the verified transfer reference.';end if;
   payload:=payload||jsonb_build_object('reference',trim(payload->>'reference'));
   if exists(select 1 from events where kind in ('maker_advance','maker_balance') and detail->>'reference'=payload->>'reference') then raise exception 'Transfer reference already recorded.';end if;
   select * into q from quotes where id=o.quote_id;
   if materials+coalesce((select sum((detail->>'materials_kobo')::bigint) from events where order_id=o.id and kind in ('maker_advance','maker_balance')),0)>q.fabric_kobo or making+coalesce((select sum((detail->>'making_kobo')::bigint) from events where order_id=o.id and kind in ('maker_advance','maker_balance')),0)>q.making_kobo then raise exception 'Payment allocation exceeds agreed costs.';end if;
   payload:=payload||jsonb_build_object('maker_id',o.tailor_id);
  end if;
 end if;
 result:=command_pilot(action,payload);
 if action in ('assign','decline') then update orders set accepted_at=null where id=o.id;end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;

alter function public.workspace() rename to workspace_pilot;
revoke all on function public.workspace_pilot() from public,anon,authenticated;
create function public.workspace() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; uid uuid:=auth.uid(); begin
 result:=workspace_pilot();
 result:=result||jsonb_build_object(
 'maker_inspector',case when result->>'role'='tailor' then (select inspector from pilot_settings where id) else null end,
 'maker_settings',coalesce((select jsonb_agg(to_jsonb(s)) from maker_settings s where s.user_id=uid or is_admin()),'[]'::jsonb),
 'maker_requests',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from maker_requests r where r.maker_id=uid or is_admin()),'[]'::jsonb),
 'maker_payments',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'order_id',e.order_id,'amount_kobo',(e.detail->>'amount_kobo')::bigint,'materials_kobo',(e.detail->>'materials_kobo')::bigint,'making_kobo',(e.detail->>'making_kobo')::bigint,'reference',e.detail->>'reference','created_at',e.created_at) order by e.created_at desc)
  from events e join orders o on o.id=e.order_id where e.kind in ('maker_advance','maker_balance') and (is_admin() or (o.tailor_id=uid and result->>'role'='tailor' and coalesce(e.detail->>'maker_id',uid::text)=uid::text))),'[]'::jsonb));
 if result->>'role'='tailor' then
  result:=result||jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'order_id',e.order_id,'kind',e.kind,'created_at',e.created_at,'detail',case when e.kind='inspect' then jsonb_build_object('passed',e.detail->'passed','notes',e.detail->'notes') else '{}'::jsonb end) order by e.created_at) from events e join orders o on o.id=e.order_id where o.tailor_id=uid and e.kind in ('accept','start','finish','inspect','dispatch','delivered','assign')),'[]'::jsonb));
 end if;
 return result;
end $$;
revoke all on function public.workspace() from public,anon;
grant execute on function public.workspace() to authenticated;

-- Check preferences at send time, including jobs queued before a preference changed.
create function public.maker_alert_allowed(recipient uuid,body_text text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select coalesce((s.alerts->>case
  when body_text ilike '%assign%' then 'assignments'
  when body_text ilike '%quote%' then 'quotes'
  when body_text ilike '%ledger%' or body_text ilike '%payment%' then 'payments'
  else 'production' end)::boolean,true)
 from maker_settings s join profiles p on p.id=s.user_id where s.user_id=recipient and p.maker_status='approved'),true)
$$;
revoke all on function public.maker_alert_allowed(uuid,text) from public,anon,authenticated;
grant execute on function public.maker_alert_allowed(uuid,text) to service_role;
