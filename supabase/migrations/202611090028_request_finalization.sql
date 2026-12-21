-- Draft-v1 requests are private records, not operational orders. Legacy request remains unchanged.
create table public.request_drafts (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles,
 request_id uuid not null, payload jsonb not null, measurement jsonb not null, customer_context jsonb not null,
 reference_id uuid, reference_path text unique, finalized_at timestamptz, abandoned_at timestamptz,
 created_at timestamptz not null default clock_timestamp(), unique(customer_id,request_id),
 check ((reference_id is null) = (reference_path is null)),
 check (finalized_at is null or (reference_id is not null and abandoned_at is null))
);
alter table public.request_drafts enable row level security;
-- No table grants or staff policy. Recovery is owner-only through command.
revoke all on public.request_drafts from public,anon,authenticated;
alter table public.orders add column request_reference_id uuid references public.attachments(id) on delete set null;
alter table public.orders add column request_finalized_at timestamptz;
alter table public.orders add column request_measurement_version_id uuid references public.measurement_versions(id) on delete set null;
create function public.freeze_finalized_request_pins() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if old.request_finalized_at is not null and (
  new.request_reference_id is distinct from old.request_reference_id
  or new.request_measurement_version_id is distinct from old.request_measurement_version_id
  or new.request_finalized_at is distinct from old.request_finalized_at) then
  if not (exists(select 1 from profiles where id=old.customer_id and disabled_at is not null)
   and new.request_finalized_at is not distinct from old.request_finalized_at
   and (new.request_reference_id is null or new.request_reference_id is not distinct from old.request_reference_id)
   and (new.request_measurement_version_id is null or new.request_measurement_version_id is not distinct from old.request_measurement_version_id)) then
   raise exception 'Finalized request inputs are immutable.';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.freeze_finalized_request_pins() from public,anon,authenticated;
create trigger freeze_finalized_request_pins before update on public.orders for each row execute function public.freeze_finalized_request_pins();

create function public.owns_request_draft(oid uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select active_account() and (not is_admin_member() or is_admin())
 and exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) and exists(
  select 1 from request_drafts where id=oid and customer_id=auth.uid() and finalized_at is null and abandoned_at is null)
$$;
create function public.pinned_request_reference(path text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from request_drafts where reference_path=path and customer_id=auth.uid())
$$;
revoke all on function public.owns_request_draft(uuid),public.pinned_request_reference(text) from public,anon;
grant execute on function public.owns_request_draft(uuid),public.pinned_request_reference(text) to authenticated;
-- Retry downloads stay owner-only; draft images cannot be read by Studio or a maker.
create policy request_draft_image_read on storage.objects for select to authenticated
 using(bucket_id='order-images' and owner_id=auth.uid()::text and public.owns_request_draft((storage.foldername(name))[1]::uuid));
create policy request_draft_image_upload on storage.objects for insert to authenticated
 with check(bucket_id='order-images' and owner_id=auth.uid()::text and public.owns_request_draft((storage.foldername(name))[1]::uuid));
alter policy orphan_image_delete on storage.objects using(
 bucket_id='order-images' and owner_id=auth.uid()::text and not public.pinned_request_reference(name)
 and not exists(select 1 from public.attachments where path=name));

alter function public.command(text,jsonb) rename to command_before_request_finalization;
do $$ begin
 execute replace(pg_get_functiondef('public.command_before_request_finalization(text,jsonb)'::regprocedure),
  'command.payload','command_before_request_finalization.payload');
end $$;
revoke all on function public.command_before_request_finalization(text,jsonb) from public,anon,authenticated;

create function public.command(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_variable
declare uid uuid:=auth.uid(); p profiles; m measurement_versions; d jsonb:=payload->'delivery_details';
 rid uuid; oid uuid; newid uuid; draft request_drafts; delivery_text text; expected jsonb; k text; title text; expected_path text;
begin
 -- Keep every old command and its receipt semantics, except attach addressed to a draft.
 oid:=nullif(payload->>'order_id','')::uuid;
 if action not in ('request_draft','request_status','request_finalize','request_abandon')
  and not (action='attach' and exists(select 1 from request_drafts where id=oid and (finalized_at is null or reference_path=payload->>'path'))) then
  -- Serialize cross-protocol key reuse with creation, not just the existence check.
  perform 1 from profiles where id=uid for update;
  if exists(select 1 from request_drafts where customer_id=uid and request_id=nullif(payload->>'request_id','')::uuid) then
   raise exception 'Request ID was already used for different input.';
  end if;
  return command_before_request_finalization(action,payload);
 end if;
 if uid is null or not active_account() or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then
  raise exception 'Verify your email before continuing.';
 end if;
 if is_admin_member() and not is_admin() then raise exception 'Admin MFA required.';end if;
 -- Same lock order as legacy snapshots and deletion: profile, receipt, draft.
 select * into p from profiles where id=uid and disabled_at is null for update;
 if not found then raise exception 'Account disabled. Local drafts must be removed.';end if;
 if action='request_draft' then
  rid:=nullif(payload->>'request_id','')::uuid;
  if rid is null then raise exception 'Request recovery ID required.';end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||rid::text,0));
  select * into draft from request_drafts where customer_id=uid and request_id=rid for update;
  if found then
   if draft.payload is distinct from payload-'request_id' then raise exception 'Request ID was already used for different input.';end if;
  else
   if exists(select 1 from command_receipts where user_id=uid and request_id=rid) then raise exception 'Request ID was already used for different input.';end if;
  if coalesce((payload->>'confirmed')::boolean,false) is not true then raise exception 'Confirm your current measurements.';end if;
  if length(trim(p.name))<2 then raise exception 'Complete your full name in Personal details.';end if;
  if p.gender not in ('male','female') or p.body_form not in ('masculine','feminine') then raise exception 'Save your body model in Personal details.';end if;
  select * into m from measurement_versions where user_id=uid order by confirmed_at desc,id desc limit 1;
  if m.id is distinct from nullif(payload->>'measurement_version_id','')::uuid then raise exception 'Your measurements changed. Review them before sending.';end if;
  if m.id is null or jsonb_typeof(m.values_cm->'height') is distinct from 'number' then
   raise exception 'Save your height and all required outfit measurements before sending your request.';
  end if;
  if (m.values_cm->>'height')::numeric<=0 or (m.values_cm->>'height')::numeric>230 then raise exception 'Enter a valid height in centimetres.';end if;
  if m.body_form<>p.body_form then raise exception 'Confirm measurements for your saved body model.';end if;
  if jsonb_typeof(d) is distinct from 'object' then raise exception 'Complete delivery details, including recipient and phone number.';end if;
  if length(trim(coalesce(d->>'recipient',''))) not between 2 and 120
   or length(trim(coalesce(d->>'street',''))) not between 5 and 300
   or length(trim(coalesce(d->>'city',''))) not between 2 and 120
   or length(trim(coalesce(d->>'label',''))) not between 1 and 40
   or length(coalesce(d->>'phone',''))>30
   or regexp_replace(coalesce(d->>'phone',''),'[[:space:]()+.\-]','','g') !~ '^[0-9]{7,15}$'
   or length(coalesce(d->>'unit',''))>120 or length(coalesce(d->>'landmark',''))>200
   or length(coalesce(d->>'instructions',''))>500 then
   raise exception 'Complete a valid delivery recipient, phone, street and city.';
  end if;
  delivery_text:=concat_ws(E'\n',trim(d->>'recipient')||', '||trim(d->>'phone'),
   concat_ws(', ',nullif(trim(d->>'unit'),''),trim(d->>'street'),trim(d->>'city')),
   case when nullif(trim(d->>'landmark'),'') is not null then 'Landmark: '||trim(d->>'landmark') end,
   case when nullif(trim(d->>'instructions'),'') is not null then 'Instructions: '||trim(d->>'instructions') end);
  if payload->>'address' is distinct from delivery_text then raise exception 'Review your delivery address again.';end if;

   if required_measurements(payload->>'garment') is null then raise exception 'Save the required measurements.';end if;
   foreach k in array required_measurements(payload->>'garment') loop
    if not(m.values_cm ? k) then raise exception 'Missing measurement: %',k;end if;
   end loop;
   if payload->>'desired_date' is null or (payload->>'desired_date')::date<(now() at time zone 'Africa/Lagos')::date then raise exception 'Enter a future date and full delivery address.';end if;
   title:=coalesce(nullif(trim(payload->>'title'),''),case payload->>'garment' when 'shirt' then 'Shirt' when 'trousers' then 'Trousers' when 'matching_set' then 'Matching set' else 'Outfit' end);
   if length(title) not between 3 and 120 or not coalesce(payload->>'fit' in ('fitted','regular','relaxed','oversized'),false)
    or coalesce((payload->>'budget_kobo')::bigint,0)<=0 then raise exception 'Check the outfit, fit and positive budget.';end if;
   if not valid_place(payload->'delivery_location') then raise exception 'Invalid delivery location.';end if;
   if payload ? 'outfit_preview' then
    select jsonb_object_agg(key,value) into expected from jsonb_each(m.values_cm) where key='height' or key=any(required_measurements(payload->>'garment'));
    if not coalesce(valid_outfit_preview(payload->'outfit_preview'),false)
     or payload->'outfit_preview'->'measurements' is distinct from expected
     or payload->'outfit_preview'->>'form' is distinct from (case p.gender when 'female' then 'feminine' else 'masculine' end)
     or payload->'outfit_preview'->>'garment' is distinct from payload->>'garment'
     or payload->'outfit_preview'->>'fit' is distinct from payload->>'fit' then raise exception 'Preview changed. Refresh measurements and preview again.';end if;
   end if;
   if not coalesce(payload->>'reference_sha256' ~ '^[a-f0-9]{64}$',false)
    or nullif(payload->>'reference_upload_id','')::uuid is null
    or not coalesce(payload->>'reference_content_type' in ('image/jpeg','image/png','image/webp'),false) then
    raise exception 'Choose a valid outfit photo before sending.';
   end if;
   insert into request_drafts(customer_id,request_id,payload,measurement,customer_context)
   values(uid,rid,payload-'request_id',jsonb_build_object('values_cm',m.values_cm,'source',m.source,'body_form',m.body_form,'source_id',m.id),
    jsonb_build_object('gender',p.gender,'body_form',p.body_form,'guide_version','procedural-v1','name',p.name)) returning * into draft;
  end if;
 else
  if action in ('request_status','request_abandon') and oid is null and payload ? 'draft_request_id' then
   select * into draft from request_drafts where request_id=(payload->>'draft_request_id')::uuid and customer_id=uid for update;
   if not found then
    if action='request_abandon' then
     insert into command_receipts(user_id,request_id,action,payload,result)
     values(uid,(payload->>'draft_request_id')::uuid,'request_abandon',payload-'request_id','{"state":"missing"}') on conflict do nothing;
    end if;
    return jsonb_build_object('state','missing');
   end if;
   oid:=draft.id;
  end if;
  select * into draft from request_drafts where id=oid and customer_id=uid for update;
  if not found then raise exception 'Request unavailable.';end if;
  if action='request_abandon' then
   if draft.finalized_at is not null then raise exception 'This request was already sent. Open it instead of editing the draft.';end if;
   update request_drafts set abandoned_at=coalesce(abandoned_at,clock_timestamp()) where id=draft.id returning * into draft;
  elsif action in ('attach','request_finalize') and draft.abandoned_at is not null then
   raise exception 'This draft was replaced. Review and send a new request.';
  elsif action='attach' then
   expected_path:=draft.id::text||'/'||(draft.payload->>'reference_upload_id')||case draft.payload->>'reference_content_type' when 'image/png' then '.png' when 'image/webp' then '.webp' else '.jpg' end;
   if payload->>'kind' is distinct from 'reference' or payload->>'path' is distinct from expected_path
    or nullif(payload->>'request_id','')::uuid is distinct from (draft.payload->>'reference_upload_id')::uuid then raise exception 'Use the original request photo.';end if;
   if draft.reference_path is not null and draft.reference_path is distinct from payload->>'path' then raise exception 'The request reference is already fixed.';end if;
   perform 1 from storage.objects where bucket_id='order-images' and name=expected_path and owner_id=uid::text for share;
   if not found then raise exception 'Upload unavailable.';end if;
   if draft.reference_id is null then
    update request_drafts set reference_id=gen_random_uuid(),reference_path=expected_path where id=draft.id returning * into draft;
   end if;
  elsif action='request_finalize' and draft.finalized_at is null then
   if (draft.payload->>'desired_date')::date<(now() at time zone 'Africa/Lagos')::date then raise exception 'Your preferred date has passed. Edit this draft and choose a new date.';end if;
   if draft.reference_id is null then raise exception 'Upload the request photo before sending.';end if;
   perform 1 from storage.objects where bucket_id='order-images' and name=draft.reference_path and owner_id=uid::text for share;
   if not found then raise exception 'The saved photo is unavailable. Upload the original photo again.';end if;
   -- Publish the exact frozen details, not whatever profile or measurements exist on retry.
   d:=draft.payload;
   title:=coalesce(nullif(trim(d->>'title'),''),case d->>'garment' when 'shirt' then 'Shirt' when 'trousers' then 'Trousers' when 'matching_set' then 'Matching set' else 'Outfit' end);
   insert into measurement_versions(user_id,values_cm,source,body_form)
    values(uid,draft.measurement->'values_cm',draft.measurement->>'source',draft.measurement->>'body_form') returning id into newid;
   insert into orders(id,customer_id,garment,title,brief,fit,preferences,budget_kobo,desired_date,address,
    delivery_location,measurement_version_id,measurement_snapshot,customer_context,outfit_preview,request_measurement_version_id)
   values(draft.id,uid,d->>'garment',title,coalesce(d->>'brief',''),d->>'fit',coalesce(d->>'preferences',''),(d->>'budget_kobo')::bigint,(d->>'desired_date')::date,d->>'address',
    d->'delivery_location',newid,(select jsonb_object_agg(key,value) from jsonb_each(draft.measurement->'values_cm') where key=any(required_measurements(d->>'garment'))),draft.customer_context,d->'outfit_preview',newid);
   insert into attachments(id,order_id,path,kind,uploader_id) values(draft.reference_id,draft.id,draft.reference_path,'reference',uid);
   update orders set request_reference_id=draft.reference_id,request_finalized_at=clock_timestamp() where id=draft.id;
   update request_drafts set finalized_at=(select request_finalized_at from orders where id=draft.id) where id=draft.id returning * into draft;
   insert into events(order_id,kind,actor_id) values(draft.id,'requested',uid);
   perform notify_order(draft.id,'New outfit request received.');
  end if;
 end if;
 return jsonb_build_object('id',draft.id,'state',case when draft.abandoned_at is not null then 'abandoned' when draft.finalized_at is null then 'draft' else 'finalized' end,
  'reference_id',draft.reference_id,'reference_path',draft.reference_path);
end $$;
revoke all on function public.command(text,jsonb) from public,anon;
grant execute on function public.command(text,jsonb) to authenticated;

-- Drafts and their private snapshots follow verified account erasure.
-- Its storage inventory already includes every order-images object owned by the account.
alter function public.complete_deletion_data(uuid) rename to complete_deletion_before_request_drafts;
revoke all on function public.complete_deletion_before_request_drafts(uuid) from public,anon,authenticated,service_role;
create function public.complete_deletion_data(job_id uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare target uuid;
begin
 select user_id into target from deletion_jobs where id=job_id and status='running' for update;
 if target is null then raise exception 'Running deletion job required.';end if;
 perform complete_deletion_before_request_drafts(job_id);
 delete from request_drafts where customer_id=target;
end $$;
revoke all on function public.complete_deletion_data(uuid) from public,anon,authenticated;
grant execute on function public.complete_deletion_data(uuid) to service_role;
