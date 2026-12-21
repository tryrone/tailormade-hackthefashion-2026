-- Shared vertices and low aggregate penetration can still hide body intersections
-- between vertices. Require the revised surface-sampling result for NEW automatic
-- publication; already ready/manual jobs and their access remain unchanged.
do $$
declare definition text;
begin
 definition := pg_get_functiondef('public.finish_local_garment(uuid,uuid,integer,text,text,jsonb,jsonb)'::regprocedure);
 if position('report->''dimensions_pass''=''true''::jsonb' in definition)=0 then
  raise exception 'Unexpected automatic validation guard';
 end if;
 execute replace(definition,'report->''dimensions_pass''=''true''::jsonb',
   'report->''dimensions_pass''=''true''::jsonb and report->''surface_clearance_pass''=''true''::jsonb and (report->>''penetrating_surface_samples'')::integer=0 and (report->>''penetrating_vertices'')::integer=0');
end $$;
