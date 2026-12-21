import React, { useEffect, useState } from 'react';
import type { SupportTicket, SupportMessage, api } from '@tailormade/core';
export function SupportPanel({
  service,
  command,
  demo,
}: {
  service: ReturnType<typeof api>;
  command: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  demo: boolean;
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]),
    [messages, setMessages] = useState<SupportMessage[]>([]),
    [selected, setSelected] = useState(''),
    [body, setBody] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [more, setMore] = useState(false);
  async function load(append = false) {
    if (demo) return;
    const page = await service.support(
      selected || undefined,
      append ? (selected ? messages.at(-1) : tickets.at(-1)) : undefined,
    );
    if (selected) {
      setMessages((v) =>
        append
          ? [...new Map([...v, ...page.messages].map((m) => [m.id, m])).values()]
          : page.messages,
      );
      setTickets((v) => [...new Map([...v, ...page.tickets].map((t) => [t.id, t])).values()]);
      setMore(page.messages.length === 50);
    } else {
      setTickets((v) =>
        append
          ? [...new Map([...v, ...page.tickets].map((t) => [t.id, t])).values()]
          : page.tickets,
      );
      setMore(page.tickets.length === 25);
    }
  }
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch {
      setError('Support action failed. Check connectivity and administrator MFA.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(() => load());
    if (demo) return;
    const timer = setInterval(() => void load().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, [selected, demo]);
  const ticket = tickets.find((t) => t.id === selected);
  return (
    <article className="panel">
      <h2>Customer support</h2>
      {demo ? (
        <p>Sign in with administrator MFA to manage support.</p>
      ) : (
        <>
          {selected ? (
            <>
              <button onClick={() => setSelected('')}>All tickets</button>
              <h3>{ticket?.subject}</h3>
              <p>{ticket?.status}</p>
              {[...messages].reverse().map((m) => (
                <div className="list-row" key={m.id}>
                  <p>
                    {m.sender_id === ticket?.user_id ? 'Customer' : 'Operator'}: {m.body}
                  </p>
                </div>
              ))}
              <label className="field">
                Reply
                <textarea value={body} onChange={(e) => setBody(e.target.value)} />
              </label>
              <button
                disabled={busy || !body.trim()}
                onClick={() =>
                  void run(async () => {
                    await command('support_reply', { ticket_id: selected, body });
                    setBody('');
                    await load();
                  })
                }
              >
                Send reply
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await command('support_status', {
                      ticket_id: selected,
                      status: ticket?.status === 'resolved' ? 'open' : 'resolved',
                    });
                    await load();
                  })
                }
              >
                {ticket?.status === 'resolved' ? 'Reopen' : 'Resolve'}
              </button>
            </>
          ) : (
            tickets.map((t) => (
              <div className="list-row" key={t.id}>
                <span>
                  {t.subject} · {t.status}
                </span>
                <button onClick={() => setSelected(t.id)}>Open conversation</button>
              </div>
            ))
          )}
          {more && (
            <button disabled={busy} onClick={() => void run(() => load(true))}>
              Load older {selected ? 'messages' : 'requests'}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
