import { activity } from './activity';
import { clearAccountDrafts, activateAccountDrafts, type AccountDraftScope } from './drafts';
import { clearVisualDrafts } from './visualTryOn/draftStorage';
import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { api, mergeWorkspace, type Workspace } from '@tailormade/core';
import { demoWorkspace } from '@tailormade/core/src/demo';
import * as Crypto from 'expo-crypto';
import { client, configured } from './client';
const rawService = api(client, {
  randomUUID: Crypto.randomUUID,
  mediaTransport: process.env.EXPO_PUBLIC_MEDIA_TRANSPORT === 'edge' ? 'edge' : undefined,
});
const service = {
  ...rawService,
  command: (...args: Parameters<typeof rawService.command>) =>
    activity.run(() => rawService.command(...args)),
  upload: (...args: Parameters<typeof rawService.upload>) =>
    activity.run(() => rawService.upload(...args)),
};
type State = {
  authReady: boolean;
  session: Session | null;
  draftScope: AccountDraftScope | null;
  data: Workspace | null;
  demo: boolean;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  loadOrder: (id: string) => Promise<void>;
  loadNotifications: () => Promise<void>;
  releaseOrder: (id: string) => void;
  hasMore: boolean;
  switchRole: () => void;
  command: (action: string, payload?: Record<string, unknown>) => Promise<unknown>;
  preview: (role?: 'customer' | 'tailor') => void;
  exit: () => Promise<void>;
};
const Context = createContext<State>(null!);
export function Provider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(!configured);
  const [draftScope, setDraftScope] = useState<AccountDraftScope | null>(null);
  const [viewRole, setViewRole] = useState<'customer' | 'tailor' | null>(null);
  const pages = useRef(1),
    details = useRef(new Set<string>()),
    cursor = useRef<{ created_at: string; id: string } | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const generation = useRef(0),
    identity = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null),
    [data, setData] = useState<Workspace | null>(null),
    [demo, setDemo] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (demo || !configured) return;
    const current = generation.current;
    setLoading(true);
    try {
      let workspace = await service.workspace();
      let last = workspace.orders.at(-1);
      for (let i = 1; i < pages.current && last; i++) {
        const page = await service.workspace(last);
        workspace = mergeWorkspace(workspace, page);
        last = page.orders.at(-1);
        if (page.orders.length < 25) break;
      }
      for (const id of details.current) {
        try {
          const detail = await service.workspace(undefined, id);
          if (details.current.has(id)) workspace = mergeWorkspace(workspace, detail);
        } catch {
          // A failed detail fetch must not discard the successfully refreshed list.
        }
      }
      if (current !== generation.current) return;
      const owner = identity.current;
      if (!owner || workspace.profile.id !== owner) return;
      const scope = await activateAccountDrafts(
        owner,
        () => current === generation.current && identity.current === owner,
      );
      if (current !== generation.current) return;
      setDraftScope(scope);
      cursor.current = last;
      setHasMore(Boolean(last) && workspace.orders.length >= pages.current * 25);
      setData((previous) => ({
        ...workspace,
        notifications: previous
          ? mergeWorkspace(previous, workspace).notifications
          : workspace.notifications,
      }));
      setError('');
    } catch (e) {
      if (current !== generation.current) return;
      const message =
        e instanceof Error
          ? e.message
          : typeof e === 'object' && e && 'message' in e
            ? String(e.message)
            : String(e);
      if (message.includes('Account disabled') && identity.current) {
        const owner = identity.current;
        setDraftScope(null);
        await clearAccountDrafts(owner);
        if (current !== generation.current || identity.current !== owner) return;
        await client.auth.signOut();
        setData(null);
      }
      setError(message);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [demo]);
  useEffect(() => {
    if (!configured) return;
    let active = true;
    let observedSession = false;
    function acceptSession(s: Session | null) {
      if (!active) return;
      if (identity.current !== (s?.user.id ?? null)) {
        const previous = identity.current;
        if (previous) {
          // Invalidates old callbacks now, before React renders the new account.
          void clearAccountDrafts(previous).catch(() =>
            setError('Private draft cleanup failed. Refresh before continuing.'),
          );
          void clearVisualDrafts(previous).catch(() =>
            setError('Local photo draft cleanup failed. Delete the draft from the styling trial.'),
          );
        }
        generation.current++;
        setDraftScope(null);
        setViewRole(null);
        pages.current = 1;
        details.current.clear();
        cursor.current = undefined;
        setData(null);
        identity.current = s?.user.id ?? null;
      }
      setSession(s);
      setAuthReady(true);
    }
    void client.auth
      .getSession()
      .then(({ data }) => {
        if (active && !observedSession) acceptSession(data.session);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthReady(true);
      });
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, s) => {
      observedSession = true;
      acceptSession(s);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (session && !demo) {
      void refresh();
      const id = setInterval(() => void refresh(), 30000);
      return () => clearInterval(id);
    }
  }, [session, demo, refresh]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        client.auth.startAutoRefresh();
        void refresh();
      } else client.auth.stopAutoRefresh();
    });
    return () => sub.remove();
  }, [refresh]);
  useEffect(() => {
    if (!session || demo || !configured) return;
    const channel = client
      .channel(`updates-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${session.user.id}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [session?.user.id, demo, refresh]);
  async function loadMore() {
    if (demo || !hasMore || loading) return;
    const current = generation.current;
    setLoading(true);
    try {
      const page = await service.workspace(cursor.current);
      if (current !== generation.current) return;
      cursor.current = page.orders.at(-1);
      pages.current++;
      setHasMore(page.orders.length === 25);
      setData((previous) => (previous ? mergeWorkspace(previous, page) : page));
    } catch (e) {
      if (current === generation.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  async function loadOrder(id: string) {
    if (demo || !session) return;
    const current = generation.current;
    details.current.add(id);
    const page = await service.workspace(undefined, id);
    if (current === generation.current)
      setData((previous) => (previous ? mergeWorkspace(previous, page) : page));
  }
  async function loadNotifications() {
    if (demo || !data) return;
    const current = generation.current;
    const last = data.notifications.at(-1);
    const notifications = await service.notifications(last);
    if (current === generation.current)
      setData((previous) =>
        previous
          ? {
              ...previous,
              notifications: Array.from(
                new Map(
                  [...previous.notifications, ...notifications].map((n) => [n.id, n]),
                ).values(),
              ),
            }
          : previous,
      );
  }
  async function command(action: string, payload: Record<string, unknown> = {}) {
    if (demo)
      throw new Error('Sample preview is read-only. Connect Supabase and sign in to save changes.');
    const order = data?.orders.find((o) => o.id === payload.order_id);
    const result = await service.command(action, {
      ...payload,
      ...(order?.revision !== undefined ? { expected_revision: order.revision } : {}),
    });
    await refresh();
    return result;
  }
  const visible =
    data && !demo && data.role === 'tailor' && viewRole === 'customer'
      ? {
          ...data,
          role: 'customer' as const,
          orders: data.orders.filter((o) => o.customer_id === data.profile.id),
        }
      : data;
  return (
    <Context.Provider
      value={{
        authReady,
        session,
        draftScope: demo ? null : draftScope,
        data: visible,
        switchRole: () => {
          if (!demo && data?.profile.maker_status === 'approved')
            setViewRole(viewRole === 'customer' ? 'tailor' : 'customer');
        },
        demo,
        loading,
        error,
        refresh,
        loadMore,
        loadOrder,
        releaseOrder: (id) => {
          details.current.delete(id);
        },
        loadNotifications,
        hasMore,
        command,
        preview: (role: 'customer' | 'tailor' = 'customer') => {
          generation.current++;
          setDemo(true);
          setData(demoWorkspace(role));
          setError('');
        },
        exit: async () => {
          if (!demo) {
            // The auth listener clears the old workspace and its private drafts on SIGNED_OUT.
            const { error } = await client.auth.signOut({ scope: 'local' });
            // Remote revocation can fail after the SDK has cleared this device's session.
            if (error && identity.current) throw error;
            return;
          }
          generation.current++;
          setDraftScope(null);
          try {
            await clearVisualDrafts('development');
          } catch {
            setError('Local photo draft cleanup failed. Delete it from the styling trial.');
          }
          setDemo(false);
          setData(null);
          setSession(null);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useApp = () => useContext(Context);
export { service };
