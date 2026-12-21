-- Keep the existing command chain, MFA, receipts, and order revision checks.
do $$
declare
  target regprocedure;
  definition text;
  updated text;
begin
  target := 'public.command_pilot(text,jsonb)'::regprocedure;
  definition := pg_get_functiondef(target);
  updated := replace(definition,
    'where id=(payload->>''user_id'')::uuid and maker_status<>''none'';',
    $patch$where id=(payload->>'user_id')::uuid and disabled_at is null
      and (maker_status='pending' or (maker_status='approved' and payload->>'status'='approved'));
    if not found then raise exception 'Choose an active pending tailor. Use onboarding to reopen a rejected application.';end if;$patch$);
  if updated=definition then raise exception 'Expected maker review transition missing';end if;
  execute updated;

  target := 'public.command_workroom(text,jsonb)'::regprocedure;
  definition := pg_get_functiondef(target);
  updated := replace(definition,
    $old$if not exists(select 1 from profiles where id=(payload->>'tailor_id')::uuid and maker_status='approved') then raise exception 'Choose an approved maker.';end if;$old$,
    $patch$perform 1 from profiles where id=(payload->>'tailor_id')::uuid and maker_status='approved' and disabled_at is null for share;
   if not found then raise exception 'Choose an active approved maker.';end if;$patch$);
  if updated=definition then raise exception 'Expected assignment eligibility check missing';end if;
  definition := updated;
  updated := replace(definition,
    'where id=target and maker_status=''approved''',
    'where id=target and maker_status=''approved'' and disabled_at is null');
  if updated=definition then raise exception 'Expected maker settings eligibility check missing';end if;
  execute updated;

  target := 'public.command_service_pilot(text,jsonb)'::regprocedure;
  definition := pg_get_functiondef(target);
  updated := replace(definition,
    'where id=target and maker_status in (''none'',''rejected'')',
    'where id=target and maker_status in (''none'',''rejected'') and disabled_at is null');
  if updated=definition then raise exception 'Expected onboarding transition missing';end if;
  execute updated;
end $$;
