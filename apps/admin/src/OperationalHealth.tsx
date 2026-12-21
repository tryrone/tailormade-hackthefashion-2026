import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
const labels: Record<string, string> = {
  push_failures: 'Push delivery needs review',
  email_failures: 'Email delivery needs review',
  deletion_failures: 'Account deletion needs review',
  unreconciled_payments: 'Payment reconciliation pending',
  late_payments: 'Late payment review pending',
  automatic_image_stalled: 'Image preparation stalled',
  automatic_image_retention_overdue: 'Image retention cleanup overdue',
  reference_preview_stalled: 'Garment preview preparation stalled',
  preview_review_overdue: 'Garment previews awaiting review',
  media_uploads_unreconciled: 'Media uploads need reconciliation',
  worker_failures: 'Background worker failures',
  worker_scheduler_silence: 'Scheduled workers are not checking in',
};
export function OperationalHealth({ client }: { client: SupabaseClient }) {
  const [health, setHealth] = useState<Record<string, unknown>>(),
    [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const { data, error } = await client.rpc('operator_health');
    if (error) {
      setError(
        'Operational health could not be checked. Retry before relying on background delivery.',
      );
      setHealth(undefined);
    } else {
      setHealth(data);
      setError('');
    }
  }, [client]);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (active) void refresh();
    };
    update();
    const timer = setInterval(update, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refresh]);
  const issues = Object.entries(health || {}).filter(
    ([key, value]) => key !== 'paid_ordering_enabled' && Number(value) > 0,
  );
  if (!error && !issues.length) return null;
  return (
    <aside className="operational-health" aria-label="Operational alerts">
      <details>
        <summary>
          <span role="status">
            {error ? 'Operational health unavailable' : 'Operations need attention'}
            {!error && (
              <small>
                {issues.length} alert {issues.length === 1 ? 'category' : 'categories'}
              </small>
            )}
          </span>
        </summary>
        <div className="operational-health-details">
          {error ? (
            <p>{error}</p>
          ) : (
            <ul>
              {issues.map(([key, count]) => (
                <li key={key}>
                  {labels[key] || key.replaceAll('_', ' ')}: {String(count)}
                </li>
              ))}
            </ul>
          )}
          <button className="secondary" onClick={() => void refresh()}>
            Refresh operational health
          </button>
        </div>
      </details>
    </aside>
  );
}
