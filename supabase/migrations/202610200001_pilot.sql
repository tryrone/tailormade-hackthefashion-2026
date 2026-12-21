-- Authoritative state and permissions. Clients can read permitted rows; all writes use commands.
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 name text not null default '', maker_status text not null default 'none' check(maker_status in ('none','pending','approved','rejected')),
 reminders boolean not null default false, created_at timestamptz not null default clock_timestamp()
);
create table public.admins (user_id uuid primary key references auth.users on delete cascade);
create table public.pilot_settings (
 id boolean primary key default true check(id), enabled boolean not null default false,
 makers_assessed boolean not null default false, coverage text not null default '', inspector text not null default '', inspector_available boolean not null default false,
 payments_ready boolean not null default false, policies_reviewed boolean not null default false, devices_verified boolean not null default false,
 reserve_kobo bigint not null default 0 check(reserve_kobo>=0), committed_kobo bigint not null default 0 check(committed_kobo>=0),
 capacity integer not null default 2 check(capacity between 1 and 2), budget_kobo bigint not null default 25000000 check(budget_kobo between 1 and 25000000),
 check(reserve_kobo+committed_kobo<=budget_kobo)
);
insert into public.pilot_settings(id) values(true);
create table public.measurement_versions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles,
 values_cm jsonb not null, source text not null check(source in ('own_tailor','self','helper')),
 body_form text not null check(body_form in ('masculine','feminine')), confirmed_at timestamptz not null default clock_timestamp()
);
create table public.orders (
 id uuid primary key default gen_random_uuid(),customer_id uuid not null references public.profiles,tailor_id uuid references public.profiles,
 garment text not null check(garment in ('shirt','trousers','matching_set')), title text not null check(length(title) between 3 and 120), brief text not null,
 fit text not null check(fit in ('fitted','regular','relaxed','oversized')), preferences text not null default '', budget_kobo bigint not null check(budget_kobo>0), desired_date date not null,address text not null,
 status text not null default 'requested' check(status in ('requested','assigned','quoted','awaiting_payment','paid','in_production','quality_check','ready','dispatched','delivered','cancel_requested','cancelled','refund_pending','refunded')),
 measurement_snapshot jsonb,measurement_version_id uuid references public.measurement_versions,approved_spec jsonb,quote_id uuid,
 created_at timestamptz not null default clock_timestamp(), tracking text, delivered_at timestamptz
);
create table public.quotes (
 id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,version integer not null,
 spec jsonb not null, fabric_kobo bigint not null check(fabric_kobo>=0),making_kobo bigint not null check(making_kobo>0),service_kobo bigint not null check(service_kobo>=0),delivery_kobo bigint not null check(delivery_kobo>=0),
 total_kobo bigint generated always as (fabric_kobo+making_kobo+service_kobo+delivery_kobo) stored,
 published_at timestamptz, status text not null default 'draft' check(status in ('draft','published','approved','superseded')),created_at timestamptz not null default clock_timestamp(),unique(order_id,version)
);
alter table public.orders add constraint order_quote_fk foreign key(quote_id) references public.quotes;
create table public.messages (id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,sender_id uuid not null references public.profiles,body text not null check(length(body) between 1 and 4000),created_at timestamptz not null default clock_timestamp());
create table public.attachments (id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,path text not null unique,kind text not null check(kind in ('reference','progress','issue')),uploader_id uuid not null references public.profiles,created_at timestamptz not null default clock_timestamp());
create table public.order_changes (id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,spec jsonb not null,reason text not null,status text not null default 'pending' check(status in ('pending','accepted','rejected')),created_at timestamptz not null default clock_timestamp());
create table public.issues (id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,body text not null check(length(body) between 5 and 4000),resolution text,created_at timestamptz not null default clock_timestamp());
create table public.events (id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,kind text not null,detail jsonb not null default '{}',actor_id uuid references auth.users,created_at timestamptz not null default clock_timestamp());
create table public.payments (reference text primary key,order_id uuid not null references public.orders,quote_id uuid not null references public.quotes,amount_kobo bigint not null check(amount_kobo>0),status text not null default 'initialized' check(status in ('initialized','paid','failed')),created_at timestamptz not null default clock_timestamp(),paid_at timestamptz);
create index paid_payments on public.payments(order_id) where status='paid';
create table public.notifications (id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles,order_id uuid references public.orders,body text not null,created_at timestamptz not null default clock_timestamp(),read_at timestamptz);
create table public.push_tokens (user_id uuid not null references public.profiles,token text primary key,created_at timestamptz not null default clock_timestamp());
create table public.push_outbox (id uuid primary key default gen_random_uuid(),notification_id uuid not null references public.notifications,token text not null,status text not null default 'pending',attempts integer not null default 0,next_attempt timestamptz not null default clock_timestamp(),claimed_at timestamptz,last_error text);
create table public.reminder_log(user_id uuid not null references public.profiles,measurement_id uuid not null references public.measurement_versions,primary key(user_id,measurement_id));
create table public.deletion_requests(id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles,status text not null default 'requested' check(status in ('requested','reviewing','completed')),created_at timestamptz not null default clock_timestamp());
create unique index one_open_deletion on public.deletion_requests(user_id) where status<>'completed';
create index orders_customer on public.orders(customer_id);
create index orders_tailor on public.orders(tailor_id);
create index measurements_latest on public.measurement_versions(user_id,confirmed_at desc);
create index messages_order on public.messages(order_id,created_at);
create index notification_owner on public.notifications(user_id,created_at desc);

create function public.is_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from admins where user_id=auth.uid()) and coalesce(auth.jwt()->>'aal','')='aal2'
$$;
create function public.is_admin_member() returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from admins where user_id=auth.uid())$$;
create function public.can_order(oid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from orders where id=oid and (customer_id=auth.uid() or (tailor_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and maker_status='approved')) or is_admin()))
$$;
create function public.can_upload(oid uuid,kind text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from orders where id=oid and (is_admin() or (customer_id=auth.uid() and ((kind='reference' and status in ('requested','assigned','quoted')) or kind='issue')) or (tailor_id=auth.uid() and kind='progress' and exists(select 1 from profiles where id=auth.uid() and maker_status='approved'))))
$$;
create function public.required_measurements(g text) returns text[] language sql immutable as $$
 select case g when 'shirt' then array['neck','chest','waist','abdomen','shoulder','back','sleeve','upperArm','wrist'] when 'trousers' then array['waist','abdomen','hip','thigh','knee','calf','ankle','inseam','outseam','crotch'] when 'matching_set' then array['neck','chest','waist','abdomen','hip','shoulder','back','sleeve','upperArm','wrist','thigh','knee','calf','ankle','inseam','outseam','crotch'] else null end
$$;
create function public.valid_spec(s jsonb) returns boolean language plpgsql stable as $$
declare k text; begin
 if s is null then return false; end if;
 foreach k in array array['fabric','colour','cut','fit','details','production_date','delivery_start','delivery_end'] loop
  if length(trim(coalesce(s->>k,'')))=0 then return false; end if;
 end loop;
 return (s->>'production_date')::date >= (now() at time zone 'Africa/Lagos')::date and (s->>'delivery_start')::date >= (s->>'production_date')::date and (s->>'delivery_end')::date >= (s->>'delivery_start')::date;
 exception when others then return false;
end $$;
create table public.maker_assessments(id uuid primary key default gen_random_uuid(),maker_id uuid not null references profiles,reviewer_id uuid not null references profiles,status text not null,evidence text not null,created_at timestamptz not null default clock_timestamp());
alter table public.maker_assessments enable row level security;
create policy assessments_admin on public.maker_assessments for select to authenticated using(is_admin());
create function public.pilot_open() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select enabled and makers_assessed and (select count(*) from profiles p where maker_status='approved' and exists(select 1 from maker_assessments ma where ma.maker_id=p.id and ma.status='approved'))>=2 and length(trim(coverage))>0 and length(trim(inspector))>0 and inspector_available and payments_ready and policies_reviewed and devices_verified and reserve_kobo>0 and committed_kobo+reserve_kobo<=budget_kobo from pilot_settings where id
$$;
create function public.notify_order(oid uuid,body_text text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare recipient uuid; nid uuid; begin
 for recipient in select customer_id from orders where id=oid union select tailor_id from orders where id=oid and tailor_id is not null union select user_id from admins loop
  insert into notifications(user_id,order_id,body) values(recipient,oid,body_text) returning id into nid;
  insert into push_outbox(notification_id,token) select nid,token from push_tokens where user_id=recipient;
 end loop;
end $$;
create function public.bootstrap_profile() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$begin insert into profiles(id,name) values(new.id,coalesce(new.raw_user_meta_data->>'name',''));return new;end$$;
create trigger bootstrap_profile after insert on auth.users for each row execute function public.bootstrap_profile();

-- Customers can read their order rows; makers receive a redacted projection through workspace().
alter table public.profiles enable row level security;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or is_admin());
alter table public.admins enable row level security;
create policy admin_self on public.admins for select to authenticated using(user_id=auth.uid());
alter table public.pilot_settings enable row level security;
create policy pilot_admin on public.pilot_settings for select to authenticated using(is_admin());
alter table public.measurement_versions enable row level security;
create policy measurement_read on public.measurement_versions for select to authenticated using(user_id=auth.uid() or is_admin());
alter table public.orders enable row level security;
create policy order_read on public.orders for select to authenticated using(customer_id=auth.uid() or is_admin());
alter table public.quotes enable row level security;
create policy quote_read on public.quotes for select to authenticated using(can_order(order_id) and (published_at is not null or is_admin() or exists(select 1 from orders where id=order_id and tailor_id=auth.uid())));
alter table public.messages enable row level security;
create policy message_read on public.messages for select to authenticated using(can_order(order_id));
alter table public.attachments enable row level security;
create policy attachment_read on public.attachments for select to authenticated using(can_order(order_id));
alter table public.order_changes enable row level security;
create policy change_read on public.order_changes for select to authenticated using(can_order(order_id));
alter table public.issues enable row level security;
create policy issue_read on public.issues for select to authenticated using(can_order(order_id));
alter table public.events enable row level security;
create policy event_read on public.events for select to authenticated using(is_admin());
alter table public.payments enable row level security;
create policy payment_read on public.payments for select to authenticated using(is_admin() or exists(select 1 from orders where id=order_id and customer_id=auth.uid()));
alter table public.notifications enable row level security;
create policy notification_read on public.notifications for select to authenticated using(user_id=auth.uid());
alter table public.push_tokens enable row level security;
alter table public.push_outbox enable row level security;
alter table public.reminder_log enable row level security;
alter table public.deletion_requests enable row level security;
create policy deletion_read on public.deletion_requests for select to authenticated using(user_id=auth.uid() or is_admin());

create function public.workspace() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; uid uuid:=auth.uid(); a boolean:=is_admin(); maker boolean; begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 select maker_status='approved' into maker from profiles where id=uid;
 select jsonb_build_object(
 'profile',(select to_jsonb(p) from profiles p where id=uid),'role',case when a then 'admin' when maker then 'tailor' else 'customer' end,
 'measurement',(select to_jsonb(m) from measurement_versions m where user_id=uid order by confirmed_at desc,id desc limit 1),
 'orders',coalesce((select jsonb_agg(case when a or o.customer_id=uid then to_jsonb(o) else to_jsonb(o)-'address'-'measurement_version_id' end order by o.created_at desc) from orders o where can_order(o.id)),'[]'),
 'quotes',coalesce((select jsonb_agg(to_jsonb(q) order by version desc) from quotes q join orders o on o.id=q.order_id where can_order(o.id) and (q.published_at is not null or a or o.tailor_id=uid)),'[]'),
 'messages',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from messages m where can_order(m.order_id)),'[]'),
 'attachments',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from attachments m where can_order(m.order_id)),'[]'),
 'changes',coalesce((select jsonb_agg(to_jsonb(m)) from order_changes m where can_order(m.order_id)),'[]'),
 'issues',coalesce((select jsonb_agg(to_jsonb(m)) from issues m where can_order(m.order_id)),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from events m where a),'[]'),
 'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by created_at desc) from (select * from notifications where user_id=uid order by created_at desc limit 100)n),'[]'),
 'pilot',case when a then (select to_jsonb(s) from pilot_settings s where id) else null end,
 'makers',case when a then coalesce((select jsonb_agg(to_jsonb(p)) from profiles p where maker_status<>'none'),'[]') else '[]' end,
 'deletions',coalesce((select jsonb_agg(to_jsonb(d)) from deletion_requests d where a or user_id=uid),'[]'),
 'metrics',case when a then jsonb_build_object(
  'requests',(select count(*) from orders),'quoted',(select count(distinct order_id) from quotes where published_at is not null),
  'paid',(select count(*) from payments where status='paid'),'delivered',(select count(*) from orders where delivered_at is not null),
  'issues',(select count(*) from issues),'service_kobo',(select coalesce(sum(q.service_kobo),0) from quotes q join orders o on o.quote_id=q.id where exists(select 1 from payments p where p.order_id=o.id and p.status='paid')),
  'on_time',(select count(*) from orders where delivered_at::date <= (approved_spec->>'delivery_end')::date),
  'operator_minutes',(select coalesce(sum((detail->>'minutes')::numeric),0) from events where kind='operator_time'),
  'satisfaction_total',(select coalesce(sum((detail->>'rating')::numeric),0) from events where kind='feedback'),
  'feedback_count',(select count(*) from events where kind='feedback'),
  'repeat_intent',(select count(*) from events where kind='feedback' and detail->>'repeat'='true'),
  'alterations',(select count(*) from events where kind='resolution' and detail->>'outcome'='alteration'),
  'remakes',(select count(*) from events where kind='resolution' and detail->>'outcome'='remake'),
  'support_cost_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='support_cost'),
  'payment_fees_kobo',(select coalesce(sum((detail->>'fees_kobo')::bigint),0) from events where kind='payment'),
  'refunds_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='refund'),
  'collected_kobo',(select coalesce(sum(amount_kobo),0) from payments where status='paid'),
  'maker_payouts_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind in ('maker_advance','maker_balance')),
  'actual_delivery_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='delivery_cost')
 ) else '{}' end) into result;
 return result;
end $$;

create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); a boolean:=is_admin(); o orders; q quotes; m measurement_versions; cfg pilot_settings; oid uuid; newid uuid; k text; vals jsonb; limits jsonb:='{"neck":80,"chest":200,"waist":200,"abdomen":220,"hip":220,"shoulder":90,"back":100,"sleeve":110,"upperArm":90,"wrist":50,"thigh":120,"knee":90,"calf":90,"ankle":60,"inseam":140,"outseam":170,"crotch":70,"foot":50}'; amount bigint; incurred bigint; change order_changes; begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 if action='profile' then
  update profiles set name=left(trim(payload->>'name'),120),reminders=coalesce((payload->>'reminders')::boolean,false) where id=uid;
  return '{}'::jsonb;
 elsif action='apply_maker' then
  update profiles set maker_status='pending' where id=uid and maker_status in ('none','rejected');return '{}';
 elsif action='maker_review' and a then
  if payload->>'status' not in ('approved','rejected') then raise exception 'Invalid maker decision.';end if;
  if payload->>'status'='approved' and length(trim(coalesce(payload->>'sample_evidence','')))<10 then raise exception 'Record sample assessment evidence.';end if;
  update profiles set maker_status=payload->>'status' where id=(payload->>'user_id')::uuid and maker_status<>'none';
  -- Assessment is retained separately from customer orders.
  insert into maker_assessments(maker_id,reviewer_id,status,evidence) values((payload->>'user_id')::uuid,uid,payload->>'status',coalesce(payload->>'sample_evidence','Rejected by operator'));
  return '{}';
 elsif action='measurements' then
  vals:=payload->'values_cm';
  if jsonb_typeof(vals)<>'object' or vals='{}' then raise exception 'Enter measurements first.';end if;
  for k in select jsonb_object_keys(vals) loop
   if not (limits ? k) or jsonb_typeof(vals->k)<>'number' or (vals->>k)::numeric<=0 or (vals->>k)::numeric>(limits->>k)::numeric then raise exception 'Invalid measurement: %',k;end if;
  end loop;
  insert into measurement_versions(user_id,values_cm,source,body_form) values(uid,vals,payload->>'source',payload->>'body_form') returning id into newid;return jsonb_build_object('id',newid);
 elsif action='request' then
  if (payload->>'confirmed')::boolean is distinct from true then raise exception 'Confirm your current measurements.';end if;
  select * into m from measurement_versions where user_id=uid order by confirmed_at desc,id desc limit 1;
  if m.id is null or required_measurements(payload->>'garment') is null then raise exception 'Save the required measurements.';end if;
  foreach k in array required_measurements(payload->>'garment') loop if not(m.values_cm ? k) then raise exception 'Missing measurement: %',k;end if;end loop;
  if (payload->>'desired_date')::date<(now() at time zone 'Africa/Lagos')::date or length(trim(coalesce(payload->>'address','')))<10 then raise exception 'Enter a future date and full delivery address.';end if;
  insert into orders(customer_id,garment,title,brief,fit,preferences,budget_kobo,desired_date,address) values(uid,payload->>'garment',payload->>'title',coalesce(payload->>'brief',''),payload->>'fit',coalesce(payload->>'preferences',''),(payload->>'budget_kobo')::bigint,(payload->>'desired_date')::date,payload->>'address') returning id into oid;
  -- Confirmation creates a fresh immutable measurement version for this order.
  insert into measurement_versions(user_id,values_cm,source,body_form) values(uid,m.values_cm,m.source,m.body_form) returning id into newid;
  update orders set measurement_version_id=newid,measurement_snapshot=(select jsonb_object_agg(key,value) from jsonb_each(m.values_cm) where key=any(required_measurements(payload->>'garment'))) where id=oid;
  insert into events(order_id,kind,actor_id)values(oid,'requested',uid);perform notify_order(oid,'New outfit request received.');return jsonb_build_object('id',oid);
 elsif action='pilot' and a then
  update pilot_settings set enabled=(payload->>'enabled')::boolean,makers_assessed=(payload->>'makers_assessed')::boolean,coverage=payload->>'coverage',inspector=payload->>'inspector',inspector_available=(payload->>'inspector_available')::boolean,payments_ready=(payload->>'payments_ready')::boolean,policies_reviewed=(payload->>'policies_reviewed')::boolean,devices_verified=(payload->>'devices_verified')::boolean,reserve_kobo=(payload->>'reserve_kobo')::bigint,committed_kobo=(payload->>'committed_kobo')::bigint where id;
  return '{}';
 elsif action='push_token' then
  if (payload->>'token') !~ '^ExponentPushToken\[.+\]$|^ExpoPushToken\[.+\]$' then raise exception 'Invalid push token.';end if;
  insert into push_tokens(user_id,token) values(uid,payload->>'token') on conflict(token) do update set user_id=uid;return '{}';
 elsif action='remove_push' then delete from push_tokens where user_id=uid and token=payload->>'token';return '{}';
 elsif action='read_notification' then update notifications set read_at=now() where user_id=uid and id=(payload->>'id')::uuid;return '{}';
 elsif action='delete_account' then
  update profiles set reminders=false where id=uid;delete from push_tokens where user_id=uid;
  insert into deletion_requests(user_id) values(uid) on conflict(user_id) where status<>'completed' do nothing;return '{}';
 elsif action='deletion_review' and a then
  if payload->>'status' not in ('requested','reviewing') then raise exception 'Completion requires verified data removal through the deletion runbook.';end if;
  update deletion_requests set status=payload->>'status' where id=(payload->>'id')::uuid;return '{}';
 end if;
 oid:=(payload->>'order_id')::uuid;
 select * into o from orders where id=oid for update;
 if o.id is null or not can_order(oid) then raise exception 'Order unavailable.';end if;
 if action='assign' and a then
  if o.status not in ('requested','assigned','quoted') then raise exception 'Cannot reassign after approval.';end if;
  if not exists(select 1 from profiles where id=(payload->>'tailor_id')::uuid and maker_status='approved') then raise exception 'Choose an approved maker.';end if;
  update orders set tailor_id=(payload->>'tailor_id')::uuid,status='assigned',quote_id=null where id=oid;
  update quotes set status='superseded' where order_id=oid;
 elsif action='decline' and o.tailor_id=uid and o.status='assigned' then
  update orders set tailor_id=null,status='requested' where id=oid;
 elsif action='quote' and (a or o.tailor_id=uid) then
  if o.status not in ('assigned','quoted') or not valid_spec(payload->'spec') then raise exception 'Quote needs complete future specification and an assigned order.';end if;
  update quotes set status='superseded' where order_id=oid;
  insert into quotes(order_id,version,spec,fabric_kobo,making_kobo,service_kobo,delivery_kobo) values(oid,(select coalesce(max(version),0)+1 from quotes where order_id=oid),payload->'spec',(payload->>'fabric_kobo')::bigint,(payload->>'making_kobo')::bigint,round(((payload->>'fabric_kobo')::numeric+(payload->>'making_kobo')::numeric)*0.15),(payload->>'delivery_kobo')::bigint) returning id into newid;
  update orders set status='quoted',quote_id=newid where id=oid;
 elsif action='publish_quote' and a then
  select * into cfg from pilot_settings where id for update;
  if not pilot_open() then raise exception 'Complete all pilot launch gates before publishing payable quotes.';end if;
  if o.status<>'quoted' then raise exception 'Order is not awaiting quote review.';end if;
  if (select count(*) from orders where status in ('awaiting_payment','paid','in_production','quality_check','ready','dispatched','cancel_requested','refund_pending'))>=cfg.capacity then raise exception 'Pilot capacity reached. Queue this request.';end if;
  if not exists(select 1 from attachments where order_id=oid and kind='reference') then raise exception 'Upload a reference image first.';end if;
  select * into q from quotes where id=o.quote_id;
  if q.status<>'draft' or not valid_spec(q.spec) then raise exception 'Review a current draft quote.';end if;
  if length(trim(coalesce(payload->>'margin_note','')))<10 then raise exception 'Record margin review including payment fees and support.';end if;
  update quotes set service_kobo=(payload->>'service_kobo')::bigint,status='published',published_at=clock_timestamp() where id=q.id;
  update orders set status='awaiting_payment' where id=oid;
 elsif action='withdraw_quote' and a and o.status='awaiting_payment' then
  if length(trim(coalesce(payload->>'reason','')))<10 then raise exception 'Record why the quote is withdrawn.';end if;
  update quotes set status='superseded' where id=o.quote_id;
  update orders set status='assigned',quote_id=null,approved_spec=null where id=oid;
 elsif action='approve_quote' and o.customer_id=uid then
  if o.status<>'awaiting_payment' or (payload->>'quote_id')::uuid is distinct from o.quote_id or (payload->>'policy_accepted')::boolean is distinct from true or (payload->>'measurements_confirmed')::boolean is distinct from true then raise exception 'Approve the current quote, policies, and measurements.';end if;
  select * into q from quotes where id=o.quote_id;
  if q.status<>'published' or not valid_spec(q.spec) then raise exception 'Quote expired or unavailable; request a revision.';end if;
  update quotes set status='approved' where id=q.id;
  update orders set approved_spec=q.spec where id=oid;
 elsif action='message' then
  insert into messages(order_id,sender_id,body) values(oid,uid,trim(payload->>'body'));
 elsif action='attach' then
  if not can_upload(oid,payload->>'kind') or split_part(payload->>'path','/',1)<>oid::text or not exists(select 1 from storage.objects where bucket_id='order-images' and name=payload->>'path' and owner_id=uid::text) then raise exception 'Upload unavailable.';end if;
  insert into attachments(order_id,path,kind,uploader_id) values(oid,payload->>'path',payload->>'kind',uid);
 elsif action='start' and (a or o.tailor_id=uid) and o.status='paid' then
  if exists(select 1 from order_changes where order_id=oid and status='pending') then raise exception 'Resolve the pending customer change first.';end if;
  update orders set status='in_production' where id=oid;
 elsif action='finish' and (a or o.tailor_id=uid) and o.status='in_production' then
  if exists(select 1 from order_changes where order_id=oid and status='pending') then raise exception 'Resolve the pending customer change first.';end if;
  update orders set status='quality_check' where id=oid;
 elsif action='inspect' and a and o.status='quality_check' then
  if exists(select 1 from order_changes where order_id=oid and status='pending') then raise exception 'Resolve the pending customer change first.';end if;
  if length(trim(coalesce(payload->>'notes','')))<10 or (payload->>'measurements_checked')::boolean is distinct from true or (payload->>'finishing_checked')::boolean is distinct from true or (payload->>'design_checked')::boolean is distinct from true then raise exception 'Record measurements, finishing, design checks and inspection notes.';end if;
  select * into cfg from pilot_settings where id;
  if not cfg.inspector_available or length(trim(cfg.inspector))=0 then raise exception 'A named available inspector is required.';end if;
  update orders set status=case when (payload->>'passed')::boolean then 'ready' else 'in_production' end where id=oid;
  payload:=payload||jsonb_build_object('inspector',cfg.inspector);
 elsif action='dispatch' and a and o.status='ready' then
  if exists(select 1 from order_changes where order_id=oid and status='pending') then raise exception 'Resolve the pending customer change first.';end if;
  if length(trim(coalesce(payload->>'tracking','')))<5 then raise exception 'Enter courier and tracking details.';end if;
  update orders set status='dispatched',tracking=payload->>'tracking' where id=oid;
 elsif action='delivered' and (a or o.customer_id=uid) and o.status='dispatched' then update orders set status='delivered',delivered_at=now() where id=oid;
 elsif action='change' and (a or o.tailor_id=uid) and o.status in ('paid','in_production','quality_check','ready') then
  if not valid_spec(payload->'spec') or length(trim(coalesce(payload->>'reason','')))<5 then raise exception 'Provide a full specification and reason.';end if;
  if exists(select 1 from order_changes where order_id=oid and status='pending') then raise exception 'A change is already pending.';end if;
  insert into order_changes(order_id,spec,reason) values(oid,payload->'spec',payload->>'reason');
 elsif action='respond_change' and o.customer_id=uid and o.status in ('paid','in_production','quality_check','ready') then
  select * into change from order_changes where id=(payload->>'change_id')::uuid and order_id=oid for update;
  if change.status is distinct from 'pending' then raise exception 'Change unavailable.';end if;
  if (payload->>'accept')::boolean then
   update orders set approved_spec=change.spec,status=case when status='ready' then 'quality_check' else status end where id=oid;
  end if;
  update order_changes set status=case when (payload->>'accept')::boolean then 'accepted' else 'rejected' end where id=change.id;
 elsif action='issue' and o.customer_id=uid then
  insert into issues(order_id,body) values(oid,payload->>'body');
 elsif action='resolve_issue' and a then
  if length(trim(coalesce(payload->>'resolution','')))<10 or payload->>'outcome' not in ('alteration','remake','refund','customer_correction','other') then raise exception 'Record an outcome and resolution.';end if;
  update issues set resolution=payload->>'resolution' where id=(payload->>'issue_id')::uuid and order_id=oid;
  insert into events(order_id,kind,detail,actor_id) values(oid,'resolution',payload,uid);
 elsif action='cancel' and o.customer_id=uid and o.status not in ('dispatched','delivered','cancelled','refunded','refund_pending','cancel_requested') then
  if exists(select 1 from payments where order_id=oid and status='paid') then update orders set status='cancel_requested' where id=oid;
  else update orders set status='cancelled' where id=oid;end if;
 elsif action='refund_review' and a and o.status in ('cancel_requested','delivered','quality_check','in_production','paid','ready','dispatched') then
  select sum(amount_kobo)-coalesce((select sum((detail->>'amount_kobo')::bigint) from events where order_id=oid and kind='refund'),0) into amount from payments where order_id=oid and status='paid';
  if amount is null then raise exception 'No confirmed payment to refund.';end if;
  -- Refunds use evidenced nonrecoverable costs, never arbitrary deductions.
  select coalesce(sum((detail->>'amount_kobo')::bigint),0) into incurred from events where order_id=oid and kind='nonrecoverable_cost';
  if (payload->>'maker_error')::boolean then incurred:=0;end if;
  if incurred>amount then incurred:=amount;end if;
  payload:=payload||jsonb_build_object('amount_kobo',amount-incurred,'deduction_kobo',incurred);
  if length(trim(coalesce(payload->>'reason','')))<10 then raise exception 'Record refund reasoning.';end if;
  update orders set status='refund_pending' where id=oid;
 elsif action='refund' and a and o.status='refund_pending' then
  select (detail->>'amount_kobo')::bigint into amount from events where order_id=oid and kind='refund_review' order by created_at desc limit 1;
  if length(trim(coalesce(payload->>'reference','')))<5 or amount is null then raise exception 'Record verified refund provider reference.';end if;
  payload:=payload||jsonb_build_object('amount_kobo',amount);update orders set status='refunded' where id=oid;
 elsif action='ledger' and a then
  if payload->>'kind' not in ('materials_purchase','nonrecoverable_cost','maker_advance','maker_balance','support_cost','operator_time','delivery_cost') or length(trim(coalesce(payload->>'note','')))<10 then raise exception 'Record an allowed entry and evidence.';end if;
  if payload->>'kind'='operator_time' then
   if (payload->>'minutes')::numeric is null or (payload->>'minutes')::numeric<=0 then raise exception 'Enter time spent.';end if;
  else
   amount:=(payload->>'amount_kobo')::bigint;if amount is null or amount<=0 then raise exception 'Enter positive cost.';end if;
   if payload->>'kind' in ('maker_advance','maker_balance','materials_purchase') and not exists(select 1 from payments where order_id=oid and status='paid') then raise exception 'Wait for verified customer payment.';end if;
   if payload->>'kind' in ('maker_advance','maker_balance') then
    select * into q from quotes where id=o.quote_id;
    if amount+coalesce((select sum((detail->>'amount_kobo')::bigint) from events where order_id=oid and kind in ('maker_advance','maker_balance')),0)>q.fabric_kobo+q.making_kobo then raise exception 'Maker payouts exceed agreed fabric and making costs.';end if;
   end if;
   if payload->>'kind'='maker_balance' and (o.status not in ('ready','dispatched','delivered') or exists(select 1 from order_changes where order_id=oid and status='pending') or not coalesce((select (detail->>'passed')::boolean from events where order_id=oid and kind='inspect' order by created_at desc limit 1),false)) then raise exception 'Inspection must pass before final maker payment.';end if;
  end if;
  insert into events(order_id,kind,detail,actor_id)values(oid,payload->>'kind',payload,uid);
 elsif action='feedback' and o.customer_id=uid and o.delivered_at is not null then
  if (payload->>'rating')::int not between 1 and 5 or (payload->>'rating') is null then raise exception 'Choose rating 1–5.';end if;
  if exists(select 1 from events where order_id=oid and kind='feedback') then raise exception 'Feedback already recorded.';end if;
  insert into events(order_id,kind,detail,actor_id)values(oid,'feedback',payload,uid);
 else raise exception 'Action not permitted in the current order state.';
 end if;
 insert into events(order_id,kind,detail,actor_id) values(oid,action,payload,uid);
 perform notify_order(oid,case action when 'message' then 'New message on your outfit order.' when 'attach' then 'New photo on your outfit order.' else 'Order update: '||replace(action,'_',' ')||'.' end);
 return jsonb_build_object('id',coalesce(newid,oid));
end $$;


-- Service-only settlement. Paystack payloads must be authenticated and independently verified at the edge.
create function public.settle_payment(ref text,verified_amount bigint,verified_currency text,verified_fees bigint default 0) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare p payments; o orders; begin
 select * into p from payments where reference=ref;
 if p.reference is null then raise exception 'Unknown payment reference.';end if;
 select * into o from orders where id=p.order_id for update;
 select * into p from payments where reference=ref for update;
 if p.status='paid' then return;end if;
 if verified_currency<>'NGN' or verified_amount<>p.amount_kobo then raise exception 'Payment amount or currency mismatch.';end if;
 update payments set status='paid',paid_at=now() where reference=ref;
 if o.status='awaiting_payment' and o.quote_id=p.quote_id and not exists(select 1 from payments where order_id=o.id and status='paid' and reference<>ref) then update orders set status='paid' where id=o.id;
 else update orders set status='refund_pending' where id=o.id;
  insert into events(order_id,kind,detail)values(o.id,'refund_review',jsonb_build_object('amount_kobo',(select sum(amount_kobo) from payments where order_id=o.id and status='paid')-coalesce((select sum((detail->>'amount_kobo')::bigint) from events where order_id=o.id and kind='refund'),0),'reason','Late or additional payment requires reconciliation and full outstanding refund.','reference',ref));
 end if;
 insert into events(order_id,kind,detail) values(o.id,'payment',jsonb_build_object('reference',ref,'amount_kobo',verified_amount,'fees_kobo',greatest(verified_fees,0)));
 perform notify_order(o.id,'Payment verified. Your order has been updated.');
end $$;
create function public.queue_reminders() returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare m measurement_versions; nid uuid; n integer:=0; begin
 for m in select distinct on(v.user_id) v.* from measurement_versions v join profiles p on p.id=v.user_id where p.reminders order by v.user_id,v.confirmed_at desc,v.id desc loop
  if m.confirmed_at+interval '3 months'<=now() then
   insert into reminder_log(user_id,measurement_id)values(m.user_id,m.id) on conflict do nothing;
   if found then
    insert into notifications(user_id,body)values(m.user_id,'Time to check your measurements. Update them if your size has changed.') returning id into nid;
    insert into push_outbox(notification_id,token)select nid,token from push_tokens where user_id=m.user_id;n:=n+1;
   end if;
  end if;
 end loop;return n;
end $$;
-- No client writes to tables, and no access to service helpers through PostgREST.
revoke all on all tables in schema public from anon,authenticated;
grant select on profiles,admins,pilot_settings,measurement_versions,orders,quotes,messages,attachments,order_changes,issues,events,payments,notifications,deletion_requests,maker_assessments to authenticated;
revoke execute on all functions in schema public from public,anon,authenticated;
grant execute on function public.is_admin(),public.is_admin_member(),public.can_order(uuid),public.can_upload(uuid,text),public.workspace(),public.command(text,jsonb) to authenticated;
grant execute on function public.settle_payment(text,bigint,text,bigint),public.queue_reminders() to service_role;
grant all on all tables in schema public to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('order-images','order-images',false,8388608,array['image/jpeg','image/png','image/webp']);
create policy order_image_read on storage.objects for select to authenticated using(bucket_id='order-images' and public.can_order((storage.foldername(name))[1]::uuid));
create policy order_image_upload on storage.objects for insert to authenticated with check(bucket_id='order-images' and owner_id=auth.uid()::text and (public.can_upload((storage.foldername(name))[1]::uuid,'reference') or public.can_upload((storage.foldername(name))[1]::uuid,'progress') or public.can_upload((storage.foldername(name))[1]::uuid,'issue')));
create policy orphan_image_delete on storage.objects for delete to authenticated using(bucket_id='order-images' and owner_id=auth.uid()::text and not exists(select 1 from public.attachments where path=name));
