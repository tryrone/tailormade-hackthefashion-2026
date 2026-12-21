-- Server-only immutable migration snapshots. No credentials or image bytes are stored.
create table public.media_migration_batches (
 id uuid primary key default gen_random_uuid(),
 manifest jsonb not null check(jsonb_typeof(manifest)='object'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '1 hour'
);
alter table public.media_migration_batches enable row level security;
revoke all on public.media_migration_batches from public,anon,authenticated,service_role;
grant select,insert on public.media_migration_batches to service_role;
create function public.media_migration_eligible(lb text,lp text,uid uuid) returns boolean
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare customer uuid;begin
 if not exists(select 1 from profiles where id=uid and disabled_at is null) then return false;end if;
 if lb='automatic-images' then
  return exists(select 1 from automatic_image_jobs where id::text=split_part(lp,'/',2) and owner_id=uid and expires_at>now());
 elsif lb in ('order-images','preview-assets') then
  select customer_id into customer from orders where id::text=split_part(lp,'/',1);
  if customer is null then select customer_id into customer from request_drafts where id::text=split_part(lp,'/',1);end if;
  return exists(select 1 from profiles where id=customer and disabled_at is null);
 end if;return false;
end $$;
revoke all on function public.media_migration_eligible(text,text,uuid) from public,anon,authenticated;
grant execute on function public.media_migration_eligible(text,text,uuid) to service_role;
