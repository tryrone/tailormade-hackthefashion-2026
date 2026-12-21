alter table public.push_outbox
  add column expo_ticket_id text,
  add column receipt_checked_at timestamptz;

create index push_outbox_receipts_due on public.push_outbox (next_attempt)
  where status = 'sent' and expo_ticket_id is not null and receipt_checked_at is null;

-- A delayed receipt must not retire a token that has since registered again.
create function public.touch_push_registration() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.created_at := clock_timestamp();
  return new;
end;
$$;
revoke execute on function public.touch_push_registration() from public;
create trigger touch_push_registration before update on public.push_tokens
  for each row execute function public.touch_push_registration();
