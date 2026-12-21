-- Private attempt state; no image bytes, raw measurements, or output URLs are persisted.
create table public.clothsy_tryon_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  provider_id uuid,
  status text not null default 'uploading' check (status in ('uploading','pending','failed')),
  failure_code text,
  created_at timestamptz not null default now()
);
create index clothsy_tryon_owner_created on public.clothsy_tryon_attempts (owner_id, created_at desc);
alter table public.clothsy_tryon_attempts enable row level security;
revoke all on public.clothsy_tryon_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.clothsy_tryon_attempts to service_role;
create policy clothsy_tryon_service_only on public.clothsy_tryon_attempts
  to service_role using (true) with check (true);

create function public.claim_clothsy_tryon(p_owner uuid, p_fingerprint text)
returns table (id uuid, provider_id uuid, status text, failure_code text, created boolean)
language plpgsql security invoker set search_path = ''
as $$
declare existing public.clothsy_tryon_attempts;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 5381));
  delete from public.clothsy_tryon_attempts t
    where t.owner_id = p_owner and t.created_at < now() - interval '24 hours';
  select t.* into existing from public.clothsy_tryon_attempts t
    where t.owner_id = p_owner and t.fingerprint = p_fingerprint
    order by t.created_at desc limit 1;
  if found then
    return query select existing.id, existing.provider_id, existing.status, existing.failure_code, false;
    return;
  end if;
  if (select count(*) from public.clothsy_tryon_attempts t where t.owner_id = p_owner) >= 6 then
    return;
  end if;
  insert into public.clothsy_tryon_attempts (owner_id, fingerprint)
    values (p_owner, p_fingerprint) returning * into existing;
  return query select existing.id, existing.provider_id, existing.status, existing.failure_code, true;
end $$;
revoke all on function public.claim_clothsy_tryon(uuid,text) from public, anon, authenticated;
grant execute on function public.claim_clothsy_tryon(uuid,text) to service_role;
