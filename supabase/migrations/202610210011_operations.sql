create function public.operations_health() returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select jsonb_build_object(
 'push_failures',(select count(*) from push_outbox p join notifications n on n.id=p.notification_id where p.status='failed' or (p.status in ('pending','sending') and n.created_at<now()-interval '15 minutes')),
 'email_failures',(select count(*) from email_outbox e join notifications n on n.id=e.notification_id where e.status='failed' or (e.status in ('pending','sending') and n.created_at<now()-interval '15 minutes')),
 'deletion_failures',(select count(*) from deletion_jobs where status='failed' or (status in ('pending','running') and created_at<now()-interval '30 minutes')),
 'unreconciled_payments',(select count(*) from payments where status='initialized' and created_at<now()-interval '2 hours'),
 'late_payments',(select count(*) from events e join orders o on o.id=e.order_id where e.kind='refund_review' and e.detail->>'reason' like 'Late or additional payment%' and o.status='refund_pending'),
 'paid_ordering_enabled',(select enabled from pilot_settings where id))
$$;
revoke all on function public.operations_health() from public,anon,authenticated;
grant execute on function public.operations_health() to service_role;
