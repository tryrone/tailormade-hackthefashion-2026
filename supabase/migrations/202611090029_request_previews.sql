-- One explicit, immutable private picture attempt per finalized request. Source only.
-- No settings/allowlist/limits, storage permissions or provider activation are changed.
-- The edge verifier needs only the frozen reference declaration, never client access.
grant select(id,customer_id,payload) on public.request_drafts to service_role;
create table public.request_image_previews (
 order_id uuid primary key references public.orders(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 job_id uuid not null unique,
 reference_id uuid not null references public.attachments(id), reference_path text not null,
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 reference_hash text not null check(reference_hash ~ '^[a-f0-9]{64}$'),
 avatar_hash text not null check(avatar_hash ~ '^[a-f0-9]{64}$'),
 binding_hash text not null check(binding_hash ~ '^[a-f0-9]{64}$'), binding jsonb not null,
 model jsonb not null, measurement_version_id uuid references public.measurement_versions(id),
 consent_version text not null, created_at timestamptz not null default now(),
 expires_at timestamptz not null
);
alter table public.request_image_previews enable row level security;
revoke all on public.request_image_previews from public,anon,authenticated;
grant select,insert,delete on public.request_image_previews to service_role;
-- Retain the identity after expired job cleanup, so reopening cannot cause another charge.
create function public.reserve_request_image(jid uuid,uid uuid,oid uuid,rid uuid,source_hash text,rh text,ah text,bh text,b jsonb,model jsonb,mid uuid,consent text)
returns public.automatic_image_jobs language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders;a attachments;p request_image_previews;j automatic_image_jobs;
begin
 select * into o from orders where id=oid and customer_id=uid for update;
 if not found or o.request_finalized_at is null or o.request_reference_id is null then raise exception 'Finalized owned request required';end if;
 select * into a from attachments where id=o.request_reference_id and id=rid and order_id=oid and kind='reference' and uploader_id=uid;
 if not found then raise exception 'Exact owned reference required';end if;
 select * into p from request_image_previews where order_id=oid;
 if found then
  if p.owner_id<>uid or p.reference_id<>rid or p.reference_path<>a.path or p.source_hash<>source_hash or p.reference_hash<>rh or p.avatar_hash<>ah or p.binding_hash<>bh or p.binding<>b or p.model<>model or p.measurement_version_id is distinct from mid or p.consent_version<>consent then raise exception 'Frozen picture identity conflict';end if;
  select * into j from automatic_image_jobs where id=p.job_id and owner_id=uid;
  if not found then raise exception 'Picture expired; no new generation was submitted';end if;
  return j;
 end if;
 if (model->>'mode'='measured' and (mid is null or mid is distinct from o.request_measurement_version_id)) or (model->>'mode'='stock' and mid is not null) or coalesce(model->>'mode','') not in ('stock','measured') then raise exception 'Invalid request model';end if;
 if exists(select 1 from automatic_image_jobs where id=jid) then raise exception 'Picture identity already used';end if;
 j:=reserve_automatic_image(jid,uid,rh,ah,bh,b,consent);
 -- A standalone job must never be retroactively attached to a request.
 if exists(select 1 from request_image_previews where job_id=j.id) then raise exception 'Picture identity already used';end if;
 insert into request_image_previews(order_id,owner_id,job_id,reference_id,reference_path,source_hash,reference_hash,avatar_hash,binding_hash,binding,model,measurement_version_id,consent_version,expires_at)
 values(oid,uid,j.id,rid,a.path,source_hash,rh,ah,bh,b,model,mid,consent,j.expires_at);
 return j;
end $$;
revoke all on function public.reserve_request_image(uuid,uuid,uuid,uuid,text,text,text,text,jsonb,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_request_image(uuid,uuid,uuid,uuid,text,text,text,text,jsonb,jsonb,uuid,text) to service_role;
-- Freeze all request-bound input identity, including against accidental service updates.
create function public.keep_request_image_identity() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if exists(select 1 from request_image_previews where job_id=old.id) and
 (new.id,new.owner_id,new.reference_hash,new.avatar_hash,new.binding_hash,new.binding,new.consent_version,new.expires_at) is distinct from (old.id,old.owner_id,old.reference_hash,old.avatar_hash,old.binding_hash,old.binding,old.consent_version,old.expires_at) then raise exception 'Request picture identity is immutable';end if;
 return new;
end $$;
create trigger request_image_identity_immutable before update on public.automatic_image_jobs for each row execute function public.keep_request_image_identity();
revoke all on function public.keep_request_image_identity() from public,anon,authenticated;
