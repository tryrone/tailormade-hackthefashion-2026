-- Preserve catalogue context independently of future edits/unpublishing.
alter table public.request_drafts add column inspiration_snapshot jsonb;
alter table public.orders add column inspiration_look_id uuid;
alter table public.orders add column inspiration_snapshot jsonb;
alter function public.command(text,jsonb) rename to command_before_inspiration;
revoke all on function public.command_before_inspiration(text,jsonb) from public,anon,authenticated;
create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_variable
declare uid uuid:=auth.uid(); result jsonb; inspiration jsonb; look uuid; fresh boolean:=false;begin
 if action in ('request_draft','request') then
  if uid is null or not active_account() then raise exception 'Active account required.';end if;
  perform 1 from profiles where id=uid for update;
  fresh:=not exists(select 1 from request_drafts where customer_id=uid and request_id=nullif(payload->>'request_id','')::uuid)
   and not exists(select 1 from command_receipts where user_id=uid and request_id=nullif(payload->>'request_id','')::uuid);
  if fresh then
   look:=nullif(payload->>'inspiration_look_id','')::uuid;
   if look is not null then
    select jsonb_build_object('id',id,'title',title,'description',description,'category',category,'image_url',image_url,'updated_at',updated_at)
     into inspiration from style_looks where id=look and published for share;
    if inspiration is null then raise exception 'This inspiration is no longer published. Choose another look or start a request without it.';end if;
   end if;
  end if;
 end if;
 result:=command_before_inspiration(action,payload);
 if fresh and inspiration is not null then
  if action='request_draft' then update request_drafts set inspiration_snapshot=inspiration where id=(result->>'id')::uuid and customer_id=uid;
  else update orders set inspiration_look_id=look,inspiration_snapshot=inspiration where id=(result->>'id')::uuid and customer_id=uid;end if;
 elsif action='request_finalize' then
  select d.inspiration_snapshot into inspiration from request_drafts d where d.id=(result->>'id')::uuid and d.customer_id=uid;
  if inspiration is not null then update orders set inspiration_look_id=(inspiration->>'id')::uuid,inspiration_snapshot=inspiration where id=(result->>'id')::uuid and customer_id=uid and inspiration_snapshot is null;end if;
 end if;
 return result;
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;
create function public.freeze_order_inspiration() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if old.inspiration_snapshot is not null and (new.inspiration_snapshot,new.inspiration_look_id) is distinct from (old.inspiration_snapshot,old.inspiration_look_id) then
  if not (new.inspiration_snapshot is null and new.inspiration_look_id is null and exists(select 1 from profiles where id=old.customer_id and disabled_at is not null)) then raise exception 'Order inspiration is immutable.';end if;
 end if;
 return new;
end $$;
revoke all on function public.freeze_order_inspiration() from public,anon,authenticated;
create trigger freeze_order_inspiration before update on public.orders for each row execute function public.freeze_order_inspiration();
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_inspiration;
revoke all on function public.complete_deletion_before_inspiration(uuid) from public,anon,authenticated;
create function public.complete_deletion_data(job_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 perform complete_deletion_before_inspiration(job_id);
 update orders set inspiration_look_id=null,inspiration_snapshot=null where customer_id=target;
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
