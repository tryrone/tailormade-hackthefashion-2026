-- Operational alerts are visible only to an MFA-authenticated operator.
create function public.operator_health() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not active_account() or not is_admin() then raise exception 'Administrator MFA required.';end if;
 return operations_health();
end $$;
revoke all on function public.operator_health() from public,anon;
grant execute on function public.operator_health() to authenticated;
