import React, { useEffect, useState } from 'react';
import * as Crypto from 'expo-crypto';
import type { PlaceLocation } from '../../../packages/core/src/placeLocation';
import { useApp } from './state';
import { placeFromDetails } from './placeDetails';
import { GoogleAttribution } from './GoogleAttribution';
import { Button, Notice, Txt } from './ui';

/** Google details are intentionally component-local and never written to a draft or database. */
export function PlacePreview({ placeId, initial }: { placeId: string; initial?: PlaceLocation }) {
  const { session } = useApp();
  const [detail, setDetail] = useState<PlaceLocation | undefined>(initial);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setDetail(initial?.place_id === placeId ? initial : undefined);
    setError('');
    if (initial?.place_id === placeId && !retry) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setError('Location preview timed out. Retry when connected.');
      controller.abort();
    }, 12000);
    void fetch(
      `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/places/v1/places/${encodeURIComponent(placeId)}?sessionToken=${Crypto.randomUUID()}`,
      {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${session?.access_token || ''}`,
          apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
        },
      },
    )
      .then(async (response) => {
        if (!response.ok)
          throw new Error('Location preview is unavailable. Your entered address is still usable.');
        const value = placeFromDetails(await response.json(), placeId);
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Location preview is unavailable. Your entered address is still usable.');
        else if (controller.signal.reason?.name === 'TimeoutError')
          setError('Location preview timed out. Retry when connected.');
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [placeId, initial, retry, session?.access_token]);
  return (
    <>
      {detail ? (
        <>
          <Txt style={{ fontWeight: '600' }}>{detail.place_name}</Txt>
          <Txt muted variant="supporting">
            {detail.formatted_address}
          </Txt>
          <GoogleAttribution attributions={detail.attributions} />
        </>
      ) : error ? (
        <>
          <Notice>{error}</Notice>
          <Button secondary title="Retry location preview" onPress={() => setRetry((n) => n + 1)} />
        </>
      ) : (
        <Txt muted>Loading location preview…</Txt>
      )}
    </>
  );
}
