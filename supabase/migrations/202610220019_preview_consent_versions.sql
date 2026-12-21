-- Processing changes must invalidate already issued customer consent.
create function public.require_preview_consent_version() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if (new.route,new.processor,new.disclosure) is distinct from (old.route,old.processor,old.disclosure)
    and new.consent_version is not distinct from old.consent_version then
  raise exception 'Change the consent version when the processor, route or disclosure changes.';
 end if;
 return new;
end $$;
revoke all on function public.require_preview_consent_version() from public,anon,authenticated;
create trigger preview_consent_version before update on public.reference_preview_settings
 for each row execute function public.require_preview_consent_version();
