alter table public.payments add column checkout_url text;
create function public.prepare_checkout(customer uuid,oid uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders; q quotes; p payments; cfg pilot_settings; begin
 select * into o from orders where id=oid for update;
 select * into cfg from pilot_settings where id for update;
 if o.customer_id is distinct from customer or o.status<>'awaiting_payment' then raise exception 'Order not available for payment.';end if;
 if not pilot_open() then raise exception 'Paid ordering is paused until pilot checks are complete.';end if;
 select * into q from quotes where id=o.quote_id;
 if q.status<>'approved' or not valid_spec(q.spec) then raise exception 'Approve a current quote before payment.';end if;
 if exists(select 1 from payments where order_id=oid and status='paid') then raise exception 'Order already paid.';end if;
 select * into p from payments where order_id=oid and quote_id=q.id order by created_at limit 1;
 if p.reference is null then
  insert into payments(reference,order_id,quote_id,amount_kobo)values('tm_'||replace(gen_random_uuid()::text,'-',''),oid,q.id,q.total_kobo) returning * into p;
 end if;
 return jsonb_build_object('reference',p.reference,'amount',p.amount_kobo,'authorization_url',p.checkout_url,'email',(select email from auth.users where id=customer));
end $$;
revoke all on function public.prepare_checkout(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_checkout(uuid,uuid) to service_role;
