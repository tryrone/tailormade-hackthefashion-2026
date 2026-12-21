import React, { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  emptyStyleWorkspace,
  mergeStylePage,
  demoStyleWorkspace,
  stylistApi,
  money,
  retailerUrl,
  type StyleWorkspace,
  type StyleLook,
  type SourcingOption,
} from '@tailormade/core';
function styleError(error: unknown) {
  const e = error as { message?: string; code?: string };
  return e?.code === 'PGRST202' || /schema cache|could not find.*function/i.test(e?.message || '')
    ? 'The style workspace is temporarily unavailable. Retry loading before curating content.'
    : e?.message || 'Could not save. Review your details and retry.';
}
const kinds = ['dress', 'shirt', 'trousers', 'matching_set', 'accessory'] as const;
function Field({
  label,
  name,
  defaultValue = '',
  type = 'text',
  required = true,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        min={type === 'number' ? 1 : undefined}
      />
    </label>
  );
}
export function StylistPanel({
  client,
  demo,
  mode,
  userId,
}: {
  client: SupabaseClient;
  demo: boolean;
  mode: 'sourcing' | 'looks';
  userId: string;
}) {
  const api = React.useMemo(() => stylistApi(client), [client]);
  const [workspace, setWorkspace] = useState<StyleWorkspace>(emptyStyleWorkspace),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<string>(),
    [editing, setEditing] = useState<StyleLook>(),
    [editingOption, setEditingOption] = useState<SourcingOption>(),
    [reference, setReference] = useState<string>(),
    [newLookId, setNewLookId] = useState(() => crypto.randomUUID()),
    [newOptionId, setNewOptionId] = useState(() => crypto.randomUUID()),
    [replyVersion, setReplyVersion] = useState(0);
  const generation = useRef(0);
  const owner = useRef(userId);
  owner.current = userId;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  async function load() {
    const version = ++generation.current,
      captured = owner.current;
    if (demo) {
      setWorkspace(demoStyleWorkspace());
      return;
    }
    try {
      const result = await api.load(selectedRef.current);
      if (generation.current === version && owner.current === captured) {
        setWorkspace(result);
        setError('');
      }
    } catch (e) {
      if (generation.current === version) setError(styleError(e));
    }
  }
  async function loadMore(kind: 'requests' | 'looks') {
    const cursor = kind === 'requests' ? workspace.next_requests : workspace.next_looks;
    if (!cursor || demo || busy) return;
    const captured = owner.current,
      version = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const page = await api.load(
        selectedRef.current,
        kind === 'requests' ? { requestsBefore: cursor } : { looksBefore: cursor },
      );
      if (generation.current === version && owner.current === captured)
        setWorkspace((w) => mergeStylePage(w, page, kind));
    } catch (e) {
      if (generation.current === version && owner.current === captured) setError(styleError(e));
    } finally {
      if (owner.current === captured) setBusy(false);
    }
  }
  useEffect(() => {
    setReference(undefined);
    setEditingOption(undefined);
    void load();
    return () => {
      generation.current++;
    };
  }, [mode, userId, demo, selected]);
  async function command(action: string, payload: Record<string, unknown>) {
    if (demo || busy) return;
    const captured = owner.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.command(action, payload);
      if (owner.current !== captured) return;
      if (action === 'look_upsert')
        setEditing({ ...payload, updated_at: new Date().toISOString() } as StyleLook);
      if (action === 'source_option') {
        setNewOptionId(crypto.randomUUID());
        setEditingOption(undefined);
      }
      if (action === 'source_message') setReplyVersion((v) => v + 1);
      await load();
      setNotice('Saved to the real style workspace.');
    } catch (e) {
      if (owner.current === captured) setError(styleError(e));
    } finally {
      if (owner.current === captured) setBusy(false);
    }
  }
  const request = workspace.requests.find((r) => r.id === selected);
  const options = workspace.options.filter((o) => o.request_id === selected);
  const messages = workspace.messages.filter((m) => m.request_id === selected);
  const submit = (
    e: React.FormEvent<HTMLFormElement>,
    action: string,
    payload: (data: FormData) => Record<string, unknown>,
  ) => {
    e.preventDefault();
    try {
      const data = new FormData(e.currentTarget);
      void command(action, payload(data));
    } catch (error) {
      setError(styleError(error));
    }
  };
  return (
    <div className="stylist-panel">
      {demo && (
        <p className="notice">
          Read-only preview. Sign in with operator MFA to curate real content and sourcing options.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <button className="secondary compact" disabled={busy || demo} onClick={() => void load()}>
        Refresh {mode === 'looks' ? 'inspiration' : 'sourcing'}
      </button>
      {mode === 'looks' ? (
        <div className="stylist-columns">
          <section>
            <h2>The inspiration wardrobe</h2>
            <p className="muted">
              Published looks appear in Explore. Keep image rights and descriptions accurate.
            </p>
            {workspace.looks.map((l) => (
              <button
                className="secondary stylist-list-item"
                key={l.id}
                onClick={() => setEditing(l)}
              >
                {l.title}
                <span className="badge">{l.published ? 'Published' : 'Draft'}</span>
              </button>
            ))}
            {workspace.next_looks && (
              <button className="secondary" disabled={busy} onClick={() => void loadMore('looks')}>
                Load more inspiration
              </button>
            )}
            {!workspace.looks.length && !error && (
              <p>No published or draft looks yet. Add the first real look.</p>
            )}
            <button
              className="text-button"
              onClick={() => {
                setEditing(undefined);
                setNewLookId(crypto.randomUUID());
              }}
            >
              Add another look
            </button>
          </section>
          <form
            key={editing?.id || newLookId}
            className="panel"
            onSubmit={(e) =>
              submit(e, 'look_upsert', (d) => ({
                id: editing?.id || newLookId,
                title: d.get('title'),
                category: d.get('category'),
                description: d.get('description'),
                image_url: d.get('image_url'),
                published: d.get('published') === 'on',
              }))
            }
          >
            <h2>{editing ? 'Edit inspiration' : 'Add inspiration'}</h2>
            <Field label="Look title" name="title" defaultValue={editing?.title} />
            <label className="field">
              <span>Garment category</span>
              <select name="category" defaultValue={editing?.category || 'dress'}>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Description</span>
              <textarea name="description" maxLength={3000} defaultValue={editing?.description} />
            </label>
            <Field
              label="HTTPS image URL (optional)"
              name="image_url"
              type="url"
              required={false}
              defaultValue={editing?.image_url}
            />
            <label className="check">
              <input name="published" type="checkbox" defaultChecked={editing?.published} />
              Publish in customer Explore
            </label>
            <button disabled={demo || busy}>{busy ? 'Saving…' : 'Save inspiration'}</button>
          </form>
        </div>
      ) : request ? (
        <>
          <button
            className="text-button"
            onClick={() => {
              setSelected(undefined);
              setReference(undefined);
            }}
          >
            Back to sourcing queue
          </button>
          <div className="stylist-columns">
            <section>
              <div className="panel">
                <span className="badge">{request.status.replaceAll('_', ' ')}</span>
                <h2>{request.title}</h2>
                <p>{request.brief}</p>
                <p>
                  {request.size} · {money(request.budget_kobo)} · {request.desired_date}
                </p>
                {request.reference_url && retailerUrl(request.reference_url) && (
                  <a
                    className="retailer-link"
                    href={retailerUrl(request.reference_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open customer reference link ↗
                  </a>
                )}
                {request.reference_path && (
                  <button
                    className="secondary"
                    onClick={() =>
                      void api
                        .referenceUrl(request.reference_path!)
                        .then((url) => {
                          if (selectedRef.current === request.id) setReference(url);
                        })
                        .catch((e) => setError(e.message))
                    }
                  >
                    Open private reference
                  </button>
                )}
                {reference && (
                  <img
                    className="source-reference"
                    src={reference}
                    alt="Private customer sourcing reference"
                  />
                )}
              </div>
              <section className="panel">
                <h2>Sourcing conversation</h2>
                {messages.map((m) => (
                  <article className="source-message" key={m.id}>
                    <small>{m.sender_id === userId ? 'You' : 'Customer'}</small>
                    <p>{m.body}</p>
                  </article>
                ))}
                {request.status !== 'closed' && (
                  <form
                    key={`${request.id}-${replyVersion}`}
                    onSubmit={(e) =>
                      submit(e, 'source_message', (d) => ({
                        sourcing_id: request.id,
                        body: d.get('body'),
                      }))
                    }
                  >
                    <label className="field">
                      <span>Reply to customer</span>
                      <textarea name="body" required maxLength={5000} />
                    </label>
                    <button disabled={demo || busy}>Send sourcing reply</button>
                  </form>
                )}
              </section>
              {request.status !== 'closed' && (
                <button
                  className="secondary"
                  disabled={demo || busy}
                  onClick={() =>
                    void command('source_close', {
                      sourcing_id: request.id,
                      revision: request.revision,
                    })
                  }
                >
                  Close sourcing request
                </button>
              )}
            </section>
            <section>
              {options.map((o) => (
                <article className="panel" key={o.id}>
                  {o.image_url && (
                    <img className="source-reference" src={o.image_url} alt={o.title} />
                  )}
                  <span className="badge">
                    {o.published ? 'Published' : 'Draft'}
                    {request.selected_option_id === o.id ? ' · Customer selected' : ''}
                  </span>
                  <h2>{o.title}</h2>
                  <p>
                    {o.retailer} · {money(o.price_kobo)} · {o.size}
                  </p>
                  <p>{o.delivery_notes}</p>
                  {!o.published && ['requested', 'options_ready'].includes(request.status) && (
                    <button
                      className="secondary"
                      disabled={busy || demo}
                      onClick={() => setEditingOption(o)}
                    >
                      Edit draft option
                    </button>
                  )}
                  {!demo && retailerUrl(o.retailer_url) && (
                    <a
                      className="retailer-link"
                      href={retailerUrl(o.retailer_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open retailer ↗
                    </a>
                  )}
                </article>
              ))}
              {['requested', 'options_ready'].includes(request.status) && (
                <>
                  <form
                    key={`${request.id}-${editingOption?.id || newOptionId}`}
                    className="panel"
                    onSubmit={(e) =>
                      submit(e, 'source_option', (d) => ({
                        id: editingOption?.id || newOptionId,
                        sourcing_id: request.id,
                        title: d.get('title'),
                        retailer: d.get('retailer'),
                        retailer_url: d.get('retailer_url'),
                        image_url: d.get('image_url'),
                        size: d.get('size'),
                        price_kobo: Math.round(Number(d.get('price')) * 100),
                        delivery_notes: d.get('delivery_notes'),
                      }))
                    }
                  >
                    <h2>
                      {editingOption ? 'Edit draft retailer option' : 'Add a real retailer option'}
                    </h2>
                    <Field label="Outfit title" name="title" defaultValue={editingOption?.title} />
                    <Field
                      label="Retailer"
                      name="retailer"
                      defaultValue={editingOption?.retailer}
                    />
                    <Field
                      label="HTTPS retailer URL"
                      name="retailer_url"
                      type="url"
                      defaultValue={editingOption?.retailer_url}
                    />
                    <Field
                      label="HTTPS image URL (optional)"
                      name="image_url"
                      type="url"
                      required={false}
                      defaultValue={editingOption?.image_url}
                    />
                    <Field
                      label="Available size / sizing notes"
                      name="size"
                      defaultValue={editingOption?.size}
                    />
                    <Field
                      label="Retail price (₦)"
                      name="price"
                      type="number"
                      defaultValue={editingOption ? editingOption.price_kobo / 100 : undefined}
                    />
                    <label className="field">
                      <span>Delivery, stock and returns notes</span>
                      <textarea
                        name="delivery_notes"
                        maxLength={2000}
                        defaultValue={editingOption?.delivery_notes}
                      />
                    </label>
                    <button disabled={demo || busy}>
                      {editingOption ? 'Save draft changes' : 'Save draft option'}
                    </button>
                    {editingOption && (
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => setEditingOption(undefined)}
                      >
                        Cancel draft edit
                      </button>
                    )}
                  </form>
                  <p className="muted">
                    Check retailer listings before publishing. The customer buys from the retailer;
                    no TailorMade checkout is created.
                  </p>
                  <button
                    disabled={demo || busy || !options.some((o) => !o.published)}
                    onClick={() =>
                      void command('source_publish', {
                        sourcing_id: request.id,
                        revision: request.revision,
                      })
                    }
                  >
                    Publish options to customer
                  </button>
                </>
              )}
            </section>
          </div>
        </>
      ) : (
        <section>
          <h2>The sourcing queue</h2>
          <p className="muted">
            Real customer requests for ready-made outfits. Curate options, publish retailer links
            and keep the conversation together.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Size & budget</th>
                  <th>Needed by</th>
                  <th>Status</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {workspace.requests.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>
                      {r.size} · {money(r.budget_kobo)}
                    </td>
                    <td>{r.desired_date}</td>
                    <td>
                      <span className="badge">{r.status.replaceAll('_', ' ')}</span>
                    </td>
                    <td>
                      <button className="secondary compact" onClick={() => setSelected(r.id)}>
                        Review sourcing
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {workspace.next_requests && (
            <button className="secondary" disabled={busy} onClick={() => void loadMore('requests')}>
              Load older sourcing requests
            </button>
          )}
          {!workspace.requests.length && !error && (
            <p className="empty">No sourcing requests yet.</p>
          )}
        </section>
      )}
    </div>
  );
}
