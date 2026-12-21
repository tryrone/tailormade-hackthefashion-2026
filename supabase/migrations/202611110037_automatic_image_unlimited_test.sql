-- Optional server-owned ongoing testing for one explicitly allowlisted account.
-- Default NULL preserves bounded evaluation. Does not activate any environment.
-- User-initiated jobs retain fixed price, consent, one dispatch and no paid retry.
alter table public.automatic_image_settings
 add column unlimited_test_user_id uuid references auth.users(id) on delete set null,
 add constraint automatic_image_unlimited_test_scope check(
   unlimited_test_user_id is null or (allowed_users=array[unlimited_test_user_id] and provider_profile='max-quality' and credit_cap=3)
 );

create or replace function public.reserve_automatic_image(jid uuid, uid uuid, rh text, ah text, bh text, b jsonb, consent text)
returns public.automatic_image_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg automatic_image_settings;j automatic_image_jobs;unlimited_test boolean;
begin
 -- Serialize both global and per-user reservations, including concurrent requests.
 select * into cfg from automatic_image_settings where id for update;
 select * into j from automatic_image_jobs where id=jid;
 if found then
  if j.owner_id<>uid or j.reference_hash<>rh or j.avatar_hash<>ah or j.binding_hash<>bh or j.binding<>b then raise exception 'Request identity conflict';end if;
  return j;
 end if;
 unlimited_test := coalesce(cfg.unlimited_test_user_id=uid,false);
 if not unlimited_test and (now()<cfg.evaluation_starts_at or now()>=cfg.evaluation_expires_at) then raise exception 'Evaluation window closed';end if;
 if not unlimited_test and (select count(*) from automatic_image_jobs where created_at>=cfg.evaluation_starts_at)>=cfg.evaluation_max_requests then raise exception 'Evaluation request allowance reached';end if;
 if not cfg.enabled or not(uid=any(cfg.allowed_users)) or consent<>cfg.consent_version then raise exception 'Generation disabled or consent changed';end if;
 if exists(select 1 from automatic_image_jobs where owner_id=uid and binding_hash=bh and status in ('uploading','queued','submitting','waiting','polling') and expires_at>now()) then raise exception 'A preview is already pending';end if;
 if not unlimited_test and ((select count(*) from automatic_image_jobs where owner_id=uid and created_at>now()-interval '24 hours')>=cfg.per_user_daily
 or (select count(*) from automatic_image_jobs where created_at>now()-interval '24 hours')>=cfg.global_daily) then raise exception 'Generation allowance reached';end if;
 insert into automatic_image_jobs(id,owner_id,status,reference_hash,avatar_hash,binding_hash,binding,consent_version,processor,provider_profile,credit_cap,dispatch_deadline_at)
 values(jid,uid,'uploading',rh,ah,bh,b,consent,cfg.processor,cfg.provider_profile,cfg.credit_cap,case when unlimited_test then now()+interval '15 minutes' else cfg.evaluation_expires_at end) returning * into j;
 update automatic_image_jobs set lease_until=now()+interval '2 minutes' where id=jid returning * into j;
 return j;
end $$;

-- Existing service-only RPC grants are retained by CREATE OR REPLACE.
