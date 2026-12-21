import { PlacePreview } from './PlacePreview';
import { OperationalHealth } from './OperationalHealth';
import { StylistPanel } from './StylistPanel';
import { SupportPanel } from './SupportPanel';
import { DeletionPanel } from './DeletionPanel';
import React, { useEffect, useState, useRef } from 'react';
const ReferencePreviewPanel = React.lazy(() =>
  import('./ReferencePreviewPanel').then((module) => ({ default: module.ReferencePreviewPanel })),
);
import { createRoot } from 'react-dom/client';
import { createClient, type Session } from '@supabase/supabase-js';
import {
  api,
  mergeWorkspace,
  money,
  measurements,
  type MeasurementKey,
  type Workspace,
  type Order,
  type Specification,
  type Pilot,
} from '@tailormade/core';
import { demoWorkspace } from '@tailormade/core/src/demo';
import {
  ArrowUpRight,
  ArrowRight,
  RefreshCw,
  Search,
  MessageCircle,
  Image,
  Sparkles,
  Check,
  ClipboardList,
  ChevronDown,
  LogOut,
  Scissors,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import './style.css';
const config = import.meta.env as Record<string, string>,
  configured = Boolean(config.VITE_SUPABASE_URL && config.VITE_SUPABASE_ANON_KEY);
const client = createClient(
  config.VITE_SUPABASE_URL || 'http://127.0.0.1:54321',
  config.VITE_SUPABASE_ANON_KEY || 'unconfigured-local-preview',
);
const service = api(client, {
  mediaTransport: config.VITE_MEDIA_TRANSPORT === 'edge' ? 'edge' : undefined,
});
function Field({
  label,
  value,
  onChange,
  type = 'text',
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
}
function CheckField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
function Badge({ children }: { children: React.ReactNode }) {
  return <span className="badge">{children}</span>;
}
type AdminNotice = { text: string; error?: boolean };
class SavedRefreshError extends Error {}
function NoticeBanner({ notice }: { notice: AdminNotice }) {
  return (
    <div
      role={notice.error ? 'alert' : 'status'}
      className={notice.error ? 'notice notice-error' : 'notice'}
    >
      {notice.text}
    </div>
  );
}
function App() {
  const inFlight = useRef(false);
  const requestContext = useRef<string | null>(null);
  const pageEnd = useRef<Order | undefined>(undefined);
  const [session, setSession] = useState<Session | null>(null),
    [data, setData] = useState<Workspace | null>(null),
    [demo, setDemo] = useState(false),
    [page, setPage] = useState('Requests'),
    [toolsOpen, setToolsOpen] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [returnRequest, setReturnRequest] = useState<{
      page: string;
      id: string;
      title: string;
      garment: string;
    } | null>(null),
    [categoryTarget, setCategoryTarget] = useState<string | null>(null),
    [unverifiedAssignments, setUnverifiedAssignments] = useState<Record<string, string>>({}),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [code, setCode] = useState(''),
    [recovery, setRecovery] = useState(false),
    [newPassword, setNewPassword] = useState(''),
    [factor, setFactor] = useState(''),
    [qr, setQr] = useState(''),
    [notice, setNotice] = useState<AdminNotice | null>(null),
    [busy, setBusy] = useState(false),
    [moreOrders, setMoreOrders] = useState(false);
  useEffect(() => {
    if (!configured) return;
    client.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (!s) setData(null);
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true);
        setData(null);
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [Boolean(data)]);
  async function load() {
    const result = await service.workspace();
    if (recovery) return;
    if (result.role !== 'admin')
      throw new Error('This dashboard requires an administrator account.');
    const id = requestContext.current;
    const detail =
      id && !result.orders.some((order) => order.id === id)
        ? await service.workspace(undefined, id)
        : null;
    if (detail && requestContext.current === id) {
      const merged = mergeWorkspace(result, detail);
      setData(merged);
    } else {
      setData(result);
    }
    pageEnd.current = result.orders.at(-1);
    setMoreOrders(result.orders.length === 25);
    return result;
  }
  const run: Run = async (fn, success = 'Saved.', report = setNotice) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    report(null);
    try {
      await fn();
      report({ text: success });
    } catch (e) {
      report({
        error: true,
        text:
          e instanceof Error
            ? e.message
            : typeof e === 'object' && e && 'message' in e
              ? String(e.message)
              : 'The action could not be completed. Refresh the workspace and try again.',
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    if (session && !demo) {
      void run(load, 'Workspace refreshed.');
      const interval = setInterval(
        () =>
          void load().catch(() => {
            if (!inFlight.current)
              setNotice((current) =>
                current?.error
                  ? current
                  : {
                      error: true,
                      text: 'Refresh failed. Check your connection and MFA session.',
                    },
              );
          }),
        30000,
      );
      return () => clearInterval(interval);
    }
  }, [session, demo, recovery]);
  async function command(action: string, payload: Record<string, unknown> = {}) {
    if (demo)
      throw new Error(
        'Read-only sample studio. Connect Supabase and sign in as an administrator to save.',
      );
    const orderId = typeof payload.order_id === 'string' ? payload.order_id : '';
    if (action === 'assign' && unverifiedAssignments[orderId])
      throw new SavedRefreshError(
        'Refresh details to verify the saved assignment before continuing.',
      );
    await service.command(action, {
      ...payload,
      ...(payload.expected_revision === undefined &&
      data?.orders.find((o) => o.id === payload.order_id)?.revision !== undefined
        ? { expected_revision: data?.orders.find((o) => o.id === payload.order_id)?.revision }
        : {}),
    });
    let updated: Workspace | undefined;
    try {
      updated = await load();
    } catch {
      if (action === 'assign' && orderId && typeof payload.tailor_id === 'string') {
        const tailorId = payload.tailor_id;
        setUnverifiedAssignments((current) => ({ ...current, [orderId]: tailorId }));
      }
      throw new SavedRefreshError(
        'Your change was saved, but the workspace could not refresh. Refresh details before taking another action.',
      );
    }
    if (
      action === 'maker_review' &&
      payload.status === 'approved' &&
      !updated?.makers.some(
        (maker) =>
          maker.id === payload.user_id && maker.maker_status === 'approved' && !maker.disabled_at,
      )
    ) {
      throw new SavedRefreshError(
        'Approval could not be verified. Refresh the workspace before trying again.',
      );
    }
  }
  function refreshOrder(id: string) {
    void run(async () => {
      const result = await load();
      const savedTailor = unverifiedAssignments[id];
      if (!savedTailor) return;
      const current =
        result?.orders.find((order) => order.id === id) ??
        (await service.workspace(undefined, id)).orders.find((order) => order.id === id);
      if (!current) throw new Error('The request could not be refreshed.');
      setUnverifiedAssignments(({ [id]: _verified, ...remaining }) => remaining);
      if (current.tailor_id !== savedTailor)
        throw new Error(
          'The current assignment differs from the saved change. Review the refreshed details.',
        );
    }, 'Request details refreshed.');
  }
  async function mfa() {
    const { data: factors, error } = await client.auth.mfa.listFactors();
    if (error) throw error;
    const verified = factors.totp.find((f) => f.status === 'verified');
    if (verified) {
      setFactor(verified.id);
      return;
    }
    const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'TailorMade Studio',
    });
    if (enrollError) throw enrollError;
    setFactor(enrolled.id);
    setQr(enrolled.totp.qr_code);
  }
  function navigate(next: string) {
    requestContext.current = null;
    setReturnRequest(null);
    setCategoryTarget(null);
    setPage(next);
    setSelected(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function openOrder(order: Order) {
    requestContext.current = order.id;
    setNotice(null);
    setSelected(order.id);
  }
  function closeOrder() {
    requestContext.current = null;
    setSelected(null);
  }
  function openTailors(order: Order) {
    setReturnRequest({ page, id: order.id, title: order.title, garment: order.garment });
    setSelected(null);
    setPage('Makers');
    setNotice(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  async function signOut() {
    if (!demo) await client.auth.signOut();
    setDemo(false);
    setData(null);
    setSession(null);
    setToolsOpen(false);
    navigate('Requests');
  }
  function renderNavItem({ name, icon: Icon }: { name: string; icon: typeof Search }) {
    const label = name === 'Makers' ? 'Tailors' : name;
    return (
      <button
        key={name}
        className={page === name ? 'nav active' : 'nav'}
        aria-current={page === name ? 'page' : undefined}
        aria-label={label}
        onClick={() => navigate(name)}
      >
        <Icon size={18} aria-hidden="true" />
        <span>{label}</span>
        {name === 'Requests' && Boolean(data?.orders.length) && (
          <span className="nav-count" aria-hidden="true">
            {data?.orders.length}
            {moreOrders ? '+' : ''}
          </span>
        )}
      </button>
    );
  }
  const order = data?.orders.find((o) => o.id === selected);
  if (!data)
    return (
      <div className="auth-shell">
        <div className="auth-story">
          <div className="wordmark">
            <span className="brand-symbol">
              <img src="/brand-mark.svg" alt="" width={30} height={30} />
            </span>{' '}
            tailormade<span>STUDIO</span>
          </div>
          <p className="eyebrow">THE PEOPLE BEHIND THE FIT</p>
          <h1>
            Good craft.
            <br />
            <em>Thoughtful care.</em>
          </h1>
          <img className="expressive-auth-art" src="/expressive/maker.png" alt="" />
          <p>
            Every request, every maker, every finishing detail.
            <br />
            One calm space to keep every outfit moving.
          </p>
          <div className="auth-caption">
            <span className="status-dot" /> MADE PERSONAL. MANAGED WITH CARE.
          </div>
        </div>
        <main className="auth-form">
          <p className="eyebrow">YOUR WORKROOM</p>
          <h2>Welcome to your studio.</h2>
          <p className="muted">
            Administrator membership and two-factor authentication are required.
          </p>
          {!session ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (!configured)
                    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY first.');
                  const { error } = await client.auth.signInWithPassword({ email, password });
                  if (error) throw error;
                }, 'Signed in. Verify your authenticator.');
              }}
            >
              <Field label="Email address" value={email} onChange={setEmail} type="email" />
              <Field label="Password" value={password} onChange={setPassword} type="password" />
              <button disabled={busy}>
                Sign in <ArrowUpRight size={16} />
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  void run(async () => {
                    if (!configured) throw new Error('Connect Supabase first.');
                    const { error } = await client.auth.resetPasswordForEmail(email, {
                      redirectTo: window.location.origin,
                    });
                    if (error) throw error;
                  }, 'If an account exists, a recovery email has been sent.')
                }
              >
                Send password recovery email
              </button>
            </form>
          ) : (
            <>
              <button onClick={() => void run(mfa, 'Enter your authenticator code.')}>
                Set up / unlock authenticator
              </button>
              {qr && (
                <img className="qr" src={qr} alt="Scan this authenticator enrollment QR code" />
              )}
              {factor && (
                <>
                  <Field label="Authenticator code" value={code} onChange={setCode} />
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const { error } = await client.auth.mfa.challengeAndVerify({
                          factorId: factor,
                          code,
                        });
                        if (error) throw error;
                        await load();
                      }, 'MFA verified.')
                    }
                  >
                    Verify code
                  </button>
                </>
              )}
              {recovery && (
                <>
                  <Field
                    label="New password"
                    value={newPassword}
                    onChange={setNewPassword}
                    type="password"
                  />
                  <button
                    onClick={() =>
                      void run(async () => {
                        const { error } = await client.auth.updateUser({ password: newPassword });
                        if (error) throw error;
                        setRecovery(false);
                      }, 'Password updated.')
                    }
                  >
                    Save new password
                  </button>
                </>
              )}
              <button className="secondary" onClick={() => void client.auth.signOut()}>
                Sign out
              </button>
            </>
          )}
          {notice && <NoticeBanner notice={notice} />}
          <div className="preview">
            <span className="eyebrow">TAKE A LOOK AROUND</span>
            <p className="muted">Explore a fictional studio. No payments or data changes.</p>
            <button
              className="secondary"
              onClick={() => {
                setDemo(true);
                setData(demoWorkspace('admin'));
                setNotice({ text: 'Sample data · read-only preview' });
              }}
            >
              Open sample studio <ArrowUpRight size={16} />
            </button>
          </div>
        </main>
      </div>
    );
  return (
    <div className="shell">
      <aside>
        <div className="wordmark">
          <span className="brand-symbol">
            <img src="/brand-mark.svg" alt="" width={30} height={30} />
          </span>
          tailormade
        </div>
        <nav className="studio-navigation" aria-label="Studio navigation">
          {[
            { name: 'Requests', icon: ClipboardList },
            { name: 'Makers', icon: Users },
            { name: 'Support', icon: MessageCircle },
          ].map(renderNavItem)}
          <button
            className="nav studio-tools-toggle"
            aria-expanded={toolsOpen}
            aria-controls="studio-tools"
            onClick={() => setToolsOpen(!toolsOpen)}
          >
            <ChevronDown size={16} aria-hidden="true" />
            Studio tools
          </button>
          <div id="studio-tools" className="studio-tools" hidden={!toolsOpen}>
            {[
              { name: 'Sourcing', icon: Search },
              { name: 'Inspiration', icon: Sparkles },
              { name: 'Reference previews', icon: Image },
              { name: 'Privacy', icon: ShieldCheck },
              { name: 'Pilot settings', icon: Settings2 },
            ].map(renderNavItem)}
          </div>
        </nav>
        <div className="sidebar-bottom">
          <button className="nav" onClick={() => void run(signOut, 'Signed out.')}>
            <LogOut size={17} />
            {demo ? 'Exit preview' : 'Sign out'}
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="header-actions">
            <span className="environment-pill">
              <span className="status-dot" />
              {demo
                ? 'Sample workspace'
                : config.VITE_APP_ENV === 'staging'
                  ? 'Staging workspace'
                  : 'Private workspace'}
            </span>
            <span className="operator">
              <span className="avatar">{data.profile.name.slice(0, 1) || 'O'}</span>
              {data.profile.name || 'Operator'}
              <ShieldCheck size={16} aria-label="Administrator access" />
            </span>
            <button
              className="icon-button mobile-signout"
              aria-label={demo ? 'Exit preview' : 'Sign out'}
              onClick={() => void run(signOut, 'Signed out.')}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <section className="content">
          {!demo && <OperationalHealth key={data.profile.id} client={client} />}
          <div className="page-top">
            <h1>{page === 'Makers' ? 'Tailors' : page}</h1>
            <button
              className="secondary compact"
              disabled={busy || demo}
              onClick={() => void run(load, 'Refreshed.')}
            >
              <RefreshCw size={16} className={busy ? 'refreshing' : ''} /> Refresh workspace
            </button>
          </div>
          {notice && !order && <NoticeBanner notice={notice} />}
          {page === 'Requests' && (
            <>
              <RequestList orders={data.orders} moreOrders={moreOrders} onOpen={openOrder} />
              {order && (
                <DetailDrawer
                  notice={notice}
                  busy={busy}
                  onRefresh={demo ? undefined : () => refreshOrder(order.id)}
                  onClose={closeOrder}
                >
                  <OrderPanel
                    key={order.id}
                    order={order}
                    data={data}
                    command={command}
                    run={run}
                    onBack={closeOrder}
                    demo={demo}
                    busy={busy}
                    assignmentNeedsRefresh={Boolean(unverifiedAssignments[order.id])}
                    onRefresh={() => refreshOrder(order.id)}
                    onOpenTailors={() => openTailors(order)}
                  />
                </DetailDrawer>
              )}
            </>
          )}
          {moreOrders && page === 'Requests' && !order && (
            <button
              onClick={() =>
                void run(async () => {
                  const last = pageEnd.current;
                  if (!last) return;
                  const page = await service.workspace(last);
                  setData(mergeWorkspace(data, page));
                  pageEnd.current = page.orders.at(-1);
                  setMoreOrders(page.orders.length === 25);
                }, 'More orders loaded.')
              }
            >
              Load more orders
            </button>
          )}
          {page === 'Makers' && (
            <div className="cards">
              {returnRequest && (
                <div className="notice">
                  <p>
                    {returnRequest.title} needs a tailor approved for{' '}
                    {returnRequest.garment.replaceAll('_', ' ')}.
                  </p>
                  <button
                    className="secondary compact"
                    onClick={() => {
                      setPage(returnRequest.page);
                      setSelected(returnRequest.id);
                      setReturnRequest(null);
                      setNotice(null);
                    }}
                  >
                    Back to request
                  </button>
                </div>
              )}
              <MakerOnboarding command={command} run={run} reload={load} demo={demo} />
              <h2>Pending tailor applications</h2>
              {!data.makers.some((m) => m.maker_status === 'pending' && !m.disabled_at) && (
                <div className="panel">
                  <p>
                    No pending tailor applications. Onboard a tailor before recording their paid
                    sample assessment.
                  </p>
                  <a href="#tailor-invite">Invite tailor</a>
                  {' · '}
                  <a href="#tailor-existing">Onboard existing account</a>
                </div>
              )}
              {data.makers
                .filter((m) => m.maker_status === 'pending' && !m.disabled_at)
                .map((maker) => (
                  <MakerCard
                    key={maker.id}
                    maker={maker}
                    command={command}
                    run={run}
                    busy={busy}
                    reload={load}
                    onApproved={() => setCategoryTarget(maker.id)}
                  />
                ))}
              <h2>Tailor roster</h2>
              {data.makers
                .filter((m) => m.maker_status !== 'pending' || m.disabled_at)
                .map((maker) => (
                  <React.Fragment key={maker.id}>
                    <MakerCard
                      maker={maker}
                      command={command}
                      run={run}
                      busy={busy}
                      reload={load}
                    />
                    {maker.maker_status === 'approved' && !maker.disabled_at && (
                      <MakerOperations
                        maker={maker}
                        data={data}
                        command={command}
                        run={run}
                        busy={busy}
                        focusCategories={categoryTarget === maker.id}
                      />
                    )}
                  </React.Fragment>
                ))}
            </div>
          )}
          {page === 'Pilot settings' && data.pilot && (
            <PilotPanel pilot={data.pilot} command={command} run={run} />
          )}
          {page === 'Privacy' && (
            <DeletionPanel client={client} requests={data.deletions} demo={demo} />
          )}
          {(page === 'Sourcing' || page === 'Inspiration') && (
            <StylistPanel
              key={`${page}:${data.profile.id}`}
              client={client}
              demo={demo}
              userId={data.profile.id}
              mode={page === 'Sourcing' ? 'sourcing' : 'looks'}
            />
          )}
          {page === 'Support' && <SupportPanel service={service} command={command} demo={demo} />}
          {page === 'Reference previews' && (
            <React.Suspense fallback={<p>Loading preview review…</p>}>
              <ReferencePreviewPanel service={service} demo={demo} />
            </React.Suspense>
          )}
        </section>
      </main>
    </div>
  );
}
function DetailDrawer({
  children,
  onClose,
  notice,
  busy,
  onRefresh,
}: {
  children: React.ReactNode;
  onClose: () => void;
  notice: AdminNotice | null;
  busy: boolean;
  onRefresh?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="detail-drawer" aria-label="Request details" onCancel={onClose}>
      <div className="drawer-feedback">
        <button className="secondary compact" onClick={onClose}>
          Close details
        </button>
        {onRefresh && (
          <button className="secondary compact" disabled={busy} onClick={onRefresh}>
            Refresh details
          </button>
        )}
        {notice?.error && <NoticeBanner notice={notice} />}
      </div>
      {notice && !notice.error && <NoticeBanner notice={notice} />}
      {children}
    </dialog>
  );
}
function RequestList({
  orders,
  moreOrders,
  onOpen,
}: {
  orders: Order[];
  moreOrders: boolean;
  onOpen: (o: Order) => void;
}) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('all');
  const [view, setView] = useState<'list' | 'board'>('list');
  const visible = orders.filter(
    (order) =>
      (stage === 'all' || order.status === stage) &&
      `${order.title} ${order.garment.replaceAll('_', ' ')} ${order.id}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <article className="panel request-list">
      <div className="request-tools">
        <div className="view-toggle" aria-label="Request view">
          <button
            className="secondary"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            List
          </button>
          <button
            className="secondary"
            aria-pressed={view === 'board'}
            onClick={() => setView('board')}
          >
            Board
          </button>
        </div>
        <label className="search-field">
          <Search size={18} />
          <span className="sr-only">Search requests</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search outfits or request ID"
          />
        </label>
        <label className="stage-field">
          <span className="sr-only">Filter request stage</span>
          <select value={stage} onChange={(event) => setStage(event.target.value)}>
            <option value="all">All stages</option>
            {Array.from(new Set(orders.map((order) => order.status)))
              .sort()
              .map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ')}
                </option>
              ))}
          </select>
        </label>
      </div>
      <p className="fine muted results-summary" role="status">
        {visible.length} of {orders.length} loaded requests
        {moreOrders ? ' · Load more to search older requests' : ''}
      </p>
      {visible.length ? (
        view === 'list' ? (
          <OrderTable orders={visible} onOpen={onOpen} />
        ) : (
          <div className="request-board">
            {Array.from(new Set(visible.map((o) => o.status))).map((status) => (
              <section className="board-column" key={status}>
                <h3>{status.replaceAll('_', ' ')}</h3>
                {visible
                  .filter((o) => o.status === status)
                  .map((o) => (
                    <button className="board-card secondary" key={o.id} onClick={() => onOpen(o)}>
                      <strong>{o.title}</strong>
                      <span>{o.garment.replaceAll('_', ' ')}</span>
                      <small>Open request →</small>
                    </button>
                  ))}
              </section>
            ))}
          </div>
        )
      ) : (
        <div className="empty-state">
          <img className="expressive-empty-art" src="/expressive/maker.png" alt="" />
          <h3>{orders.length ? 'No matching requests' : 'Your worktable is clear'}</h3>
          <p>
            {orders.length
              ? 'Try a different outfit name or stage.'
              : 'Customer outfit requests will appear here.'}
          </p>
          {orders.length > 0 && (
            <button
              className="secondary"
              onClick={() => {
                setQuery('');
                setStage('all');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </article>
  );
}
function OrderTable({ orders, onOpen }: { orders: Order[]; onOpen: (o: Order) => void }) {
  return (
    <div className="table-wrap">
      <table aria-label="Outfit requests">
        <thead>
          <tr>
            <th>Outfit</th>
            <th>Stage</th>
            <th>Requested for</th>
            <th>Budget</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="outfit-cell">
                <button
                  className="request-title"
                  aria-label={`Open ${o.title}`}
                  onClick={() => onOpen(o)}
                >
                  <span>
                    <strong>{o.title}</strong>
                    <small>
                      {o.garment.replaceAll('_', ' ')} · {o.fit}
                    </small>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </td>
              <td>
                <Badge>{o.status.replaceAll('_', ' ')}</Badge>
              </td>
              <td>{o.desired_date || 'Not specified'}</td>
              <td>{money(o.budget_kobo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
type Command = (action: string, payload?: Record<string, unknown>) => Promise<unknown>;
type Run = (
  fn: () => Promise<unknown>,
  success?: string,
  report?: (notice: AdminNotice | null) => void,
) => Promise<void>;
function MakerOnboarding({
  command,
  run,
  reload,
  demo,
}: {
  command: Command;
  run: Run;
  reload: () => Promise<unknown>;
  demo: boolean;
}) {
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [id, setId] = useState(''),
    [recoveryId, setRecoveryId] = useState(''),
    [notice, setNotice] = useState<AdminNotice | null>(null);
  return (
    <article className="panel">
      <h2 id="tailor-invite">Onboard a tailor</h2>
      {notice && <NoticeBanner notice={notice} />}
      <Field label="Tailor name" value={name} onChange={setName} />
      <Field label="Invitation email" value={email} onChange={setEmail} type="email" />
      <button
        onClick={() =>
          void run(
            async () => {
              if (demo) throw new Error('Sample studio is read-only.');
              const { data, error } = await client.functions.invoke('invite-maker', {
                body: { name, email },
              });
              if (error) {
                const detail = await (error as { context?: Response }).context
                  ?.json()
                  .catch(() => null);
                const recovery = detail?.error?.match(
                  /Invitation sent, but onboarding needs recovery\. Add account ID ([\da-f-]{36})/i,
                )?.[1];
                if (recovery) {
                  setId(recovery);
                  setRecoveryId(recovery);
                  throw new Error(
                    'Invitation sent. Finish onboarding the prefilled account below.',
                  );
                }
                throw new Error(detail?.error ?? error.message);
              }
              if (data?.error) throw new Error(data.error);
              setRecoveryId('');
              try {
                await reload();
              } catch {
                throw new SavedRefreshError(
                  'Invitation and onboarding succeeded. Refresh the workspace to see the pending application.',
                );
              }
            },
            'Invitation sent and tailor onboarded. Record their assessment in Pending tailor applications.',
            setNotice,
          )
        }
      >
        Invite tailor
      </button>
      <h3 id="tailor-existing">Onboard an existing account</h3>
      <Field label="Existing account ID / invitation recovery" value={id} onChange={setId} />
      <button
        className="secondary"
        onClick={() =>
          void run(
            async () => {
              const userId = id.trim();
              if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(userId)) {
                throw new Error('Enter the tailor’s existing account ID.');
              }
              await command('onboard_maker', { user_id: userId });
              setRecoveryId('');
              setId('');
            },
            'Account onboarded. Record the paid sample assessment in Pending tailor applications.',
            setNotice,
          )
        }
      >
        {recoveryId && id === recoveryId ? 'Recover tailor onboarding' : 'Onboard existing account'}
      </button>
    </article>
  );
}
function MakerCard({
  maker,
  command,
  run,
  busy,
  onApproved,
  reload,
}: {
  maker: Workspace['profile'];
  command: Command;
  run: Run;
  busy: boolean;
  onApproved?: () => void;
  reload: () => Promise<unknown>;
}) {
  const [evidence, setEvidence] = useState('');
  const [notice, setNotice] = useState<AdminNotice | null>(null);
  const pending = maker.maker_status === 'pending';
  const approved = maker.maker_status === 'approved';
  const canReview = !maker.disabled_at && (pending || approved);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  return (
    <article className="panel" aria-labelledby={`tailor-${maker.id}`}>
      <Badge>{maker.disabled_at ? 'Disabled access' : maker.maker_status}</Badge>
      <h2 id={`tailor-${maker.id}`}>{maker.name || 'Tailor applicant'}</h2>
      <small>{maker.id}</small>
      {notice && <NoticeBanner notice={notice} />}
      {needsRefresh && (
        <button
          className="secondary compact"
          disabled={busy}
          onClick={() =>
            void run(
              async () => {
                await reload();
                setNeedsRefresh(false);
              },
              'Tailor record refreshed.',
              setNotice,
            )
          }
        >
          Refresh tailor record
        </button>
      )}
      {canReview && (
        <>
          <Field
            label={pending ? 'Paid sample assessment evidence' : 'Suspension reason'}
            value={evidence}
            onChange={setEvidence}
            hint={
              pending
                ? 'Use at least 10 characters. Record garment type, fit, finishing, communication, turnaround, and evidence location.'
                : 'Explain why access should be suspended (at least 10 characters).'
            }
          />
          <div className="actions">
            {pending && (
              <button
                disabled={busy || needsRefresh}
                onClick={() =>
                  void run(
                    async () => {
                      if (evidence.trim().length < 10) {
                        throw new Error(
                          'Enter at least 10 characters of paid sample assessment evidence.',
                        );
                      }
                      try {
                        await command('maker_review', {
                          user_id: maker.id,
                          status: 'approved',
                          sample_evidence: evidence.trim(),
                        });
                      } catch (error) {
                        if (error instanceof SavedRefreshError) setNeedsRefresh(true);
                        throw error;
                      }
                      onApproved?.();
                    },
                    'Tailor approved. Review their garment categories next.',
                    setNotice,
                  )
                }
              >
                Approve tailor
              </button>
            )}
            <button
              className="secondary"
              disabled={busy || needsRefresh}
              onClick={() =>
                void run(
                  () =>
                    command(approved ? 'suspend_maker' : 'maker_review', {
                      user_id: maker.id,
                      status: 'rejected',
                      sample_evidence: evidence,
                      reason: evidence,
                    }),
                  approved ? 'Tailor suspended.' : 'Tailor application rejected.',
                  setNotice,
                )
              }
            >
              {approved ? 'Suspend tailor access' : 'Reject application'}
            </button>
          </div>
        </>
      )}
    </article>
  );
}
function PilotPanel({ pilot, command, run }: { pilot: Pilot; command: Command; run: Run }) {
  const [value, setValue] = useState(pilot);
  return (
    <article className="panel form-panel">
      <h2>Launch prerequisites</h2>
      <p className="muted">
        The backend blocks payable quotes and checkout until every prerequisite passes. Settings are
        attestations: keep supporting evidence in your operating records.
      </p>
      {(
        [
          'makers_assessed',
          'inspector_available',
          'payments_ready',
          'policies_reviewed',
          'devices_verified',
        ] as const
      ).map((key, i) => (
        <CheckField
          key={key}
          label={
            [
              'Two or three makers have passed paid sample assessments',
              'Named inspector is available',
              'Payment onboarding and test settlement are complete',
              'Consumer, cancellation, privacy, and retention policies reviewed',
              'Customer and tailor flows tested on physical Android and iPhone',
            ][i]
          }
          value={value[key]}
          onChange={(v) => setValue({ ...value, [key]: v })}
        />
      ))}
      <Field
        label="Lagos coverage and delivery charging rules"
        value={value.coverage}
        onChange={(v) => setValue({ ...value, coverage: v })}
      />
      <Field
        label="Backup operator"
        value={value.backup_operator ?? ''}
        onChange={(v) => setValue({ ...value, backup_operator: v })}
      />
      <Field
        label="Inspection location"
        value={value.inspection_location ?? ''}
        onChange={(v) => setValue({ ...value, inspection_location: v })}
      />
      <Field
        label="Concurrent pilot slots"
        type="number"
        value={String(value.capacity)}
        onChange={(v) => setValue({ ...value, capacity: Number(v) })}
      />
      <Field
        label="Named inspector"
        value={value.inspector}
        onChange={(v) => setValue({ ...value, inspector: v })}
      />
      <Field
        label="Committed operating spend (₦)"
        type="number"
        value={String(value.committed_kobo / 100)}
        onChange={(v) => setValue({ ...value, committed_kobo: Math.round(Number(v) * 100) })}
      />
      <Field
        label="Separate problem reserve (₦)"
        type="number"
        value={String(value.reserve_kobo / 100)}
        onChange={(v) => setValue({ ...value, reserve_kobo: Math.round(Number(v) * 100) })}
      />
      <p className="notice">
        Maximum total allocation: ₦250,000. Remaining unallocated:{' '}
        {money(value.budget_kobo - value.committed_kobo - value.reserve_kobo)}. Capacity:{' '}
        {value.capacity} reserved or active orders.
      </p>
      <CheckField
        label="Enable paid ordering once all prerequisites pass"
        value={value.enabled}
        onChange={(v) => setValue({ ...value, enabled: v })}
      />
      <button
        onClick={() =>
          void run(() => command('pilot', value as unknown as Record<string, unknown>))
        }
      >
        Save pilot settings
      </button>
    </article>
  );
}
const specLabels: Record<keyof Specification, string> = {
  fabric: 'Fabric',
  colour: 'Colour',
  cut: 'Cut',
  fit: 'Fit',
  details: 'Details and differences',
  production_date: 'Production completion',
  delivery_start: 'Delivery start',
  delivery_end: 'Delivery end',
};
function SpecFields({
  value,
  onChange,
}: {
  value: Specification;
  onChange: (s: Specification) => void;
}) {
  return (
    <div className="form-grid">
      {(Object.keys(specLabels) as (keyof Specification)[]).map((k) => (
        <Field
          key={k}
          label={specLabels[k]}
          value={value[k]}
          type={k.includes('date') || k.startsWith('delivery_') ? 'date' : 'text'}
          onChange={(v) => onChange({ ...value, [k]: v })}
        />
      ))}
    </div>
  );
}
function OrderPanel({
  order: o,
  data,
  command,
  run,
  onBack,
  demo,
  busy,
  onOpenTailors,
  assignmentNeedsRefresh,
  onRefresh,
}: {
  order: Order;
  data: Workspace;
  command: Command;
  run: Run;
  onBack: () => void;
  demo: boolean;
  busy: boolean;
  onOpenTailors: () => void;
  assignmentNeedsRefresh: boolean;
  onRefresh: () => void;
}) {
  const [assignmentReview, setAssignmentReview] = useState<{
    maker: string;
    revision?: number;
  } | null>(null);
  const [maker, setMaker] = useState(''),
    [measurementNote, setMeasurementNote] = useState(''),
    [withdrawalReason, setWithdrawalReason] = useState(''),
    [marginNote, setMarginNote] = useState(''),
    [inspectionNote, setInspectionNote] = useState(''),
    [entryEvidence, setEntryEvidence] = useState(''),
    [refundReason, setRefundReason] = useState(''),
    [fee, setFee] = useState(''),
    [kind, setKind] = useState('operator_time'),
    [amount, setAmount] = useState(''),
    [materialsPaid, setMaterialsPaid] = useState(''),
    [makingPaid, setMakingPaid] = useState(''),
    [paymentRef, setPaymentRef] = useState(''),
    [tracking, setTracking] = useState(''),
    [refundReference, setRefundReference] = useState(''),
    [checks, setChecks] = useState({
      measurements_checked: false,
      finishing_checked: false,
      design_checked: false,
    }),
    [message, setMessage] = useState(''),
    [resolution, setResolution] = useState(''),
    [outcome, setOutcome] = useState('alteration'),
    [makerError, setMakerError] = useState(false),
    [spec, setSpec] = useState<Specification>(
      o.approved_spec ?? {
        fabric: '',
        colour: '',
        cut: '',
        fit: o.fit,
        details: '',
        production_date: '',
        delivery_start: '',
        delivery_end: '',
      },
    ),
    [fabric, setFabric] = useState(''),
    [making, setMaking] = useState(''),
    [delivery, setDelivery] = useState(''),
    [images, setImages] = useState<Record<string, string>>({});
  const quote = data.quotes.find((q) => q.id === o.quote_id);
  const garment = o.garment.replaceAll('_', ' ');
  const assignable = ['requested', 'assigned', 'quoted'].includes(o.status);
  const decline =
    o.status === 'requested'
      ? data.events
          .filter((event) => event.order_id === o.id && event.kind === 'decline')
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      : undefined;
  const declineReason = decline?.detail.reason;
  const candidates = data.makers
    .filter((profile) => profile.maker_status === 'approved')
    .map((profile) => {
      const settings = data.maker_settings?.find(({ user_id }) => user_id === profile.id);
      const reason = profile.disabled_at
        ? 'Disabled access'
        : profile.id === o.tailor_id && o.status !== 'requested'
          ? 'Already assigned'
          : demo
            ? ''
            : settings?.paused
              ? 'Paused'
              : !settings?.categories.includes(o.garment)
                ? `Needs approval for ${garment}`
                : '';
      return { id: profile.id, name: settings?.studio_name || profile.name || profile.id, reason };
    });
  const eligible = candidates.some((candidate) => !candidate.reason);
  const selectedMaker = candidates.find((candidate) => candidate.id === maker && !candidate.reason);
  const currentMaker = candidates.find((candidate) => candidate.id === o.tailor_id);
  const alreadyAssigned = Boolean(o.tailor_id && o.status !== 'requested');
  const reviewChanged =
    assignmentReview &&
    (assignmentReview.maker !== selectedMaker?.id ||
      assignmentReview.revision !== o.revision ||
      !assignable);
  const exec = (action: string, payload: Record<string, unknown> = {}) =>
    run(() => command(action, { order_id: o.id, ...payload }));
  useEffect(() => {
    if (quote) setFee(String(quote.service_kobo / 100));
  }, [quote?.id]);
  async function openImages() {
    if (demo) return;
    const items = await Promise.all(
      data.attachments
        .filter((a) => a.order_id === o.id)
        .map(async (a) => [a.path, await service.image(a.path)]),
    );
    setImages(Object.fromEntries(items));
  }
  return (
    <>
      <button className="text-button" onClick={onBack}>
        ← All requests
      </button>
      <div className="detail-head">
        <div>
          <Badge>{o.status.replaceAll('_', ' ')}</Badge>
          <h2>{o.title}</h2>
          <p className="muted">{o.brief}</p>
        </div>
        <small>{o.id}</small>
      </div>
      <div className="detail-grid">
        <article className="panel">
          <h3>Request & assignment</h3>
          <p>{o.preferences}</p>
          <p>
            Budget {money(o.budget_kobo)} · desired {o.desired_date}
          </p>
          <p>{o.address}</p>
          {o.delivery_location && !demo && (
            <PlacePreview
              key={o.delivery_location.place_id}
              client={client}
              placeId={o.delivery_location.place_id}
            />
          )}
          <p className="fine muted">Customer {o.customer_id}</p>
          {alreadyAssigned && <p>Assigned tailor · {currentMaker?.name || 'Current tailor'}</p>}
          {alreadyAssigned && o.status === 'assigned' && (
            <p className="fine muted">
              {o.accepted_at ? 'Tailor accepted the assignment' : 'Awaiting tailor acceptance'}
            </p>
          )}
          {decline && (
            <div className="fine">
              <p>Tailor declined the assignment</p>
              {typeof declineReason === 'string' && <p>{declineReason}</p>}
            </div>
          )}
          {!assignable ? (
            <NoticeBanner
              notice={{
                text: `Assignment is closed at the ${o.status.replaceAll('_', ' ')} stage.`,
              }}
            />
          ) : (
            <div className="assignment-controls">
              {assignmentNeedsRefresh && (
                <button className="secondary compact" disabled={busy} onClick={onRefresh}>
                  Verify saved assignment
                </button>
              )}
              {!eligible && (
                <div className="assignment-blocked">
                  <NoticeBanner
                    notice={{
                      text:
                        candidates.length === 0
                          ? 'No approved tailors are available. Approve an assessed tailor in Tailors first.'
                          : `No eligible ${alreadyAssigned ? 'replacement ' : ''}tailor for ${garment}. Check which tailors are paused or still need category approval in Tailors.`,
                      error: true,
                    }}
                  />
                  <button className="secondary compact" onClick={onOpenTailors}>
                    Open Tailors
                  </button>
                </div>
              )}
              <label className="field">
                <span>Approved maker</span>
                <select
                  disabled={busy || !eligible || assignmentNeedsRefresh}
                  value={selectedMaker?.id ?? ''}
                  onChange={(e) => {
                    setAssignmentReview(null);
                    setMaker(e.target.value);
                  }}
                >
                  <option value="">{eligible ? 'Choose a maker' : 'No eligible tailors'}</option>
                  {candidates.map((candidate) => (
                    <option
                      key={candidate.id}
                      value={candidate.id}
                      disabled={Boolean(candidate.reason)}
                    >
                      {candidate.name}
                      {candidate.reason ? ` · ${candidate.reason}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={busy || !selectedMaker || assignmentNeedsRefresh}
                onClick={() => {
                  if (selectedMaker)
                    setAssignmentReview({ maker: selectedMaker.id, revision: o.revision });
                }}
              >
                Review assignment
              </button>
              {assignmentReview && (
                <section className="assignment-review" aria-label="Confirm assignment">
                  <strong>
                    Assign {o.title} to{' '}
                    {candidates.find((candidate) => candidate.id === assignmentReview.maker)
                      ?.name || 'the selected tailor'}
                    ?
                  </strong>
                  {reviewChanged ? (
                    <p role="alert">
                      The request or tailor availability changed. Review the assignment again.
                    </p>
                  ) : (
                    <p>
                      {quote
                        ? 'This assignment replaces the current quote.'
                        : 'The tailor can review this job after confirmation.'}
                    </p>
                  )}
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setAssignmentReview(null)}
                  >
                    Cancel
                  </button>{' '}
                  <button
                    disabled={busy || Boolean(reviewChanged) || assignmentNeedsRefresh}
                    onClick={() => {
                      void run(async () => {
                        function resetAssignment() {
                          setAssignmentReview(null);
                          setMaker('');
                        }
                        try {
                          await command('assign', {
                            order_id: o.id,
                            tailor_id: assignmentReview.maker,
                            expected_revision: assignmentReview.revision,
                          });
                        } catch (error) {
                          if (error instanceof SavedRefreshError) resetAssignment();
                          throw error;
                        }
                        resetAssignment();
                      }, 'Tailor assigned. The job is ready for them to review.');
                    }}
                  >
                    Confirm assignment
                  </button>
                </section>
              )}
            </div>
          )}
          <div className="measurement-review">
            <h3>Measurement snapshot · cm</h3>
            <p>
              Gender: {o.customer_context?.gender?.replaceAll('_', ' ') ?? 'Not recorded'} · Body
              guide: {o.customer_context?.body_form ?? 'Not recorded'}
            </p>
            <p>
              {o.measurement_review
                ? `Reviewed: ${o.measurement_review.notes}`
                : 'Measurement review required before publishing.'}
            </p>
            <Field
              label="Measurement review findings"
              value={measurementNote}
              onChange={setMeasurementNote}
            />
            {!o.measurement_review && !alreadyAssigned && assignable && (
              <p className="fine muted">Assign a tailor before recording the measurement review.</p>
            )}
            <button
              disabled={!['assigned', 'quoted'].includes(o.status)}
              onClick={() => void exec('review_measurements', { notes: measurementNote })}
            >
              Record measurement review
            </button>
            <dl>
              {Object.entries(o.measurement_snapshot ?? {}).map(([key, v]) => (
                <div key={key}>
                  <dt>{measurements[key as MeasurementKey]?.[0] ?? key}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <button
            className="secondary"
            onClick={() => void run(openImages, 'Private images refreshed.')}
          >
            Load private images
          </button>
          <div className="photo-grid">
            {Object.entries(images).map(([path, url]) => (
              <img key={path} src={url} alt="Private reference or progress for this order" />
            ))}
          </div>
        </article>
        <article className="panel">
          <h3>Quote review</h3>
          {o.status === 'awaiting_payment' && (
            <>
              <Field
                label="Withdrawal reason"
                value={withdrawalReason}
                onChange={setWithdrawalReason}
              />
              <button
                className="secondary"
                onClick={() => void exec('withdraw_quote', { reason: withdrawalReason })}
              >
                Withdraw unpaid quote and release capacity
              </button>
            </>
          )}
          {quote ? (
            <>
              <Badge>
                Version {quote.version} · {quote.status}
              </Badge>
              <dl>
                {Object.entries(o.approved_spec ?? quote.spec).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k.replaceAll('_', ' ')}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Fabric {money(quote.fabric_kobo)} · Making {money(quote.making_kobo)} · Delivery{' '}
                {money(quote.delivery_kobo)}
              </p>
              <p>
                <strong>Total {money(quote.total_kobo)}</strong>
              </p>
              <Field label="Service fee (₦)" type="number" value={fee} onChange={setFee} />
              <Field
                label="Margin review: expected fees, support, and contribution"
                value={marginNote}
                onChange={setMarginNote}
              />
              <button
                disabled={quote.status !== 'draft'}
                onClick={() =>
                  void exec('publish_quote', {
                    service_kobo: Math.round(Number(fee) * 100),
                    margin_note: marginNote,
                  })
                }
              >
                Approve and publish quote
              </button>
            </>
          ) : (
            <p className="muted">
              {o.status === 'requested'
                ? 'Assign an eligible tailor before creating a quote.'
                : 'The assigned tailor can propose a quote in the mobile app.'}
            </p>
          )}
          {['assigned', 'quoted'].includes(o.status) && (
            <details>
              <summary>Create / revise quote as operator</summary>
              <SpecFields value={spec} onChange={setSpec} />
              <Field label="Fabric cost (₦)" type="number" value={fabric} onChange={setFabric} />
              <Field label="Making cost (₦)" type="number" value={making} onChange={setMaking} />
              <Field label="Delivery (₦)" type="number" value={delivery} onChange={setDelivery} />
              <button
                disabled={busy}
                onClick={() =>
                  void exec('quote', {
                    spec,
                    fabric_kobo: Math.round(Number(fabric) * 100),
                    making_kobo: Math.round(Number(making) * 100),
                    delivery_kobo: Math.round(Number(delivery) * 100),
                  })
                }
              >
                Save quote draft
              </button>
            </details>
          )}
        </article>
        <details
          className="panel order-tools"
          open={['paid', 'in_production', 'quality_check', 'ready', 'dispatched'].includes(
            o.status,
          )}
        >
          <summary>
            <h3>Production, inspection & delivery</h3>
          </summary>
          <div className="actions">
            <button disabled={o.status !== 'paid'} onClick={() => void exec('start')}>
              Start production
            </button>
            <button disabled={o.status !== 'in_production'} onClick={() => void exec('finish')}>
              Request inspection
            </button>
          </div>
          {Object.keys(checks).map((key) => (
            <CheckField
              key={key}
              label={key.replaceAll('_', ' ')}
              value={checks[key as keyof typeof checks]}
              onChange={(v) => setChecks({ ...checks, [key]: v })}
            />
          ))}
          <Field
            label="Inspection evidence and notes"
            value={inspectionNote}
            onChange={setInspectionNote}
          />
          <div className="actions">
            <button
              disabled={o.status !== 'quality_check'}
              onClick={() =>
                void exec('inspect', { ...checks, notes: inspectionNote, passed: true })
              }
            >
              Pass physical inspection
            </button>
            <button
              className="secondary"
              disabled={o.status !== 'quality_check'}
              onClick={() =>
                void exec('inspect', { ...checks, notes: inspectionNote, passed: false })
              }
            >
              Return for correction
            </button>
          </div>
          <Field label="Courier and tracking details" value={tracking} onChange={setTracking} />
          <button
            disabled={o.status !== 'ready'}
            onClick={() => void exec('dispatch', { tracking })}
          >
            Record dispatch
          </button>
          <button
            className="secondary"
            disabled={o.status !== 'dispatched'}
            onClick={() => void exec('delivered')}
          >
            Record confirmed delivery
          </button>
        </details>
        <details className="panel order-tools">
          <summary>
            <h3>Costs, payouts & time</h3>
          </summary>
          <label className="field">
            <span>Entry type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {[
                'operator_time',
                'materials_purchase',
                'nonrecoverable_cost',
                'maker_advance',
                'maker_balance',
                'support_cost',
                'delivery_cost',
              ].map((k) => (
                <option key={k} value={k}>
                  {k.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <Field
            label={kind === 'operator_time' ? 'Minutes' : 'Amount (₦)'}
            type="number"
            value={amount}
            onChange={setAmount}
          />
          {['maker_advance', 'maker_balance'].includes(kind) && (
            <>
              <Field
                label="Materials allocation (₦)"
                type="number"
                value={materialsPaid}
                onChange={setMaterialsPaid}
              />
              <Field
                label="Making allocation (₦)"
                type="number"
                value={makingPaid}
                onChange={setMakingPaid}
              />
              <Field
                label="Verified transfer reference"
                value={paymentRef}
                onChange={setPaymentRef}
              />
              <p className="fine muted">
                Allocations must equal the transferred amount. Record actual transfers only,
                including negotiated advances.
              </p>
            </>
          )}
          <Field
            label="Evidence / receipt / payment reference"
            value={entryEvidence}
            onChange={setEntryEvidence}
          />
          <p className="fine muted">
            Record verified external payments. This form does not transfer money. Nonrecoverable
            costs require separate evidence and must not duplicate deductions.
          </p>
          <button
            onClick={() =>
              void exec('ledger', {
                kind,
                note: entryEvidence,
                ...(['maker_advance', 'maker_balance'].includes(kind)
                  ? {
                      materials_kobo: Math.round(Number(materialsPaid) * 100),
                      making_kobo: Math.round(Number(makingPaid) * 100),
                      reference: paymentRef,
                      materials_evidence: entryEvidence,
                    }
                  : {}),
                ...(kind === 'operator_time'
                  ? { minutes: Number(amount) }
                  : { amount_kobo: Math.round(Number(amount) * 100) }),
              })
            }
          >
            Record entry
          </button>
        </details>
        <details className="panel order-tools">
          <summary>
            <h3>Customer agreement for changes</h3>
          </summary>
          {['paid', 'in_production', 'quality_check', 'ready'].includes(o.status) && (
            <ChangeRequestForm
              order={o}
              busy={busy}
              submit={(spec, reason) => exec('change', { spec, reason })}
            />
          )}
          {data.changes
            .filter((c) => c.order_id === o.id)
            .map((c) => (
              <p key={c.id}>
                {c.status}: {c.reason}
              </p>
            ))}
        </details>
        <details
          className="panel order-tools"
          open={
            ['cancel_requested', 'refund_pending'].includes(o.status) ||
            data.issues.some((issue) => issue.order_id === o.id)
          }
        >
          <summary>
            <h3>Issues & refunds</h3>
          </summary>
          {data.issues
            .filter((i) => i.order_id === o.id)
            .map((i) => (
              <div className="issue" key={i.id}>
                <p>{i.body}</p>
                <p className="muted">{i.resolution ?? 'Awaiting resolution'}</p>
                <Field
                  label="Resolution and responsibility"
                  value={resolution}
                  onChange={setResolution}
                />
                <label className="field">
                  <span>Outcome</span>
                  <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                    {['alteration', 'remake', 'refund', 'customer_correction', 'other'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="secondary"
                  onClick={() =>
                    void exec('resolve_issue', { issue_id: i.id, resolution, outcome })
                  }
                >
                  Record resolution
                </button>
              </div>
            ))}
          <CheckField
            label="Confirmed maker error: no customer deduction"
            value={makerError}
            onChange={setMakerError}
          />
          <Field label="Refund reasoning" value={refundReason} onChange={setRefundReason} />
          <button
            className="secondary"
            onClick={() =>
              void exec('refund_review', { reason: refundReason, maker_error: makerError })
            }
          >
            Calculate and approve refund
          </button>
          <Field
            label="Verified external refund reference"
            value={refundReference}
            onChange={setRefundReference}
          />
          <button
            disabled={o.status !== 'refund_pending'}
            onClick={() => void exec('refund', { reference: refundReference })}
          >
            Record completed refund
          </button>
        </details>
        <article className="panel">
          <h3>Order conversation</h3>
          {data.messages
            .filter((m) => m.order_id === o.id)
            .map((m) => (
              <div className="message" key={m.id}>
                <small>
                  {m.sender_id === data.profile.id ? 'You' : m.sender_id} ·{' '}
                  {new Date(m.created_at).toLocaleString()}
                </small>
                <p>{m.body}</p>
              </div>
            ))}
          <Field label="Message to order participants" value={message} onChange={setMessage} />
          <button onClick={() => void exec('message', { body: message })}>Send message</button>
        </article>
        <details className="panel order-tools">
          <summary>
            <h3>Audit history</h3>
          </summary>
          {data.events
            .filter((e) => e.order_id === o.id)
            .map((e) => (
              <details key={e.id}>
                <summary>
                  {e.kind.replaceAll('_', ' ')} · {new Date(e.created_at).toLocaleString()}
                </summary>
                <pre>{JSON.stringify(e.detail, null, 2)}</pre>
              </details>
            ))}
        </details>
      </div>
    </>
  );
}
function ChangeRequestForm({
  order,
  busy,
  submit,
}: {
  order: Order;
  busy: boolean;
  submit: (specification: Specification, reason: string) => Promise<void>;
}) {
  const [spec, setSpec] = useState<Specification>(
    order.approved_spec ?? {
      fabric: '',
      colour: '',
      cut: '',
      fit: order.fit,
      details: '',
      production_date: '',
      delivery_start: '',
      delivery_end: '',
    },
  );
  const [reason, setReason] = useState('');
  return (
    <>
      <SpecFields value={spec} onChange={setSpec} />
      <Field label="Reason for proposed change" value={reason} onChange={setReason} />
      <button disabled={busy} onClick={() => void submit(spec, reason)}>
        Request customer approval
      </button>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

function MakerOperations({
  maker,
  data,
  command,
  run,
  focusCategories,
  busy,
}: {
  maker: Workspace['profile'];
  data: Workspace;
  command: Command;
  run: Run;
  focusCategories: boolean;
  busy: boolean;
}) {
  const current = data.maker_settings?.find((s) => s.user_id === maker.id);
  const [categories, setCategories] = useState<string[]>(current?.categories || []),
    [capacity, setCapacity] = useState(String(current?.capacity || 2)),
    [paused, setPaused] = useState(current?.paused || false),
    [date, setDate] = useState(current?.next_available || ''),
    [bank, setBank] = useState(current?.payout_bank || ''),
    [name, setName] = useState(current?.payout_name || ''),
    [last4, setLast4] = useState(current?.payout_last4 || ''),
    [verified, setVerified] = useState(current?.payout_verified || false),
    [response, setResponse] = useState(''),
    [notice, setNotice] = useState<AdminNotice | null>(null);
  const categoriesHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusCategories) categoriesHeading.current?.focus();
  }, [focusCategories]);
  return (
    <article className="panel">
      <h2>{current?.studio_name || maker.name} · Workroom settings</h2>
      {notice && <NoticeBanner notice={notice} />}
      <p className="fine muted">
        Record only assessed categories and independently verified masked payout details. This does
        not transfer money.
      </p>
      {focusCategories && (
        <NoticeBanner
          notice={{
            text: 'Tailor approved. Save the garment categories supported by their assessment.',
          }}
        />
      )}
      <h3 ref={categoriesHeading} tabIndex={-1}>
        Approved garment categories
      </h3>
      {['shirt', 'trousers', 'matching_set', 'dress'].map((c) => (
        <CheckField
          key={c}
          label={`Approved ${c.replaceAll('_', ' ')}`}
          value={categories.includes(c)}
          onChange={(v) =>
            setCategories(v ? [...categories, c] : categories.filter((x) => x !== c))
          }
        />
      ))}
      <Field
        label="Production capacity (1–2)"
        type="number"
        value={capacity}
        onChange={setCapacity}
      />
      <CheckField label="Pause new assignments" value={paused} onChange={setPaused} />
      <Field label="Next available date" type="date" value={date} onChange={setDate} />
      <Field label="Verified account holder" value={name} onChange={setName} />
      <Field label="Bank name" value={bank} onChange={setBank} />
      <Field label="Account last four digits only" value={last4} onChange={setLast4} />
      <CheckField
        label="Payout identity and account independently verified"
        value={verified}
        onChange={setVerified}
      />
      <button
        disabled={busy}
        onClick={() =>
          void run(
            () =>
              command('maker_config', {
                user_id: maker.id,
                categories,
                capacity: Number(capacity),
                paused,
                next_available: date,
                payout_name: name,
                payout_bank: bank,
                payout_last4: last4,
                payout_verified: verified,
              }),
            'Tailor settings saved.',
            setNotice,
          )
        }
      >
        Save operator settings
      </button>
      <h3>Maker requests</h3>
      {(data.maker_requests || [])
        .filter((r) => r.maker_id === maker.id)
        .map((r) => (
          <div key={r.id} className="panel">
            <Badge>{r.status}</Badge>
            <h3>{r.kind}</h3>
            <p>{r.body}</p>
            {r.response && <p>{r.response}</p>}
            {r.status === 'requested' && (
              <>
                <Field label="Operator response" value={response} onChange={setResponse} />
                <p className="fine muted">
                  Apply any approved change above before resolving this request.
                </p>
                <button
                  onClick={() =>
                    void run(() => command('resolve_maker_request', { id: r.id, response }))
                  }
                >
                  Record outcome
                </button>
              </>
            )}
          </div>
        ))}
    </article>
  );
}
