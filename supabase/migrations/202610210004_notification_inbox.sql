-- Inbox read operations are atomic and scoped to the authenticated recipient.
alter function public.command(text,jsonb) rename to command_workroom;
revoke all on function public.command_workroom(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); affected integer; cutoff timestamptz;
begin
 if action in ('read_notification','read_all_notifications') then
  if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
  if is_admin_member() and not is_admin() then raise exception 'Admin MFA required.';end if;
  if action='read_notification' then
   update notifications set read_at=now() where user_id=uid and id=(payload->>'id')::uuid and read_at is null;
  else
   cutoff=least(coalesce((payload->>'before')::timestamptz,now()),now());
   update notifications set read_at=now() where user_id=uid and read_at is null and created_at<=cutoff;
  end if;
  get diagnostics affected=row_count;
  return jsonb_build_object('updated',affected);
 end if;
 return public.command_workroom(action,payload);
end$$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
