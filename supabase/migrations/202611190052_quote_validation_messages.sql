-- Keep the existing command chain and quote rules. Report the input that rejected the quote.
do $$
declare
  target regprocedure := 'public.command_pilot(text,jsonb)'::regprocedure;
  definition text := pg_get_functiondef(target);
  updated text;
begin
  updated := replace(definition,
    $old$if o.status not in ('assigned','quoted') or not valid_spec(payload->'spec') then raise exception 'Quote needs complete future specification and an assigned order.';end if;$old$,
    $new$if o.status not in ('assigned','quoted') then
    raise exception 'Refresh the job. A price can only be sent for an assigned job awaiting a quote or quote review.';
  end if;
  if not valid_spec(payload->'spec') then
    if length(trim(coalesce(payload->'spec'->>'details','')))=0 then
      raise exception 'Fill in Key details and differences from reference, then check your price again.';
    end if;
    if exists (
      select 1 from unnest(array['fabric','colour','cut','fit']) as required(field)
      where length(trim(coalesce(payload->'spec'->>required.field,'')))=0
    ) then
      raise exception 'Enter the fabric, colour, cut and agreed fit before sending your price.';
    end if;
    raise exception 'Check the production completion and delivery window dates. Choose today or later for production and a delivery window that follows it.';
  end if;$new$);
  if updated=definition then raise exception 'Expected quote validation guard missing'; end if;
  execute updated;
end $$;
