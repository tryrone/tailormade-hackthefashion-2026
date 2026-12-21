-- pg_dump restores COPY data with search_path=''. Pin optional address helpers
-- when their separate Places release is present. With no Places helpers this is
-- deliberately a no-op, so this backend release does not require migrations 046/047.
-- The first staging execution used the three ALTER statements below directly;
-- the guard preserves that behavior while making the first Git release independent.
do $$
declare present integer;
begin
 select count(*) into present from unnest(array[
  'public.place_only_delivery(jsonb,jsonb)',
  'public.valid_delivery_details(jsonb,jsonb)',
  'public.delivery_address_text(jsonb,jsonb)'
 ]) signature where to_regprocedure(signature) is not null;
 if present=0 then return;end if;
 if present<>3 then raise exception 'Partial address helper installation; reconcile the Places release first';end if;
 alter function public.place_only_delivery(jsonb,jsonb) set search_path=public,pg_temp;
 alter function public.valid_delivery_details(jsonb,jsonb) set search_path=public,pg_temp;
 alter function public.delivery_address_text(jsonb,jsonb) set search_path=public,pg_temp;
end $$;
