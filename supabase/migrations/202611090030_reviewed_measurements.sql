-- Bind explicit replacement consent to the immutable measurement version the customer reviewed.
-- Legacy callers remain delegated unchanged; no grants or payment rules are broadened.
alter function public.command(text,jsonb) rename to command_before_reviewed_measurements;
do $$ begin
 execute replace(pg_get_functiondef('public.command_before_reviewed_measurements(text,jsonb)'::regprocedure),
  'command.payload','command_before_reviewed_measurements.payload');
end $$;
revoke all on function public.command_before_reviewed_measurements(text,jsonb) from public,anon,authenticated;

create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); rid uuid; reviewed uuid; replay boolean:=false; result jsonb;
begin
 if action <> 'revise_measurements' or not (payload ? 'measurement_version_id') then
  return command_before_reviewed_measurements(action,payload);
 end if;
 -- Match the outer finalization wrapper: profile, then receipt, then delegate/order.
 -- The delegate still performs every auth/MFA/ownership check before returning any data.
 perform 1 from profiles where id=uid for update;
 reviewed:=nullif(payload->>'measurement_version_id','')::uuid;
 rid:=nullif(payload->>'request_id','')::uuid;
 if rid is not null then
  -- Serialize with the delegate's receipt lock. Always let it check authentication,
  -- exact action/payload equality and all other existing authorization requirements.
  perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
  select exists(select 1 from command_receipts where user_id=uid and request_id=rid) into replay;
 end if;
 result:=command_before_reviewed_measurements(action,payload);
 -- A valid lost-response retry must keep returning its original receipt even when
 -- newer measurements or another later revision now exist. The original call was checked.
 if replay then return result;end if;
 if reviewed is null or not exists(
  select 1 from orders o join measurement_versions m on m.id=o.measurement_version_id
  where o.id=(payload->>'order_id')::uuid and o.customer_id=uid
   and m.id=reviewed and m.user_id=uid
 ) then
  -- Raising here rolls back the delegate's quote withdrawal, order revision, receipt,
  -- events and notifications, including if a concurrent update changed its latest version.
  raise exception 'Your saved measurements changed. Review them again before replacing this request.';
 end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
