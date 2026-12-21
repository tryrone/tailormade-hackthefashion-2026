-- Controlled evaluation policy; never accepts a client-supplied model or price.
-- Existing jobs remain baseline/one-credit. New reservations start closed.
alter table public.automatic_image_settings
 add column provider_profile text not null default 'baseline',
 add column credit_cap integer not null default 1,
 add column evaluation_starts_at timestamptz not null default now(),
 add column evaluation_expires_at timestamptz not null default now(),
 add column evaluation_max_requests integer not null default 1 check(evaluation_max_requests between 1 and 3),
 add constraint automatic_image_settings_policy check((provider_profile='baseline' and credit_cap=1) or (provider_profile='max-quality' and credit_cap=3)),
 add constraint automatic_image_evaluation_window check(evaluation_expires_at>=evaluation_starts_at);
alter table public.automatic_image_jobs
 add column provider_profile text not null default 'baseline',
 add column credit_cap integer not null default 1,
 add column dispatch_deadline_at timestamptz not null default now(),
 add constraint automatic_image_jobs_policy check((provider_profile='baseline' and credit_cap=1) or (provider_profile='max-quality' and credit_cap=3));
create function public.keep_automatic_image_policy() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if (new.provider_profile,new.credit_cap,new.dispatch_deadline_at) is distinct from (old.provider_profile,old.credit_cap,old.dispatch_deadline_at) then
  raise exception 'Reserved generation policy is immutable';
 end if;
 return new;
end $$;
create trigger automatic_image_policy_immutable before update on public.automatic_image_jobs
 for each row execute function public.keep_automatic_image_policy();
revoke all on function public.keep_automatic_image_policy() from public,anon,authenticated;
create or replace function public.reserve_automatic_image(jid uuid, uid uuid, rh text, ah text, bh text, b jsonb, consent text)
returns public.automatic_image_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg automatic_image_settings;j automatic_image_jobs;
begin
 -- Serialize both global and per-user reservations, including concurrent requests.
 select * into cfg from automatic_image_settings where id for update;
 select * into j from automatic_image_jobs where id=jid;
 if found then
  if j.owner_id<>uid or j.reference_hash<>rh or j.avatar_hash<>ah or j.binding_hash<>bh or j.binding<>b then raise exception 'Request identity conflict';end if;
  return j;
 end if;
 if now()<cfg.evaluation_starts_at or now()>=cfg.evaluation_expires_at then raise exception 'Evaluation window closed';end if;
 if (select count(*) from automatic_image_jobs where created_at>=cfg.evaluation_starts_at)>=cfg.evaluation_max_requests then raise exception 'Evaluation request allowance reached';end if;
 if not cfg.enabled or not(uid=any(cfg.allowed_users)) or consent<>cfg.consent_version then raise exception 'Generation disabled or consent changed';end if;
 if exists(select 1 from automatic_image_jobs where owner_id=uid and binding_hash=bh and status in ('uploading','queued','submitting','waiting','polling') and expires_at>now()) then raise exception 'A preview is already pending';end if;
 if (select count(*) from automatic_image_jobs where owner_id=uid and created_at>now()-interval '24 hours')>=cfg.per_user_daily
 or (select count(*) from automatic_image_jobs where created_at>now()-interval '24 hours')>=cfg.global_daily then raise exception 'Generation allowance reached';end if;
 insert into automatic_image_jobs(id,owner_id,status,reference_hash,avatar_hash,binding_hash,binding,consent_version,processor,provider_profile,credit_cap,dispatch_deadline_at)
 values(jid,uid,'uploading',rh,ah,bh,b,consent,cfg.processor,cfg.provider_profile,cfg.credit_cap,cfg.evaluation_expires_at) returning * into j;
 update automatic_image_jobs set lease_until=now()+interval '2 minutes' where id=jid returning * into j;
 return j;
end $$;
create or replace function public.claim_automatic_image() returns setof public.automatic_image_jobs
language plpgsql security definer set search_path=public,pg_temp as $$
declare j automatic_image_jobs;
begin
 if not exists(select 1 from automatic_image_settings where id and enabled) then return;end if;
 update automatic_image_jobs set status='failed',code='evaluation_expired',token=null,lease_until=null where status in ('uploading','queued') and dispatch_deadline_at<=now();
 -- A crash after reserving POST is ambiguous. Never repeat it automatically.
 update automatic_image_jobs set status='uncertain',code='submission_unconfirmed',token=null,lease_until=null
 where status='submitting' and lease_until<now();
 update automatic_image_jobs set status='waiting',token=null,lease_until=null where status='polling' and lease_until<now();
 select * into j from automatic_image_jobs where expires_at>now() and owner_id=any((select allowed_users from automatic_image_settings where id)::uuid[]) and ((status='queued' and dispatch_count=0 and dispatch_deadline_at>now()) or (status='waiting' and poll_count<20 and next_poll<=now())) order by created_at for update skip locked limit 1;
 if not found then return;end if;
 update automatic_image_jobs set status=case when j.status='queued' then 'submitting' else 'polling' end,
 dispatch_count=dispatch_count+case when j.status='queued' then 1 else 0 end,
 poll_count=poll_count+case when j.status='waiting' then 1 else 0 end,
 token=gen_random_uuid(),lease_until=now()+interval '2 minutes',next_poll=now()+interval '10 seconds'
 where id=j.id returning * into j;
 return next j;
end $$;

-- Existing service-only RPC grants are retained by CREATE OR REPLACE.
