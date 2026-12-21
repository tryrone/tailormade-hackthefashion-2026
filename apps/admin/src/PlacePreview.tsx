import React, { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
export function PlacePreview({ client, placeId }: { client: SupabaseClient; placeId: string }) {
  const unavailable =
    'Google location is unavailable. Retry or confirm the address with the customer.';
  const [detail, setDetail] = useState<{
    formattedAddress?: string;
    attributions?: { provider: string; providerUri?: string }[];
    location?: { latitude: number; longitude: number };
  }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setDetail(undefined);
    setError('');
    setAttempt(0);
    setBusy(false);
  }, [placeId]);
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    setBusy(true);
    void client.functions
      .invoke(
        `places/v1/places/${encodeURIComponent(placeId)}?sessionToken=${crypto.randomUUID()}`,
        { method: 'GET', timeout: 12_000 },
      )
      .then(({ data, error }) => {
        if (!active) return;
        if (
          error ||
          data?.id !== placeId ||
          typeof data.formattedAddress !== 'string' ||
          !data.formattedAddress.trim()
        )
          setError(unavailable);
        else setDetail(data);
      })
      .catch(() => {
        if (active) setError(unavailable);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [client, placeId, attempt]);
  return (
    <div className="fine">
      <p>Google place reference: {placeId}</p>
      {!detail && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            setError('');
            setAttempt((value) => value + 1);
          }}
        >
          {busy
            ? 'Loading location…'
            : error
              ? 'Retry Google location'
              : 'Load current Google location'}
        </button>
      )}
      {error && <p role="status">{error}</p>}
      {detail && (
        <>
          <p>{detail.formattedAddress}</p>
          {detail.location && (
            <p>
              Location pin: {detail.location.latitude}, {detail.location.longitude}
            </p>
          )}
          {detail.attributions?.map((item, index) => (
            <p key={index}>
              {item.providerUri && /^https?:\/\//.test(item.providerUri) ? (
                <a href={item.providerUri} target="_blank" rel="noreferrer">
                  {item.provider}
                </a>
              ) : (
                item.provider
              )}
            </p>
          ))}
          <img src="/google-maps-attribution.png" alt="Google Maps" width="98" height="18" />
        </>
      )}
    </div>
  );
}
