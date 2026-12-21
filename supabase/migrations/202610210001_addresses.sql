-- Saved addresses are private to their owner. Order addresses remain independent snapshots.
create table public.delivery_addresses (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 label text not null check(length(trim(label)) between 1 and 40),
 recipient text not null check(length(trim(recipient)) between 2 and 120),
 phone text not null check(length(trim(phone)) between 7 and 30),
 street text not null check(length(trim(street)) between 5 and 300),
 city text not null check(length(trim(city)) between 2 and 120),
 created_at timestamptz not null default now()
);
alter table public.delivery_addresses enable row level security;
create policy own_addresses on public.delivery_addresses for select to authenticated using(user_id=auth.uid());
grant select on public.delivery_addresses to authenticated;
create function public.save_address(address_id uuid, address_label text, recipient_name text, phone_number text, street_address text, city_name text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); result uuid; begin
 if uid is null then raise exception 'Sign in to save an address.';end if;
 if address_id is null then
  insert into delivery_addresses(user_id,label,recipient,phone,street,city) values(uid,trim(address_label),trim(recipient_name),trim(phone_number),trim(street_address),trim(city_name)) returning id into result;
 else
  update delivery_addresses set label=trim(address_label),recipient=trim(recipient_name),phone=trim(phone_number),street=trim(street_address),city=trim(city_name) where id=address_id and user_id=uid returning id into result;
  if result is null then raise exception 'Address is unavailable.';end if;
 end if;
 return result;
end $$;
create function public.remove_address(address_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 delete from delivery_addresses where id=address_id and user_id=auth.uid();
 if not found then raise exception 'Address is unavailable.';end if;
end $$;
revoke all on function public.save_address(uuid,text,text,text,text,text), public.remove_address(uuid) from public,anon;
grant execute on function public.save_address(uuid,text,text,text,text,text), public.remove_address(uuid) to authenticated;
