import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
type Preview = {
  eligible: boolean;
  holds: string[];
  images: number;
  orders: number;
  policy_reviewed: boolean;
  job?: {
    status: string;
    attempts: number;
    identity_removed: boolean;
    storage_removed: boolean;
    data_removed: boolean;
    last_error?: string;
  } | null;
};
export function DeletionPanel({
  client,
  requests,
  demo,
}: {
  client: SupabaseClient;
  requests: { id: string; user_id: string; status: string }[];
  demo: boolean;
}) {
  const [previews, setPreviews] = useState<Record<string, Preview>>({}),
    [policy, setPolicy] = useState(''),
    [confirm, setConfirm] = useState(''),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function act(id: string, operation: string) {
    if (demo || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data, error } = await client.rpc('deletion_control', {
        request: id,
        operation,
        policy,
        hold_reason: reason,
      });
      if (error) throw error;
      setPreviews((v) => ({ ...v, [id]: data }));
      setConfirm('');
    } catch (e) {
      setError(
        typeof e === 'object' && e && 'message' in e
          ? String(e.message)
          : 'Deletion operation failed',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="panel">
      <h2>Verified account deletion</h2>
      <p>
        Review eligibility and the storage inventory before starting irreversible cleanup. Required
        financial records retain an anonymized account key.
      </p>
      <label className="field">
        Reviewed retention policy reference
        <input value={policy} onChange={(e) => setPolicy(e.target.value)} />
      </label>
      <label className="field">
        Legal hold reason
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="field">
        Type the request ID to execute cleanup
        <input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {requests.map((r) => {
        const p = previews[r.id];
        return (
          <div key={r.id} className="panel">
            <strong>{r.user_id}</strong>
            <p>
              Request {r.id} · {r.status}
            </p>
            <button
              disabled={demo || busy || r.status === 'completed'}
              onClick={() => void act(r.id, 'preview')}
            >
              Preview cleanup
            </button>
            {p && (
              <>
                <p>
                  {p.orders} orders · {p.images} images · {p.eligible ? 'Eligible' : 'Blocked'}
                </p>
                {p.holds.map((h) => (
                  <p key={h}>{h}</p>
                ))}
                <p>Policy reviewed: {p.policy_reviewed ? 'Yes' : 'No'}</p>
                {p.job && (
                  <p>
                    Job {p.job.status} · attempts {p.job.attempts} · identity{' '}
                    {String(p.job.identity_removed)} · storage {String(p.job.storage_removed)} ·
                    data {String(p.job.data_removed)} {p.job.last_error}
                  </p>
                )}
                <button
                  disabled={
                    busy ||
                    !p.eligible ||
                    !p.policy_reviewed ||
                    policy.trim().length < 10 ||
                    confirm !== r.id
                  }
                  onClick={() => void act(r.id, 'execute')}
                >
                  Queue verified deletion
                </button>
                <button
                  disabled={busy || reason.trim().length < 10}
                  onClick={() => void act(r.id, 'hold')}
                >
                  Place legal hold
                </button>
                <button disabled={busy} onClick={() => void act(r.id, 'release_hold')}>
                  Release legal hold
                </button>
              </>
            )}
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
