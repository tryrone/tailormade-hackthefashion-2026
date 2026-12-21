-- Existing transactions retain their provider. New checkouts explicitly choose a provider.
alter table public.payments add column provider text not null default 'paystack' check(provider in ('paystack','bachs','korapay'));
alter table public.payments add column provider_account text;
alter table public.payments add column checkout_id text;
alter table public.payments add column charge_id text;
alter table public.payments add column session_expires_at timestamptz;
alter table public.payments add column reconciled_at timestamptz;
create unique index payment_checkout_identity on public.payments(provider,checkout_id) where checkout_id is not null;
create unique index payment_charge_identity on public.payments(provider,charge_id) where charge_id is not null;
create table public.payment_webhook_receipts(provider text not null,event_id text not null,reference text not null references payments,created_at timestamptz not null default now(),primary key(provider,event_id));
alter table public.payment_webhook_receipts enable row level security;
revoke all on public.payment_webhook_receipts from public,anon,authenticated;
grant all on public.payment_webhook_receipts to service_role;
create function public.prepare_provider_checkout(customer uuid,oid uuid,chosen_provider text,account_id text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders;q quotes;p payments;begin
 perform pg_advisory_xact_lock(710210005);
 select * into o from orders where id=oid for update;
 if chosen_provider not in ('bachs','korapay') or length(trim(coalesce(account_id,'')))<2 then raise exception 'Configure a supported payment provider account.';end if;
 if o.customer_id is distinct from customer or o.status<>'awaiting_payment' or o.reservation_expires_at<=now() then raise exception 'Order or reservation not available for payment.';end if;
 if not pilot_open() then raise exception 'Paid ordering is paused until pilot checks are complete.';end if;
 select * into q from quotes where id=o.quote_id;
 if q.status<>'approved' or not valid_spec(q.spec) or exists(select 1 from payments where order_id=oid and status='paid') then raise exception 'Approve an unpaid current quote first.';end if;
 select * into p from payments where order_id=oid and status='initialized' order by created_at desc limit 1;
 if p.reference is not null and (p.provider<>chosen_provider or p.provider_account is distinct from account_id or p.quote_id<>o.quote_id) then raise exception 'Reconcile the existing payment attempt before changing provider or quote.';end if;
 if p.reference is null then
  insert into payments(reference,order_id,quote_id,amount_kobo,provider,provider_account) values('tm_'||replace(gen_random_uuid()::text,'-',''),oid,q.id,q.total_kobo,chosen_provider,account_id) returning * into p;
 end if;
 return to_jsonb(p)||jsonb_build_object('email',(select email from auth.users where id=customer),'amount',p.amount_kobo,'authorization_url',p.checkout_url,'reservation_expires_at',o.reservation_expires_at);
end$$;
revoke all on function public.prepare_provider_checkout(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.prepare_provider_checkout(uuid,uuid,text,text) to service_role;
-- A replacement is allowed only after independently checking a terminal unpaid provider session.
create function public.close_payment_attempt(ref text,expected_provider text,expected_checkout text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(710210005);
 update payments set status='failed',reconciled_at=now() where reference=ref and provider=expected_provider and checkout_id=expected_checkout and status='initialized';
end$$;
revoke all on function public.close_payment_attempt(text,text,text) from public,anon,authenticated;
grant execute on function public.close_payment_attempt(text,text,text) to service_role;
-- Keep the historical Paystack endpoint from settling a different provider's reference.
alter function public.settle_payment(text,bigint,text,bigint) rename to settle_payment_verified;
revoke all on function public.settle_payment_verified(text,bigint,text,bigint) from public,anon,authenticated,service_role;
create function public.settle_payment(ref text,verified_amount bigint,verified_currency text,verified_fees bigint default 0) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from payments where reference=ref and provider='paystack') then raise exception 'Legacy provider mismatch.';end if;
 perform settle_payment_verified(ref,verified_amount,verified_currency,verified_fees);
end$$;
revoke all on function public.settle_payment(text,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.settle_payment(text,bigint,text,bigint) to service_role;
create function public.settle_provider_payment(ref text,expected_provider text,expected_account text,session_id text,payment_id text,verified_amount bigint,verified_currency text,verified_fees bigint,event_id text default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare p payments;begin
 perform pg_advisory_xact_lock(710210005);
 select * into p from payments where reference=ref for update;
 if p.reference is null or p.provider<>expected_provider or p.provider_account is distinct from expected_account or (p.checkout_id is not null and p.checkout_id is distinct from session_id) or (p.charge_id is not null and p.charge_id is distinct from payment_id) or length(coalesce(payment_id,''))=0 then raise exception 'Payment identity mismatch.';end if;
 if verified_amount<>p.amount_kobo or verified_currency<>'NGN' then raise exception 'Payment amount or currency mismatch.';end if;
 if event_id is not null then
  insert into payment_webhook_receipts(provider,event_id,reference) values(expected_provider,event_id,ref) on conflict do nothing;
  if not found then return;end if;
 end if;
 update payments set checkout_id=session_id,charge_id=payment_id,reconciled_at=now() where reference=ref;
 perform settle_payment_verified(ref,verified_amount,verified_currency,verified_fees);
end$$;
revoke all on function public.settle_provider_payment(text,text,text,text,text,bigint,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_provider_payment(text,text,text,text,text,bigint,text,bigint,text) to service_role;
