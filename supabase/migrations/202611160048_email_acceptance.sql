-- Select exactly one designated inbox/job for acceptance without releasing historical backlog.
create function public.claim_email_acceptance_job(job_id uuid, recipient text)
returns table(id uuid,email text,attempts integer)
language sql security definer set search_path=public,pg_temp as $$
 with due as (
  select e.id from email_outbox e join auth.users u on u.id=e.user_id join profiles p on p.id=e.user_id
  where e.id=job_id and e.status='pending' and e.next_attempt<=now()
   and u.email=recipient and u.email_confirmed_at is not null and p.disabled_at is null
   and not exists(select 1 from deletion_requests d where d.user_id=e.user_id and d.status<>'completed')
  for update of e skip locked
 ), claimed as (
  update email_outbox e set status='sending',claimed_at=now(),attempts=e.attempts+1
  from due where e.id=due.id returning e.*
 ) select c.id,u.email,c.attempts from claimed c join auth.users u on u.id=c.user_id;
$$;
revoke all on function public.claim_email_acceptance_job(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_email_acceptance_job(uuid,text) to service_role;
