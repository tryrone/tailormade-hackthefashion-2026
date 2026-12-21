-- Read-only owner library. No storage paths, generation mutation or retention extension.
create function public.preview_library_page(cursor jsonb default null, page_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); result jsonb;begin
 if uid is null or not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Active account and administrator MFA required.';end if;
 if page_limit is null or page_limit not between 1 and 100 or (cursor is not null and (jsonb_typeof(cursor)<>'object' or not cursor ?& array['time','key'] or nullif(cursor->>'key','') is null or nullif(cursor->>'time','') is null)) then raise exception 'Invalid library page.';end if;
 with available as (
  select '3d:'||j.id::text as key,j.id as source_id,'reviewed_3d'::text as kind,j.order_id,o.title,o.garment,j.created_at,null::timestamptz as expires_at
   from reference_preview_jobs j join orders o on o.id=j.order_id
   where j.customer_id=uid and o.customer_id=uid and j.status='ready' and j.asset_path is not null and j.asset_hash is not null and j.asset_manifest is not null and j.reviewed_by is not null
  union all
  select '2d:'||j.id::text,j.id,case when p.job_id is null then 'generated_2d' else 'request_2d' end,p.order_id,
   coalesce(o.title,'Visual outfit preview'),coalesce(o.garment,'shirt'),j.created_at,j.expires_at
   from automatic_image_jobs j left join request_image_previews p on p.job_id=j.id
   left join orders o on o.id=p.order_id and o.customer_id=uid
   where j.owner_id=uid and j.status='ready' and j.result_path is not null and j.expires_at>now()
   and (p.job_id is null or (p.owner_id=uid and o.id is not null and p.expires_at>now()))
 ), page as (
  select * from available where cursor is null or (created_at,key)<((cursor->>'time')::timestamptz,cursor->>'key')
  order by created_at desc,key desc limit page_limit+1
 ), visible as (select * from page order by created_at desc,key desc limit page_limit)
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(v) order by created_at desc,key desc) from visible v),'[]'::jsonb),
 'next_cursor',case when (select count(*) from page)>page_limit then (select jsonb_build_object('time',created_at,'key',key) from visible order by created_at,key limit 1) else null end) into result;
 return result;
end $$;
revoke all on function public.preview_library_page(jsonb,integer) from public,anon;
grant execute on function public.preview_library_page(jsonb,integer) to authenticated;
create index reference_preview_library_owner on public.reference_preview_jobs(customer_id,created_at desc,id desc) where status='ready';
-- Exact job lookup lets a library entry beyond an order's first page open directly.
create function public.reference_preview_detail(job_id uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare j reference_preview_jobs;begin
 if not active_account() or (is_admin_member() and not is_admin()) then raise exception 'Active account and administrator MFA required.';end if;
 select * into j from reference_preview_jobs where id=job_id;
 if not found or not can_order(j.order_id) then raise exception 'Preview unavailable.';end if;
 return to_jsonb(j)-'review_evidence'-'reviewed_by'-'claimed_at'-'customer_id'-'disclosure'-'consented_at'-'generation_token'-'lease_until'-'generation_report';
end $$;
revoke all on function public.reference_preview_detail(uuid) from public,anon;
grant execute on function public.reference_preview_detail(uuid) to authenticated;
