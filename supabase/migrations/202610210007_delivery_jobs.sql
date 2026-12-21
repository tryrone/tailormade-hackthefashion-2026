-- Generic milestone email contains no measurements, address, message or payment details.
create table public.email_outbox (
 id uuid primary key default gen_random_uuid(), notification_id uuid not null unique references public.notifications,
 user_id uuid not null references public.profiles, status text not null default 'pending' check(status in ('pending','sending','sent','failed','cancelled')),
 attempts integer not null default 0, next_attempt timestamptz not null default now(), claimed_at timestamptz,last_error text
);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from public,anon,authenticated;
grant all on public.email_outbox to service_role;
create function public.queue_milestone_email() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.order_id is not null and new.body not ilike 'New message%' and new.body not ilike 'New photo%' then
  insert into email_outbox(notification_id,user_id) values(new.id,new.user_id) on conflict do nothing;
 end if; return new;
end$$;
revoke all on function public.queue_milestone_email() from public,anon,authenticated;
create trigger milestone_email after insert on public.notifications for each row execute function public.queue_milestone_email();
create function public.claim_email_jobs() returns table(id uuid,email text,attempts integer) language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update email_outbox set status='pending' where status='sending' and claimed_at<now()-interval '10 minutes';
 update email_outbox e set status='cancelled' where status='pending' and not exists(select 1 from auth.users u where u.id=e.user_id and u.email_confirmed_at is not null);
 update email_outbox e set status='cancelled' where status='pending' and exists(select 1 from deletion_requests d where d.user_id=e.user_id and d.status<>'completed');
 return query with due as (select e.id from email_outbox e where e.status='pending' and e.next_attempt<=now() order by e.next_attempt limit 20 for update skip locked), claimed as (
  update email_outbox e set status='sending',claimed_at=now(),attempts=e.attempts+1 from due where e.id=due.id returning e.*
 ) select c.id,u.email,c.attempts from claimed c join auth.users u on u.id=c.user_id where u.email_confirmed_at is not null;
end$$;
revoke all on function public.claim_email_jobs() from public,anon,authenticated;
grant execute on function public.claim_email_jobs() to service_role;
-- Notifications are recipient-filtered by existing RLS; no private event payload is published.
do $$begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
  alter publication supabase_realtime add table public.notifications;
 end if;
end$$;
