-- Provider metadata supplies display text only, never roles or maker approval.
create or replace function public.bootstrap_profile() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into profiles(id,name) values(new.id,coalesce(
  nullif(trim(new.raw_user_meta_data->>'name'),''),
  nullif(trim(new.raw_user_meta_data->>'full_name'),''),
  nullif(trim(concat_ws(' ',new.raw_user_meta_data->>'given_name',new.raw_user_meta_data->>'family_name')),''),
  'Your name'));
 return new;
end$$;
