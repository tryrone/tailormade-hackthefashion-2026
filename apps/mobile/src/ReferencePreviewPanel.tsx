import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import * as Crypto from 'expo-crypto';
import {
  garmentWeights,
  inspectGarmentAsset,
  referencePreviewStatus,
  type ReferencePreviewJob,
} from '@tailormade/core';
import { ScreenHeading, TaskSection } from './DesignSystem';
import { OutfitPreview } from './OutfitPreview';
import { OutfitViewer } from './OutfitViewer';
import { service } from './state';
import { Button, Notice, Txt } from './ui';

export function ReferencePreviewPanel({
  orderId,
  previewId,
}: {
  orderId: string;
  previewId?: string;
}) {
  const [jobs, setJobs] = useState<ReferencePreviewJob[] | null>(null);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [opened, setOpened] = useState<ReferencePreviewJob | null>(null);
  const [asset, setAsset] = useState<{ job: ReferencePreviewJob; base64: string } | null>(null);
  const [assetError, setAssetError] = useState('');
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const handled = useRef('');
  const request = useRef(0);
  const focused = useIsFocused();

  const load = useCallback(
    async (cursor?: ReferencePreviewJob) => {
      const sequence = ++request.current;
      try {
        const page = await service.referencePreviews(orderId, cursor);
        const results = page.jobs;
        const hasMoreResults = results.length === 25;
        if (!cursor && previewId && !results.some((job) => job.id === previewId)) {
          const detail = await service.referencePreviewDetail(previewId);
          if (detail.order_id !== orderId) throw new Error('Preview belongs to another outfit.');
          results.unshift(detail);
        }
        if (request.current !== sequence) return;
        setJobs((previous) =>
          cursor && previous
            ? [...new Map([...previous, ...results].map((job) => [job.id, job])).values()]
            : results,
        );
        setHasMore(hasMoreResults);
        setError('');
      } catch {
        if (request.current === sequence) setError('Saved previews could not be loaded.');
      }
    },
    [orderId, previewId],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!focused || !foreground) return;
    void load();
    return () => {
      request.current++;
    };
  }, [focused, foreground, load]);

  const pending = jobs?.some((job) => ['queued', 'processing', 'review'].includes(job.status));
  useEffect(() => {
    if (!pending || !focused || !foreground) return;
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [pending, focused, foreground, load]);

  useEffect(() => {
    if (!previewId || handled.current === previewId || !focused || !foreground) return;
    const job = jobs?.find((entry) => entry.id === previewId && entry.status === 'ready');
    if (job) {
      handled.current = previewId;
      setOpened(job);
    }
  }, [previewId, jobs, focused, foreground]);

  useEffect(() => {
    let active = true;
    setAsset(null);
    setAssetError('');
    if (opened) {
      const job = opened;
      void (async () => {
        try {
          if (!job.asset_path || !job.asset_manifest || !job.asset_hash)
            throw new Error('Asset is missing.');
          const bytes = await service.referenceAsset(job.asset_path);
          const digest = await Crypto.digest(
            Crypto.CryptoDigestAlgorithm.SHA256,
            new Uint8Array(bytes),
          );
          const hash = Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, '0'),
          ).join('');
          if (hash !== job.asset_hash) throw new Error('Garment integrity check failed.');
          inspectGarmentAsset(bytes, job.asset_manifest, job.snapshot);
          const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
          let base64 = '';
          for (let i = 0; i < bytes.length; i += 3) {
            const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
            base64 +=
              alphabet[(n >>> 18) & 63] +
              alphabet[(n >>> 12) & 63] +
              (i + 1 < bytes.length ? alphabet[(n >>> 6) & 63] : '=') +
              (i + 2 < bytes.length ? alphabet[n & 63] : '=');
          }
          if (active) setAsset({ job, base64 });
        } catch {
          if (active)
            setAssetError(
              'The reviewed garment could not be loaded safely. Your request is still available.',
            );
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [opened]);

  // A fetched notification result may precede the normal history page. Paginate from its last row.
  const cursor = jobs?.at(-1);
  return (
    <View style={{ gap: 12 }}>
      <ScreenHeading
        title="Saved 3D preview"
        subtitle="Uses the measurements saved with this request."
      />
      {error ? (
        <>
          <Notice error>{error}</Notice>
          <Button secondary title="Refresh saved previews" onPress={() => load()} />
        </>
      ) : !jobs ? (
        <Notice>Opening saved previews…</Notice>
      ) : jobs.length === 0 ? (
        <Notice>There are no saved 3D previews for this request.</Notice>
      ) : (
        <>
          {jobs.map((job) => (
            <TaskSection key={job.id}>
              <Txt variant="section">{referencePreviewStatus[job.status]}</Txt>
              <Txt muted variant="supporting">
                {job.interpretation}
              </Txt>
              {Boolean(job.reason) && ['unavailable', 'cancelled'].includes(job.status) && (
                <Txt muted variant="supporting">
                  {job.reason}
                </Txt>
              )}
              {job.status === 'ready' && (
                <Button secondary title="View preview" onPress={() => setOpened(job)} />
              )}
            </TaskSection>
          ))}
          {hasMore && cursor && (
            <Button secondary title="Load older previews" onPress={() => load(cursor)} />
          )}
        </>
      )}
      <OutfitViewer open={!!opened} onClose={() => setOpened(null)}>
        <Txt muted variant="caption">
          Uses the original request measurements.
        </Txt>
        {assetError ? (
          <Notice error>{assetError}</Notice>
        ) : asset && asset.job === opened && opened.asset_manifest ? (
          <OutfitPreview
            large
            value={opened.snapshot}
            referenceGarment={{
              base64: asset.base64,
              weights: garmentWeights(opened.asset_manifest, opened.snapshot),
            }}
          />
        ) : (
          <Txt>Loading reviewed garment…</Txt>
        )}
      </OutfitViewer>
    </View>
  );
}
