create function public.workspace_page(page_before timestamptz default null, page_before_id uuid default null, page_size integer default 25, detail_id uuid default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; uid uuid:=auth.uid(); a boolean:=is_admin(); maker boolean; scope uuid[]; begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not a then raise exception 'Admin MFA required.';end if;
 select array_agg(id) into scope from (select id from orders where can_order(id) and (detail_id is null or id=detail_id) and (page_before is null or (created_at,id)<(page_before,coalesce(page_before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))) order by created_at desc,id desc limit least(greatest(page_size,1),100)) bounded;
 select maker_status='approved' into maker from profiles where id=uid;
 select jsonb_build_object(
 'profile',(select to_jsonb(p) from profiles p where id=uid),'role',case when a then 'admin' when maker then 'tailor' else 'customer' end,
 'measurement',(select to_jsonb(m) from measurement_versions m where user_id=uid order by confirmed_at desc,id desc limit 1),
 'orders',coalesce((select jsonb_agg(case when a or o.customer_id=uid then to_jsonb(o) else to_jsonb(o)-'address'-'measurement_version_id' end order by o.created_at desc,o.id desc) from orders o where o.id=any(scope) and can_order(o.id)),'[]'),
 'quotes',coalesce((select jsonb_agg(case when maker and not a and o.customer_id<>uid then to_jsonb(q)-'service_kobo'-'total_kobo' else to_jsonb(q) end order by version desc) from quotes q join orders o on o.id=q.order_id where o.id=any(scope) and can_order(o.id) and (q.published_at is not null or a or o.tailor_id=uid)),'[]'),
 'messages',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from messages m where m.order_id=any(scope) and can_order(m.order_id)),'[]'),
 'attachments',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from attachments m where m.order_id=any(scope) and can_order(m.order_id)),'[]'),
 'changes',coalesce((select jsonb_agg(to_jsonb(m)) from order_changes m where m.order_id=any(scope) and can_order(m.order_id)),'[]'),
 'issues',coalesce((select jsonb_agg(to_jsonb(m)) from issues m where m.order_id=any(scope) and can_order(m.order_id)),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(m) order by created_at) from events m where a and m.order_id=any(scope)),'[]'),
 'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by created_at desc) from (select * from notifications where user_id=uid order by created_at desc limit 100)n),'[]'),
 'pilot',case when a then (select to_jsonb(s) from pilot_settings s where id) else null end,
 'makers',case when a then coalesce((select jsonb_agg(to_jsonb(p)) from profiles p where maker_status<>'none'),'[]') else '[]' end,
 'deletions',coalesce((select jsonb_agg(to_jsonb(d)) from deletion_requests d where a or user_id=uid),'[]'),
 'metrics',case when a then jsonb_build_object(
  'requests',(select count(*) from orders),'quoted',(select count(distinct order_id) from quotes where published_at is not null),
  'paid',(select count(*) from payments where status='paid'),'delivered',(select count(*) from orders where delivered_at is not null),
  'issues',(select count(*) from issues),'service_kobo',(select coalesce(sum(q.service_kobo),0) from quotes q join orders o on o.quote_id=q.id where exists(select 1 from payments p where p.order_id=o.id and p.status='paid')),
  'on_time',(select count(*) from orders where delivered_at::date <= (approved_spec->>'delivery_end')::date),
  'operator_minutes',(select coalesce(sum((detail->>'minutes')::numeric),0) from events where kind='operator_time'),
  'satisfaction_total',(select coalesce(sum((detail->>'rating')::numeric),0) from events where kind='feedback'),
  'feedback_count',(select count(*) from events where kind='feedback'),
  'repeat_intent',(select count(*) from events where kind='feedback' and detail->>'repeat'='true'),
  'alterations',(select count(*) from events where kind='resolution' and detail->>'outcome'='alteration'),
  'remakes',(select count(*) from events where kind='resolution' and detail->>'outcome'='remake'),
  'support_cost_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='support_cost'),
  'payment_fees_kobo',(select coalesce(sum((detail->>'fees_kobo')::bigint),0) from events where kind='payment'),
  'refunds_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='refund'),
  'collected_kobo',(select coalesce(sum(amount_kobo),0) from payments where status='paid'),
  'maker_payouts_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind in ('maker_advance','maker_balance')),
  'actual_delivery_kobo',(select coalesce(sum((detail->>'amount_kobo')::bigint),0) from events where kind='delivery_cost')
 ) else '{}' end) into result;
 result:=result||jsonb_build_object(
 'maker_inspector',case when maker then (select inspector from pilot_settings where id) else null end,
 'maker_settings',coalesce((select jsonb_agg(to_jsonb(ms)) from maker_settings ms where ms.user_id=uid or a),'[]'::jsonb),
 'maker_requests',coalesce((select jsonb_agg(to_jsonb(mr)) from (select * from maker_requests where maker_id=uid or a order by created_at desc limit 100) mr),'[]'::jsonb),
 'maker_payments',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'order_id',e.order_id,'amount_kobo',(e.detail->>'amount_kobo')::bigint,'materials_kobo',(e.detail->>'materials_kobo')::bigint,'making_kobo',(e.detail->>'making_kobo')::bigint,'reference',e.detail->>'reference','created_at',e.created_at) order by e.created_at desc) from events e join orders o on o.id=e.order_id where e.order_id=any(scope) and e.kind in ('maker_advance','maker_balance') and (a or (maker and o.tailor_id=uid and coalesce(e.detail->>'maker_id',uid::text)=uid::text))),'[]'::jsonb));
 if maker and not a then
  result:=result||jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'order_id',e.order_id,'kind',e.kind,'created_at',e.created_at,'detail',case when e.kind='inspect' then jsonb_build_object('passed',e.detail->'passed','notes',e.detail->'notes') else '{}'::jsonb end) order by e.created_at) from events e join orders o on o.id=e.order_id where o.id=any(scope) and o.tailor_id=uid and e.kind in ('accept','start','finish','inspect','dispatch','delivered','assign')),'[]'::jsonb));
 end if;
 return result;
end $$;

revoke all on function public.workspace_page(timestamptz,uuid,integer,uuid) from public,anon;
grant execute on function public.workspace_page(timestamptz,uuid,integer,uuid) to authenticated;
create function public.account_bootstrap() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.';end if;
 if is_admin_member() and not is_admin() then raise exception 'Admin MFA required.';end if;
 return jsonb_build_object('profile',(select to_jsonb(p) from profiles p where id=auth.uid()),'admin',is_admin(),'tailor',exists(select 1 from profiles where id=auth.uid() and maker_status='approved'));
end$$;
revoke all on function public.account_bootstrap() from public,anon;
grant execute on function public.account_bootstrap() to authenticated;
create function public.notification_page(before_time timestamptz default null,before_id uuid default null) returns setof notifications language sql stable security definer set search_path=public,pg_temp as $$
 select * from notifications where user_id=auth.uid() and exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) and (not is_admin_member() or is_admin()) and (before_time is null or (created_at,id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))) order by created_at desc,id desc limit 50
$$;
revoke all on function public.notification_page(timestamptz,uuid) from public,anon;
grant execute on function public.notification_page(timestamptz,uuid) to authenticated;

-- Retire the unbounded public read path; private legacy functions are retained for migration compatibility.
alter function public.workspace() rename to workspace_legacy;
revoke all on function public.workspace_legacy() from public,anon,authenticated;
create function public.workspace() returns jsonb language sql security definer set search_path=public,pg_temp as $$select workspace_page()$$;
revoke all on function public.workspace() from public,anon;
grant execute on function public.workspace() to authenticated;

-- Quote pricing is exposed only through the role-redacted RPC projection.
revoke select on public.quotes from authenticated;
