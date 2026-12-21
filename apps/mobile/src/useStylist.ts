import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Crypto from 'expo-crypto';
import {
  stylistApi,
  emptyStyleWorkspace,
  type StyleWorkspace,
  type StyleQuery,
  mergeStylePage,
} from '@tailormade/core';
import { sampleStyleWorkspace, stylistErrorMessage } from './stylistPresentation';
import { client } from './client';
import { useApp } from './state';
export const stylistService = stylistApi(client, Crypto.randomUUID);
/** Same account-generation protection as the primary workspace. Preview never writes. */
export function useStylist(
  detailId?: string,
  query: Pick<StyleQuery, 'lookId' | 'savedOnly' | 'search' | 'category'> = {},
) {
  const { lookId, savedOnly, search, category } = query;
  const { data, demo } = useApp();
  const owner = data?.profile.id || '';
  const identity = JSON.stringify([owner, demo, detailId, lookId, savedOnly, search, category]);
  const current = useRef(identity);
  current.current = identity;
  const generation = useRef(0);
  const [result, setResult] = useState<{ identity: string; workspace: StyleWorkspace }>();
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const captured = identity,
      version = ++generation.current;
    current.current = captured;
    setLoading(true);
    setError('');
    try {
      const workspace = demo
        ? sampleStyleWorkspace(owner)
        : await stylistService.load(detailId, { lookId, savedOnly, search, category });
      if (current.current === captured && generation.current === version)
        setResult({ identity: captured, workspace });
    } catch (e) {
      if (current.current === captured && generation.current === version)
        setError(stylistErrorMessage(e));
    } finally {
      if (current.current === captured && generation.current === version) setLoading(false);
    }
  }, [identity, demo, detailId, lookId, savedOnly, search, category]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        current.current = '';
        generation.current++;
      };
    }, [refresh]),
  );
  const loadMore = async (kind: 'requests' | 'looks') => {
    const base = result?.identity === identity ? result.workspace : undefined;
    const cursor = kind === 'requests' ? base?.next_requests : base?.next_looks;
    if (!base || !cursor || loading || demo) return;
    const captured = identity,
      version = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const page = await stylistService.load(detailId, {
        lookId,
        savedOnly,
        search,
        category,
        ...(kind === 'requests' ? { requestsBefore: cursor } : { looksBefore: cursor }),
      });
      if (current.current === captured && generation.current === version)
        setResult({ identity: captured, workspace: mergeStylePage(base, page, kind) });
    } catch (e) {
      if (current.current === captured && generation.current === version)
        setError(stylistErrorMessage(e));
    } finally {
      if (current.current === captured && generation.current === version) setLoading(false);
    }
  };
  const command = async (action: string, payload: Record<string, unknown>) => {
    if (demo) throw new Error('Preview only. Sign in to save real changes.');
    const captured = identity;
    const response = await stylistService.command(action, payload);
    if (current.current !== captured)
      throw new Error('Your account changed. Open this screen again.');
    await refresh();
    return response;
  };
  return {
    workspace: result?.identity === identity ? result.workspace : emptyStyleWorkspace(),
    loading,
    error,
    refresh,
    loadMore,
    command,
  };
}
