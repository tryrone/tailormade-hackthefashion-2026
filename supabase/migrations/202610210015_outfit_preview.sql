-- Optional, versioned illustrative previews. Historical orders keep their titles and no preview.
alter table public.orders add column outfit_preview jsonb;
-- Extend the original measurement validator without changing legacy storage semantics.
do $$ declare definition text; begin
 definition:=pg_get_functiondef('public.command_pilot(text,jsonb)'::regprocedure);
 if position('"foot":50' in definition)=0 then raise exception 'Measurement validator changed; review height migration.';end if;
 execute replace(definition,'"foot":50','"foot":50,"height":230');
end $$;
create function public.valid_outfit_preview(p jsonb) returns boolean language plpgsql immutable set search_path=public,pg_temp as $$
declare k text; val numeric; bounds jsonb:='{"neck":[28,50],"chest":[70,140],"waist":[55,130],"abdomen":[60,140],"hip":[75,145],"shoulder":[32,58],"back":[30,60],"sleeve":[42,80],"upperArm":[20,50],"wrist":[12,28],"thigh":[38,85],"knee":[26,55],"calf":[25,55],"ankle":[16,36],"inseam":[55,100],"outseam":[75,125],"crotch":[18,40]}';
begin
 if p is null then return true;end if;
 if jsonb_typeof(p)<>'object' or not (p @> '{"version":1,"model":"hm08-shaped-v1"}') or
  (p->>'form' in ('masculine','feminine')) is not true or
  (p->>'garment' in ('shirt','trousers','matching_set')) is not true or
  (p->>'fit' in ('fitted','regular','relaxed','oversized')) is not true or
  (p->>'colour' in ('charcoal','cream','terracotta','navy','sage','white')) is not true or
  jsonb_typeof(p->'measurements') is distinct from 'object' then return false;end if;
 if jsonb_typeof(p->'measurements'->'height') is distinct from 'number' or ((p->'measurements'->>'height')::numeric between 140 and 210) is not true then return false;end if;
 if (select count(*) from jsonb_object_keys(p))<>7 or (select count(*) from jsonb_object_keys(p->'measurements'))<>cardinality(required_measurements(p->>'garment'))+1 then return false;end if;
 foreach k in array required_measurements(p->>'garment') loop
  if jsonb_typeof(p->'measurements'->k) is distinct from 'number' then return false;end if;
  val:=(p->'measurements'->>k)::numeric;
  if val<(bounds->k->>0)::numeric or val>(bounds->k->>1)::numeric then return false;end if;
 end loop;
 if p->'measurements' ? 'inseam' and (p->'measurements'->>'inseam')::numeric >= (p->'measurements'->>'outseam')::numeric-10 then return false;end if;
 return true;
exception when others then return false;
end $$;
alter table public.orders add constraint valid_order_preview check(valid_outfit_preview(outfit_preview));
alter function public.command(text,jsonb) rename to command_before_preview;
revoke all on function public.command_before_preview(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; p jsonb:=payload->'outfit_preview'; m measurement_versions; expected jsonb; form text; rid uuid;
begin
 -- Serialize measurement/profile changes with new request snapshots.
 if action in ('measurements','profile','request') then perform 1 from profiles where id=auth.uid() for update;end if;
 if action='request' then
  if nullif(trim(payload->>'title'),'') is null then payload:=payload||jsonb_build_object('title',case payload->>'garment' when 'shirt' then 'Shirt' when 'trousers' then 'Trousers' when 'matching_set' then 'Matching set' else 'Outfit' end);end if;
  rid:=nullif(payload->>'request_id','')::uuid;
  if rid is not null then
   perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||rid::text,0));
   -- Original receipt validation still compares every field; retries never rebuild snapshots.
   if exists(select 1 from command_receipts where user_id=auth.uid() and request_id=rid) then return command_before_preview(action,payload);end if;
  end if;
  if payload ? 'outfit_preview' then
   if p is null or p='null' or not valid_outfit_preview(p) then raise exception 'Invalid outfit preview.';end if;
   select * into m from measurement_versions where user_id=auth.uid() order by confirmed_at desc,id desc limit 1;
   select case gender when 'female' then 'feminine' when 'male' then 'masculine' else null end into form from profiles where id=auth.uid();
   select jsonb_object_agg(key,value) into expected from jsonb_each(m.values_cm) where key='height' or key=any(required_measurements(payload->>'garment'));
   if p->'measurements' is distinct from expected or p->>'form' is distinct from form or p->>'garment' is distinct from payload->>'garment' or p->>'fit' is distinct from payload->>'fit' then raise exception 'Preview changed. Refresh measurements and preview again.';end if;
  end if;
 end if;
 result:=command_before_preview(action,payload);
 if action='request' and p is not null then update orders set outfit_preview=p where id=(result->>'id')::uuid and customer_id=auth.uid();end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
-- Preview measurements follow the existing resumable personal-data cleanup.
do $$ declare definition text;begin
 definition:=pg_get_functiondef('public.complete_deletion_data(uuid)'::regprocedure);
 if position('measurement_snapshot=null' in definition)=0 then raise exception 'Deletion routine changed; review preview cleanup.';end if;
 execute replace(definition,'measurement_snapshot=null','outfit_preview=null,measurement_snapshot=null');
end $$;
