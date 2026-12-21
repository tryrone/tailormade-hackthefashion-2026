-- Only explicitly scheduled workers are expected. No scheduler or provider is activated here.
create table public.worker_health (
 name text primary key check(name in ('notification-worker','email-worker','deletion-worker','reference-preview-worker','automatic-image-worker')),
 expected boolean not null default false,last_started timestamptz,last_succeeded timestamptz,last_status integer,
 last_attempt uuid
);
alter table public.worker_health enable row level security;
revoke all on public.worker_health from public,anon,authenticated;
grant select,insert,update on public.worker_health to service_role;
create function public.worker_heartbeat(worker text, attempt uuid, status_code integer default null) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if status_code is null then
  insert into worker_health(name,last_started,last_attempt) values(worker,clock_timestamp(),attempt)
  on conflict(name) do update set last_started=excluded.last_started,last_attempt=excluded.last_attempt;
 else
  update worker_health set last_status=status_code,last_succeeded=case when status_code between 200 and 299 then clock_timestamp() else last_succeeded end where name=worker and last_attempt=attempt;
 end if;
end $$;
revoke all on function public.worker_heartbeat(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.worker_heartbeat(text,uuid,integer) to service_role;
alter function public.operations_health() rename to operations_health_before_previews;
revoke all on function public.operations_health_before_previews() from public,anon,authenticated;
create function public.operations_health() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select operations_health_before_previews()||jsonb_build_object(
 'automatic_image_stalled',(select count(*) from automatic_image_jobs where status in ('uploading','queued','submitting','waiting','polling','uncertain') and created_at<now()-interval '20 minutes'),
 'automatic_image_retention_overdue',(select count(*) from automatic_image_jobs where expires_at<now()-interval '15 minutes'),
 'reference_preview_stalled',(select count(*) from reference_preview_jobs where (status='processing' and claimed_at<now()-interval '10 minutes') or (status='queued' and created_at<now()-interval '20 minutes')),
 'media_uploads_unreconciled',(select count(*) from media_upload_intents where created_at<now()-interval '15 minutes'),
 'worker_failures',(select count(*) from worker_health where expected and (last_succeeded is null or last_succeeded<now()-interval '15 minutes' or last_status>=400)),
 'worker_scheduler_silence',(select count(*) from worker_health where expected and (last_started is null or last_started<now()-interval '15 minutes')))
$$;
revoke all on function public.operations_health() from public,anon,authenticated;
grant execute on function public.operations_health() to service_role;
