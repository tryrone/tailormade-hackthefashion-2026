import React, { useEffect, useRef, useState } from 'react';
import { service } from './state';
import { Button, Notice, Txt } from './ui';
import { CheckRow } from './OutfitUI';
import type { GarmentDesign } from '@tailormade/core';
import * as Crypto from 'expo-crypto';

/** Separate external-processing consent precedes every new reference analysis. */
export function DesignAnalysis({
  reference,
  onResult,
}: {
  reference: string;
  onResult: (id: string, design: GarmentDesign | null) => void;
}) {
  const [consent, setConsent] = useState(false);
  const [job, setJob] = useState<Awaited<ReturnType<typeof service.designAnalysis>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(Crypto.randomUUID());
  const delivered = useRef('');
  const callback = useRef(onResult);
  callback.current = onResult;
  useEffect(() => {
    setConsent(false);
    setJob(null);
    setError('');
    request.current = Crypto.randomUUID();
    delivered.current = '';
    callback.current('', null);
  }, [reference]);
  useEffect(() => {
    if (!job || !['queued', 'processing'].includes(job.status)) return;
    let active = true;
    const timer = setInterval(() => {
      void service
        .designAnalysis({ reference, analysis: job.id })
        .then((next) => {
          if (!active) return;
          setJob(next);
          if (next.status === 'ready' && next.id !== delivered.current) {
            delivered.current = next.id;
            callback.current(next.id, next.result?.supported ? next.result.design : null);
          }
        })
        .catch(() => {
          if (active)
            setError('Could not refresh image analysis. Please return to this screen to retry.');
        });
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [job?.id, job?.status, reference]);
  return (
    <>
      <Txt muted>
        OpenAI can suggest clothing details from your reference. Review and edit every suggestion
        before generating your 3D preview.
      </Txt>
      {!job && (
        <>
          <CheckRow
            label="Allow OpenAI to analyse this reference photo"
            description="Your photo, including any person pictured, is sent to OpenAI for clothing analysis. We do not send your measurements or use the person as your mannequin. Provider retention policies apply. You can configure the supported design yourself instead."
            checked={consent}
            onChange={setConsent}
          />
          <Button
            secondary
            title={busy ? 'Starting analysis…' : 'Suggest details from photo'}
            disabled={!consent || busy}
            onPress={async () => {
              setBusy(true);
              setError('');
              try {
                setJob(
                  await service.designAnalysis({
                    reference,
                    request: request.current,
                    consent: 'openai-design-v1',
                  }),
                );
              } catch {
                setError(
                  'Could not start analysis. Retry safely or choose supported details yourself.',
                );
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
      {job && ['queued', 'processing'].includes(job.status) && (
        <Txt>Reading your outfit reference… You can leave this screen.</Txt>
      )}
      {job?.status === 'ready' && (
        <Notice>
          {job.result?.explanation}
          {!job.result?.supported
            ? ' Choose supported changes below or continue your order without a preview.'
            : ' Review the suggested details below.'}
        </Notice>
      )}
      {job?.status === 'unavailable' && (
        <Notice>
          Photo analysis could not complete. You can still choose supported details yourself.
        </Notice>
      )}
      {!!error && <Notice>{error}</Notice>}
    </>
  );
}
