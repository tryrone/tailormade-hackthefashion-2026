-- Independent 2D generated pixels, not reference_preview_jobs or garment assets.
-- Source-only migration: activation/deployment is a separate reviewed action.
create table public.automatic_image_settings (
 id boolean primary key default true check(id), enabled boolean not null default false,
 allowed_users uuid[] not null default '{}',
 processor text not null default 'FASHN', consent_version text not null default 'automatic-image-fashn-v1',
 per_user_daily integer not null default 3 check(per_user_daily between 1 and 3),
 global_daily integer not null default 20 check(global_daily between 1 and 100)
);
insert into public.automatic_image_settings(id) values(true);
create table public.automatic_image_jobs (
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 status text not null check(status in ('uploading','queued','submitting','waiting','polling','ready','failed','uncertain','cancelled')),
 reference_hash text not null check(reference_hash ~ '^[a-f0-9]{64}$'),
 avatar_hash text not null check(avatar_hash ~ '^[a-f0-9]{64}$'),
 binding_hash text not null check(binding_hash ~ '^[a-f0-9]{64}$'), binding jsonb not null,
 consent_version text not null, consented_at timestamptz not null default now(), processor text not null,
 prediction_id text, poll_count integer not null default 0 check(poll_count between 0 and 20),
 dispatch_count integer not null default 0 check(dispatch_count between 0 and 1),
 result_path text, code text, token uuid, lease_until timestamptz,
 next_poll timestamptz not null default now(), created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days'
);
create index automatic_image_owner_idx on public.automatic_image_jobs(owner_id,created_at desc);
alter table public.automatic_image_settings enable row level security;
alter table public.automatic_image_jobs enable row level security;
revoke all on public.automatic_image_settings,public.automatic_image_jobs from public,anon,authenticated;
grant all on public.automatic_image_settings,public.automatic_image_jobs to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('automatic-images','automatic-images',false,4194304,array['image/png']);
-- No client storage policies: server validates ownership before every delivery.
create function public.reserve_automatic_image(jid uuid, uid uuid, rh text, ah text, bh text, b jsonb, consent text)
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
 if not cfg.enabled or not(uid=any(cfg.allowed_users)) or consent<>cfg.consent_version then raise exception 'Generation disabled or consent changed';end if;
 if exists(select 1 from automatic_image_jobs where owner_id=uid and binding_hash=bh and status in ('uploading','queued','submitting','waiting','polling') and expires_at>now()) then raise exception 'A preview is already pending';end if;
 if (select count(*) from automatic_image_jobs where owner_id=uid and created_at>now()-interval '24 hours')>=cfg.per_user_daily
 or (select count(*) from automatic_image_jobs where created_at>now()-interval '24 hours')>=cfg.global_daily then raise exception 'Generation allowance reached';end if;
 insert into automatic_image_jobs(id,owner_id,status,reference_hash,avatar_hash,binding_hash,binding,consent_version,processor)
 values(jid,uid,'uploading',rh,ah,bh,b,consent,cfg.processor) returning * into j;
 update automatic_image_jobs set lease_until=now()+interval '2 minutes' where id=jid returning * into j;
 return j;
end $$;
create function public.claim_automatic_image() returns setof public.automatic_image_jobs
language plpgsql security definer set search_path=public,pg_temp as $$
declare j automatic_image_jobs;
begin
 if not exists(select 1 from automatic_image_settings where id and enabled) then return;end if;
 -- A crash after reserving POST is ambiguous. Never repeat it automatically.
 update automatic_image_jobs set status='uncertain',code='submission_unconfirmed',token=null,lease_until=null
 where status='submitting' and lease_until<now();
 update automatic_image_jobs set status='waiting',token=null,lease_until=null where status='polling' and lease_until<now();
 select * into j from automatic_image_jobs where expires_at>now() and owner_id=any((select allowed_users from automatic_image_settings where id)::uuid[]) and ((status='queued' and dispatch_count=0) or (status='waiting' and poll_count<20 and next_poll<=now())) order by created_at for update skip locked limit 1;
 if not found then return;end if;
 update automatic_image_jobs set status=case when j.status='queued' then 'submitting' else 'polling' end,
 dispatch_count=dispatch_count+case when j.status='queued' then 1 else 0 end,
 poll_count=poll_count+case when j.status='waiting' then 1 else 0 end,
 token=gen_random_uuid(),lease_until=now()+interval '2 minutes',next_poll=now()+interval '10 seconds'
 where id=j.id returning * into j;
 return next j;
end $$;
revoke all on function public.reserve_automatic_image(uuid,uuid,text,text,text,jsonb,text),public.claim_automatic_image() from public,anon,authenticated;
grant execute on function public.reserve_automatic_image(uuid,uuid,text,text,text,jsonb,text),public.claim_automatic_image() to service_role;
-- Account-deletion hook: revoke publication, allow active uploads/worker leases to
-- drain, then enumerate all owned storage objects (including abandoned results).
create function public.deletion_automatic_image_paths(uid uuid) returns text[] language plpgsql security definer set search_path=public,storage,pg_temp as $$
begin
 update public.automatic_image_jobs set status='cancelled',token=null where owner_id=uid and status not in ('ready','failed','cancelled');
 if exists(select 1 from public.automatic_image_jobs where owner_id=uid and lease_until>now()) then raise exception 'Image work is draining; retry deletion';end if;
 return array(select name from storage.objects where bucket_id='automatic-images' and name like uid::text||'/%');
end $$;
revoke all on function public.deletion_automatic_image_paths(uuid) from public,anon,authenticated;
grant execute on function public.deletion_automatic_image_paths(uuid) to service_role;
