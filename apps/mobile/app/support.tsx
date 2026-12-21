import { TaskSection, ScreenHeading, ArtBanner } from '../src/DesignSystem';
import { ProfileHeader } from '../src/ProfileUI';
import * as Crypto from 'expo-crypto';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import type { SupportTicket, SupportMessage } from '@tailormade/core';
import { Gate } from '../src/Gate';
import { useApp, service } from '../src/state';
import { Button, Field, Heading, Notice, Page, Txt, useAction } from '../src/ui';
import { draftAccess } from '../src/drafts';
export default function Support() {
  const { data, demo, command, draftScope } = useApp(),
    params = useLocalSearchParams<{ id?: string }>();
  const { readDraft, writeDraft, registerDraftFlusher } = draftAccess(draftScope);
  const [tickets, setTickets] = useState<SupportTicket[]>([]),
    [selected, setSelected] = useState(params.id ?? ''),
    [messages, setMessages] = useState<SupportMessage[]>([]),
    [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [more, setMore] = useState(false);
  const action = useAction();
  const [hydrated, setHydrated] = useState<string | null>(null);
  const pending = useRef<{
    request_id: string;
    body: string;
    subject: string;
    ticket_id?: string;
  } | null>(null);
  const current = useRef('');

  const key = data ? `${data.profile.id}.support.${selected || 'new'}` : null;
  current.current = key ?? '';
  const draft = useRef({ body, subject });
  draft.current = { body, subject };
  useEffect(() => {
    if (!key || demo) return;
    let active = true;
    setHydrated(null);
    pending.current = null;
    void readDraft<{ body: string; subject: string; pending: typeof pending.current }>(key).then(
      (d) => {
        if (active) {
          setBody(d?.body ?? '');
          setSubject(d?.subject ?? '');
          pending.current = d?.pending ?? null;
          setHydrated(key);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [key, demo, draftScope]);
  useEffect(() => {
    if (!key || demo || hydrated !== key) return;
    const timer = setTimeout(
      () => void writeDraft(key, { ...draft.current, pending: pending.current }).catch(() => {}),
      400,
    );
    return () => clearTimeout(timer);
  }, [key, body, subject, demo, hydrated, draftScope]);
  useEffect(() => {
    if (!key || demo || hydrated !== key) return;
    return registerDraftFlusher(() =>
      writeDraft(key, { ...draft.current, pending: pending.current }),
    );
  }, [key, demo, hydrated, draftScope]);
  async function load(append = false) {
    if (!data || demo) return;
    const identity = current.current;
    const page = await service.support(
      selected || undefined,
      append ? (selected ? messages.at(-1) : tickets.at(-1)) : undefined,
    );
    if (current.current !== identity) return;
    if (!Array.isArray(page?.tickets) || !Array.isArray(page?.messages))
      throw new Error('Support requests could not be loaded. Try again shortly.');
    if (selected) {
      setMessages((previous) =>
        append
          ? [...new Map([...previous, ...page.messages].map((v) => [v.id, v])).values()]
          : page.messages,
      );
      setTickets((previous) => [
        ...new Map([...previous, ...page.tickets].map((v) => [v.id, v])).values(),
      ]);
      setMore(page.messages.length === 50);
    } else {
      setTickets((previous) =>
        append
          ? [...new Map([...previous, ...page.tickets].map((v) => [v.id, v])).values()]
          : page.tickets,
      );
      setMore(page.tickets.length === 25);
    }
  }
  useEffect(() => {
    if (!data || demo) return;
    void action.run(() => load(), '');
    const timer = setInterval(() => void load().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, [selected, demo, data?.profile.id]);
  useEffect(() => {
    setTickets([]);
    setMessages([]);
  }, [data?.profile.id]);
  const ticket = tickets.find((t) => t.id === selected);
  return (
    <Gate>
      <Page>
        <ProfileHeader title="Contact the studio" />
        {!selected && (
          <ArtBanner
            title="A little help, right here."
            detail="Tell us what you need. We’ll keep the conversation together."
          />
        )}
        {demo ? (
          <Notice>Support requests become available after you sign in.</Notice>
        ) : (
          <>
            {!!selected ? (
              <>
                <Button secondary title="All support requests" onPress={() => setSelected('')} />
                <Txt>
                  {ticket?.subject ?? 'Support conversation'} · {ticket?.status}
                </Txt>
                {[...messages].reverse().map((m) => (
                  <TaskSection
                    key={m.id}
                    tone={m.sender_id === data?.profile.id ? 'soft' : 'surface'}
                  >
                    <Txt variant="caption">
                      {m.sender_id === data?.profile.id ? 'You' : 'Support'}
                    </Txt>
                    <Txt>{m.body}</Txt>
                  </TaskSection>
                ))}
                {more && (
                  <Button
                    secondary
                    title="Older messages"
                    onPress={() => action.run(() => load(true), '')}
                  />
                )}
                <Button
                  secondary
                  title={ticket?.status === 'resolved' ? 'Reopen request' : 'Resolve request'}
                  onPress={() =>
                    action.run(async () => {
                      await command('support_status', {
                        ticket_id: selected,
                        status: ticket?.status === 'resolved' ? 'open' : 'resolved',
                      });
                      await load();
                    })
                  }
                />
              </>
            ) : (
              <>
                {tickets.map((t) => (
                  <Button
                    secondary
                    key={t.id}
                    title={`${t.subject} · ${t.status}`}
                    onPress={() => setSelected(t.id)}
                  />
                ))}
                {more && (
                  <Button
                    secondary
                    title="Older requests"
                    onPress={() => action.run(() => load(true), '')}
                  />
                )}
                <Field
                  label="Subject"
                  editable={hydrated === key && !pending.current}
                  value={subject}
                  onChangeText={setSubject}
                />
              </>
            )}
            <Field
              label={selected ? 'Reply' : 'How can we help?'}
              editable={hydrated === key && !pending.current}
              value={body}
              onChangeText={setBody}
              multiline
            />
            <Button
              disabled={hydrated !== key}
              title={
                pending.current
                  ? 'Retry pending message'
                  : selected
                    ? 'Send reply'
                    : 'Send support request'
              }
              onPress={() =>
                action.run(
                  async () => {
                    if (
                      !pending.current &&
                      (body.trim().length < 1 ||
                        body.length > 4000 ||
                        (!selected && (subject.trim().length < 3 || subject.length > 120)))
                    )
                      throw new Error(
                        'Enter a subject of 3–120 characters and a message of 1–4000 characters.',
                      );
                    if (!pending.current)
                      pending.current = {
                        request_id: Crypto.randomUUID(),
                        body,
                        subject,
                        ...(selected ? { ticket_id: selected } : {}),
                      };
                    if (key) await writeDraft(key, { ...draft.current, pending: pending.current });
                    let result: { id: string };
                    try {
                      result = (await command(
                        pending.current.ticket_id ? 'support_reply' : 'support_create',
                        pending.current,
                      )) as { id: string };
                    } catch (error) {
                      const code =
                        typeof error === 'object' && error && 'code' in error
                          ? String(error.code)
                          : '';
                      if (code === 'P0001' || code.startsWith('22') || code.startsWith('23')) {
                        pending.current = null;
                        if (key) await writeDraft(key, { ...draft.current, pending: null });
                      }
                      throw error;
                    }
                    pending.current = null;
                    setBody('');
                    if (key) await writeDraft(key, null);
                    setSelected(result.id);
                    if (selected) await load();
                  },
                  'Message sent.',
                  selected ? 'Sending your reply…' : 'Sending your support request…',
                )
              }
            />
          </>
        )}
        {!!action.message && (
          <Notice error={action.failed} tone="success">
            {action.message}
          </Notice>
        )}
      </Page>
    </Gate>
  );
}
