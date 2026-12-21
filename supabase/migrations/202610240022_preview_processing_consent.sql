-- Versioned automatic processing disclosure must be usable without relabelling
-- historical jobs or weakening their original consent requirements.
do $$
declare definition text;
begin
 definition := pg_get_functiondef('public.command_before_automatic_previews(text,jsonb)'::regprocedure);
 if position('cfg.consent_version<>''local-blender-v1''' in definition)=0 then
  raise exception 'Unexpected local command consent guard';
 end if;
 execute replace(definition,'cfg.consent_version<>''local-blender-v1''',
   'cfg.consent_version not in (''local-blender-v1'',''local-blender-v2'')');
 definition := pg_get_functiondef('public.claim_local_garment_before_automatic()'::regprocedure);
 if position('consent_version=''local-blender-v1''' in definition)=0 then
  raise exception 'Unexpected local queue consent guard';
 end if;
 execute replace(definition,'consent_version=''local-blender-v1''',
   'consent_version in (''local-blender-v1'',''local-blender-v2'')');
end $$;
