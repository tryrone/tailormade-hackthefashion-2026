-- Backups include every private sourcing photo. The bucket remains Supabase-only:
-- including it in inventory does not activate a provider migration or S3 writes.
do $migration$
declare
 definition text;
 needle text := 'bucket_id in (''order-images'',''automatic-images'',''preview-assets'')';
 replacement text := 'bucket_id in (''order-images'',''automatic-images'',''preview-assets'',''style-references'')';
begin
 definition := pg_get_functiondef('public.media_maintenance_inventory(text,text,integer)'::regprocedure);
 if (length(definition)-length(replace(definition,needle,'')))/length(needle) <> 1 then
  raise exception 'Unexpected media inventory definition';
 end if;
 execute replace(definition,needle,replacement);
end $migration$;
