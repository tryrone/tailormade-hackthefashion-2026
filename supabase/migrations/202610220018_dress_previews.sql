-- Supported, manually confirmed dress references. No automatic photo extraction or activation.
alter table public.orders drop constraint orders_garment_check;
alter table public.orders add constraint orders_garment_check check(garment in ('shirt','trousers','matching_set','dress'));
alter table public.maker_settings drop constraint maker_settings_categories_check;
alter table public.maker_settings add constraint maker_settings_categories_check check(categories <@ array['shirt','trousers','matching_set','dress']::text[]);
-- Existing tailors are NOT automatically assessed for dresses.
create or replace function public.required_measurements(g text) returns text[] language sql immutable as $$
 select case g when 'dress' then array['neck','chest','waist','abdomen','hip','shoulder','back','upperArm']
 when 'shirt' then array['neck','chest','waist','abdomen','shoulder','back','sleeve','upperArm','wrist']
 when 'trousers' then array['waist','abdomen','hip','thigh','knee','calf','ankle','inseam','outseam','crotch']
 when 'matching_set' then array['neck','chest','waist','abdomen','hip','shoulder','back','sleeve','upperArm','wrist','thigh','knee','calf','ankle','inseam','outseam','crotch'] else null end
$$;
-- Preserve all existing snapshot checks while extending the explicit category allowlist.
do $$ declare definition text;begin
 definition:=pg_get_functiondef('public.valid_outfit_preview(jsonb)'::regprocedure);
 if position('''shirt'',''trousers'',''matching_set''' in definition)=0 then raise exception 'Review preview category migration';end if;
 execute replace(definition,'''shirt'',''trousers'',''matching_set''','''shirt'',''trousers'',''matching_set'',''dress''');
end $$;
create or replace function public.valid_garment_design(d jsonb,g text) returns boolean language plpgsql immutable set search_path=public,pg_temp as $$
begin
 if g='dress' then
  return coalesce(jsonb_typeof(d)='object' and (select count(*) from jsonb_object_keys(d))=7
   and d ?& array['version','top','bottom','dress','fabric','hidden_details','confirmed']
   and d->'version'='1'::jsonb and d->'confirmed'='true'::jsonb
   and d->>'fabric'='illustrative_medium_weight' and d->>'hidden_details'='plain_back_standard_seams'
   and d->'top'='null'::jsonb and d->'bottom'='null'::jsonb
   and jsonb_typeof(d->'dress')='object' and (select count(*) from jsonb_object_keys(d->'dress'))=4
   and (d->'dress') ?& array['template','colour','neckline','length']
   and d->'dress'->>'template'='sleeveless_a_line'
   and d->'dress'->>'colour' in ('black','brown','navy','cream','white')
   and d->'dress'->>'neckline' in ('round','v') and d->'dress'->>'length' in ('knee','midi'),false);
 end if;
 if jsonb_typeof(d)<>'object' or (select count(*) from jsonb_object_keys(d))<>6
 or d->'version' is distinct from '1'::jsonb or d->'confirmed' is distinct from 'true'::jsonb
 or d->>'fabric' is distinct from 'illustrative_medium_weight' or d->>'hidden_details' is distinct from 'plain_back_standard_seams'
 or not d ?& array['version','top','bottom','fabric','hidden_details','confirmed'] or g not in ('shirt','trousers','matching_set') then return false;end if;
 if (g='trousers') is distinct from (d->'top'='null'::jsonb) or (g='shirt') is distinct from (d->'bottom'='null'::jsonb) then return false;end if;
 if g<>'trousers' then
  if jsonb_typeof(d->'top')<>'object' or (select count(*) from jsonb_object_keys(d->'top'))<>3 or not (d->'top') ?& array['template','colour','buttons']
   or d->'top'->>'template' is distinct from 'polo_short_sleeve' or not coalesce(d->'top'->>'colour' in ('black','brown','navy','cream','white'),false) or d->'top'->'buttons' not in ('2'::jsonb,'3'::jsonb) then return false;end if;
 end if;
 if g<>'shirt' then
  if jsonb_typeof(d->'bottom')<>'object' or (select count(*) from jsonb_object_keys(d->'bottom'))<>3 or not (d->'bottom') ?& array['template','colour','leg']
   or d->'bottom'->>'template' is distinct from 'trousers' or not coalesce(d->'bottom'->>'colour' in ('black','brown','navy','cream','white'),false) or not coalesce(d->'bottom'->>'leg' in ('straight','tapered'),false) then return false;end if;
 end if;
 return true;
exception when others then return false;
end $$;
do $$ declare definition text;begin
 definition:=pg_get_functiondef('public.command_before_reference_preview(text,jsonb)'::regprocedure);
 -- This wrapper was named by migration 016. Abort if the expected title rule changed.
 if position('when ''matching_set'' then ''Matching set''' in definition)=0 then raise exception 'Review dress title migration';end if;
 execute replace(definition,'when ''matching_set'' then ''Matching set''','when ''matching_set'' then ''Matching set'' when ''dress'' then ''Dress''');
end $$;
