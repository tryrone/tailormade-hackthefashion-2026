-- Additional directions are separate from the selected street/pin. Legacy clients keep working.
alter table public.delivery_addresses
 add column unit text not null default '' check(length(unit)<=120),
 add column landmark text not null default '' check(length(landmark)<=200),
 add column instructions text not null default '' check(length(instructions)<=500);

create function public.save_delivery_address(
 address_id uuid,address_label text,recipient_name text,phone_number text,street_address text,city_name text,
 flat_details text default '',nearby_landmark text default '',delivery_instructions text default '',place jsonb default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid;
begin
 if length(coalesce(flat_details,''))>120 or length(coalesce(nearby_landmark,''))>200 or length(coalesce(delivery_instructions,''))>500 then
  raise exception 'Shorten the flat, landmark or delivery instructions.';
 end if;
 result:=save_place_address(address_id,address_label,recipient_name,phone_number,street_address,city_name,place);
 update delivery_addresses set unit=trim(coalesce(flat_details,'')),landmark=trim(coalesce(nearby_landmark,'')),instructions=trim(coalesce(delivery_instructions,'')) where id=result and user_id=auth.uid();
 return result;
end $$;
revoke all on function public.save_delivery_address(uuid,text,text,text,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.save_delivery_address(uuid,text,text,text,text,text,text,text,text,jsonb) to authenticated;
