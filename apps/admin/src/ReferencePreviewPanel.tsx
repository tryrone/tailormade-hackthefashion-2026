import React, { useEffect, useState } from 'react';
import {
  garmentWeights,
  inspectGarmentAsset,
  previewReviewChecks,
  referencePreviewStatus,
  type api,
  type GarmentAssetManifest,
  type ReferencePreviewJob,
} from '@tailormade/core';
import { sceneScript } from '../../mobile/src/body3d/bundle';
export function ReferencePreviewPanel({
  service,
  demo,
}: {
  service: ReturnType<typeof api>;
  demo: boolean;
}) {
  const [jobs, setJobs] = useState<ReferencePreviewJob[]>([]),
    [selected, setSelected] = useState(''),
    [checks, setChecks] = useState<Record<string, boolean>>({}),
    [evidence, setEvidence] = useState(''),
    [reason, setReason] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [more, setMore] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [manifest, setManifest] = useState<File | null>(null),
    [asset, setAsset] = useState(''),
    [rotation, setRotation] = useState(0),
    [reference, setReference] = useState('');
  const job = jobs.find((j) => j.id === selected);
  async function load(append = false) {
    const page = await service.referencePreviews(undefined, append ? jobs.at(-1) : undefined);
    setJobs((previous) =>
      append ? [...new Map([...previous, ...page.jobs].map((j) => [j.id, j])).values()] : page.jobs,
    );
    setMore(page.jobs.length === 25);
  }
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Preview action failed. Check administrator MFA and connectivity.',
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!demo) void run(() => load());
  }, [demo]);
  useEffect(() => {
    setChecks({});
    setEvidence('');
    setReason('');
    setFile(null);
    setManifest(null);
    setAsset('');
    setReference('');
    setRotation(0);
  }, [selected, job?.revision]);
  useEffect(() => {
    let active = true;
    if (!job) return;
    void service
      .workspace(undefined, job.order_id)
      .then(async (w) => {
        const a = w.attachments.find((a) => a.id === job.reference_id);
        if (a) {
          const url = await service.image(a.path);
          if (active) setReference(url);
        }
      })
      .catch(() => {});
    if (job.asset_path && job.asset_manifest)
      void (async () => {
        try {
          const bytes = await service.referenceAsset(job.asset_path!);
          inspectGarmentAsset(bytes, job.asset_manifest!, job.snapshot);
          const hash = Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer)),
          )
            .map((n) => n.toString(16).padStart(2, '0'))
            .join('');
          if (hash !== job.asset_hash) throw new Error('Garment hash mismatch.');
          let str = '';
          for (let i = 0; i < bytes.length; i += 16384)
            str += String.fromCharCode(...bytes.subarray(i, i + 16384));
          if (active) setAsset(btoa(str));
        } catch {
          if (active) setError('Candidate garment could not be validated.');
        }
      })();
    return () => {
      active = false;
    };
  }, [selected, job?.revision]);
  const html =
    job && asset
      ? `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob:"><style>html,body{margin:0;height:100%;background:#F0EFEB}</style></head><body><script>window.guideConfig=${JSON.stringify({ form: job.snapshot.form, reduced: true, rotation, preview: job.snapshot, referenceGarment: { base64: asset, weights: garmentWeights(job.asset_manifest!, job.snapshot) } }).replace(/</g, '\\u003c')}</script><script>${sceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
      : '';
  return (
    <article className="panel">
      <h2>Reference previews</h2>
      <p>
        Private preview preparation. Local template simulations and studio-prepared garments require
        reference, fit and device review before publication.
      </p>
      {demo ? (
        <p>Sign in with administrator MFA to review previews.</p>
      ) : (
        <>
          <button disabled={busy} onClick={() => void run(() => load())}>
            Refresh queue
          </button>
          {!selected ? (
            <>
              {jobs.map((j) => (
                <div className="list-row" key={j.id}>
                  <span>
                    {j.order_id.slice(-6)} · {referencePreviewStatus[j.status]} · attempt{' '}
                    {j.attempt}
                  </span>
                  <button onClick={() => setSelected(j.id)}>Review preview</button>
                </div>
              ))}
              {more && (
                <button disabled={busy} onClick={() => void run(() => load(true))}>
                  Load older previews
                </button>
              )}
              {!jobs.length && <p>No preview requests.</p>}
            </>
          ) : job ? (
            <>
              <button onClick={() => setSelected('')}>All previews</button>
              <h3>{referencePreviewStatus[job.status]}</h3>
              {reference && (
                <img
                  src={reference}
                  alt="Customer-approved outfit reference"
                  style={{ maxHeight: 260, maxWidth: '100%' }}
                />
              )}
              <p>{job.interpretation}</p>
              <p>Inferred: {job.inferred_details}</p>
              {job.design && (
                <details>
                  <summary>Confirmed template details</summary>
                  <pre>{JSON.stringify(job.design, null, 2)}</pre>
                </details>
              )}
              <p>
                Preparation:{' '}
                {job.pipeline === 'local_blender' ? 'Local Blender simulation' : 'Studio review'}
              </p>
              {job.generation_report && (
                <details>
                  <summary>Local simulation checks</summary>
                  <pre>{JSON.stringify(job.generation_report, null, 2)}</pre>
                </details>
              )}
              <p>
                Processor consent: {job.processor} · {job.consent_version}
              </p>
              <details>
                <summary>Immutable measurement snapshot (cm)</summary>
                <pre>{JSON.stringify(job.snapshot, null, 2)}</pre>
              </details>
              {job.status === 'queued' && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await service.command('reference_preview_prepare', {
                        job_id: job.id,
                        expected_revision: job.revision,
                      });
                      await load();
                    })
                  }
                >
                  Begin studio preparation
                </button>
              )}
              {job.status === 'review' && (
                <>
                  <p>
                    Use a garment-only GLB in the bundled hm08 A-pose. Version 2 manifests freeze
                    the simulated measurements and fit; version 1 uses reviewed calibration morphs.
                    Instructions: docs/local-garment-pipeline.md. Uploading does not publish it.
                  </p>
                  <label className="field">
                    Garment GLB
                    <input
                      type="file"
                      accept=".glb"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <label className="field">
                    Calibration manifest JSON
                    <input
                      type="file"
                      accept=".json"
                      onChange={(e) => setManifest(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <button
                    disabled={busy || !file || !manifest}
                    onClick={() =>
                      void run(async () => {
                        if (manifest!.size > 32768)
                          throw new Error('Manifest must be under 32 KB.');
                        const parsed = JSON.parse(await manifest!.text()) as GarmentAssetManifest;
                        await service.uploadReferenceAsset(job, await file!.arrayBuffer(), parsed);
                        await load();
                      })
                    }
                  >
                    Validate and attach candidate
                  </button>
                </>
              )}
              {html && (
                <>
                  <iframe
                    title="Candidate garment inspection"
                    sandbox="allow-scripts"
                    srcDoc={html}
                    style={{ width: '100%', height: 450, border: 0 }}
                  />
                  <button onClick={() => setRotation((r) => r + Math.PI / 2)}>
                    Rotate candidate 90°
                  </button>
                </>
              )}
              {job.status === 'review' && (
                <>
                  <fieldset>
                    <legend>Required visual and operational checks</legend>
                    {previewReviewChecks.map((key) => (
                      <label className="field" key={key}>
                        <span>
                          <input
                            type="checkbox"
                            checked={!!checks[key]}
                            onChange={(e) => setChecks((v) => ({ ...v, [key]: e.target.checked }))}
                          />
                          {job.asset_manifest?.version === 2 && key === 'all_fits'
                            ? 'saved fit checked (other fits require new simulation)'
                            : job.asset_manifest?.version === 2 && key === 'body_and_size_matrix'
                              ? 'saved body and measurements checked'
                              : key.replaceAll('_', ' ')}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <label className="field">
                    Evidence: front/back/sides, supported size/fit matrix and signed device results
                    <textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} />
                  </label>
                  <button
                    disabled={
                      busy ||
                      !asset ||
                      previewReviewChecks.some((k) => !checks[k]) ||
                      evidence.trim().length < 20
                    }
                    onClick={() =>
                      void run(async () => {
                        await service.command('reference_preview_review', {
                          job_id: job.id,
                          expected_revision: job.revision,
                          status: 'ready',
                          checks,
                          evidence,
                        });
                        await load();
                      })
                    }
                  >
                    Approve checked preview and notify customer
                  </button>
                  <label className="field">
                    Customer-visible reason if unavailable
                    <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
                  </label>
                  <button
                    disabled={busy || reason.trim().length < 10}
                    onClick={() =>
                      void run(async () => {
                        await service.command('reference_preview_review', {
                          job_id: job.id,
                          expected_revision: job.revision,
                          status: 'unavailable',
                          reason,
                        });
                        await load();
                      })
                    }
                  >
                    Mark unavailable and notify customer
                  </button>
                </>
              )}
              {job.reason && <p>{job.reason}</p>}
            </>
          ) : (
            <p>Preview no longer available. Refresh the queue.</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
