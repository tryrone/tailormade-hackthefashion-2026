create table public.support_tickets(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles,subject text not null check(length(subject) between 3 and 120),status text not null default 'open' check(status in ('open','resolved')),created_at timestamptz not null default clock_timestamp());
create table public.support_messages(id uuid primary key default gen_random_uuid(),ticket_id uuid not null references support_tickets,sender_id uuid not null references profiles,body text not null check(length(body) between 1 and 4000),created_at timestamptz not null default clock_timestamp());
create index support_ticket_page on support_tickets(created_at desc,id desc);
create index support_message_page on support_messages(ticket_id,created_at desc,id desc);
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_tickets,public.support_messages from public,anon,authenticated;
grant all on public.support_tickets,public.support_messages to service_role;
alter table public.notifications add column ticket_id uuid references support_tickets;
create function public.support_page(ticket uuid default null,before_time timestamptz default null,before_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) or (is_admin_member() and not is_admin()) then raise exception 'Verified account and administrator MFA required.';end if;
 if ticket is null then
  return jsonb_build_object('tickets',coalesce((select jsonb_agg(to_jsonb(t) order by created_at desc,id desc) from (select * from support_tickets where (user_id=auth.uid() or is_admin()) and (before_time is null or (created_at,id)<(before_time,before_id)) order by created_at desc,id desc limit 25)t),'[]'),'messages','[]'::jsonb);
 end if;
 if not exists(select 1 from support_tickets where id=ticket and (user_id=auth.uid() or is_admin())) then raise exception 'Ticket unavailable.';end if;
 return jsonb_build_object('tickets',(select jsonb_build_array(to_jsonb(t)) from support_tickets t where id=ticket),'messages',coalesce((select jsonb_agg(to_jsonb(m) order by created_at desc,id desc) from (select * from support_messages where ticket_id=ticket and (before_time is null or (created_at,id)<(before_time,before_id)) order by created_at desc,id desc limit 50)m),'[]'));
end$$;
revoke all on function public.support_page(uuid,timestamptz,uuid) from public,anon;
grant execute on function public.support_page(uuid,timestamptz,uuid) to authenticated;
alter function public.command(text,jsonb) rename to command_service_pilot;
revoke all on function public.command_service_pilot(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid();rid uuid; r command_receipts;t support_tickets;result jsonb;nid uuid;recipient uuid;clean jsonb:=payload-'request_id';begin
 if action not in ('support_create','support_reply','support_status') then return command_service_pilot(action,payload);end if;
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) or (is_admin_member() and not is_admin()) then raise exception 'Verified account and administrator MFA required.';end if;
 rid:=(payload->>'request_id')::uuid;
 if rid is null then raise exception 'A request ID is required.';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
 select * into r from command_receipts where user_id=uid and request_id=rid;
 if found then
  if r.action<>action or r.payload<>clean then raise exception 'Request ID was already used for different input.';end if;
  return r.result;
 end if;
 if action='support_create' then
  insert into support_tickets(user_id,subject) values(uid,trim(clean->>'subject')) returning * into t;
 else
  select * into t from support_tickets where id=(clean->>'ticket_id')::uuid for update;
  if t.id is null or (t.user_id<>uid and not is_admin()) then raise exception 'Ticket unavailable.';end if;
 end if;
 if action in ('support_create','support_reply') then
  insert into support_messages(ticket_id,sender_id,body) values(t.id,uid,trim(clean->>'body'));
  update support_tickets set status='open' where id=t.id;
 else
  if clean->>'status' not in ('open','resolved') then raise exception 'Invalid ticket status.';end if;
  update support_tickets set status=clean->>'status' where id=t.id;
 end if;
 for recipient in select t.user_id where t.user_id<>uid union select user_id from admins where user_id<>uid loop
  insert into notifications(user_id,ticket_id,body) values(recipient,t.id,'Support request updated. Open TailorMade to read the reply.') returning id into nid;
  insert into push_outbox(notification_id,token) select nid,token from push_tokens where user_id=recipient;
 end loop;
 result:=jsonb_build_object('id',t.id);
 insert into command_receipts(user_id,request_id,action,payload,result) values(uid,rid,action,clean,result);
 return result;
end$$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
