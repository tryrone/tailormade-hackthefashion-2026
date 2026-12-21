// Privileged, bounded maintenance only. AWS credentials stay in Edge server secrets.
import { serviceAuthorized } from '../_shared/serviceAuth.ts';
import { env, service } from '../_shared/platform.ts';
import { boundedBytes } from '../_shared/mediaBytes.ts';
import {
  dryRunMigration,
  maintenancePorts,
  migrateMedia,
} from '../../../scripts/media-maintenance.ts';
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
export async function handler(req: Request) {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (!(await serviceAuthorized(req))) return reply({ error: 'Unauthorized' }, 401);
  if (Deno.env.get('MEDIA_MAINTENANCE_READY') !== 'true')
    return reply({ error: 'Maintenance disabled' }, 503);
  try {
    const body = JSON.parse(new TextDecoder().decode(await boundedBytes(req, 4096)));
    const db = service(),
      ports = maintenancePorts();
    if (body.action === 'plan') {
      if (Object.keys(body).some((key) => !['action', 'after_bucket', 'after_path'].includes(key)))
        return reply({ error: 'Unsupported input' }, 400);
      const after_bucket = body.after_bucket ?? null,
        after_path = body.after_path ?? null;
      if (
        (after_bucket !== null && typeof after_bucket !== 'string') ||
        (after_path !== null && typeof after_path !== 'string')
      )
        return reply({ error: 'Invalid cursor' }, 400);
      const { data: rows, error } = await db.rpc('media_maintenance_inventory', {
        after_bucket,
        after_path,
        page_limit: 2,
      });
      if (error || !Array.isArray(rows)) throw new Error('Inventory unavailable');
      const eligible = [],
        excluded = [];
      for (const row of rows) {
        let reason =
          row.logical_bucket === 'style-references'
            ? 'supabase_only_bucket'
            : row.pending_intent
              ? 'pending_upload'
              : !row.legacy_source
                ? 'no_legacy_source'
                : row.provider === 's3'
                  ? 'already_mapped'
                  : !row.owner_id
                    ? 'unattributed_owner'
                    : null;
        if (!reason) {
          const check = await db.rpc('media_migration_eligible', {
            lb: row.logical_bucket,
            lp: row.logical_path,
            uid: row.owner_id,
          });
          if (check.error || check.data !== true) reason = 'ineligible_owner_or_retention';
        }
        if (reason) {
          excluded.push({ bucket: row.logical_bucket, path: row.logical_path, reason });
          continue;
        }
        eligible.push({
          logicalBucket: row.logical_bucket,
          logicalPath: row.logical_path,
          ownerId: row.owner_id,
          contentType: row.content_type ?? row.legacy_source.metadata?.mimetype,
          sourceId: row.legacy_source.id,
          sourceUpdatedAt: row.legacy_source.updated_at,
        });
      }
      const manifest = await dryRunMigration(
        eligible,
        { bucket: env('MEDIA_S3_BUCKET'), prefix: env('MEDIA_S3_PREFIX') },
        ports,
      );
      const saved = await db
        .from('media_migration_batches')
        .insert({ manifest })
        .select('id,expires_at')
        .single();
      if (saved.error || !saved.data) throw new Error('Manifest persistence failed');
      const last = rows.at(-1);
      return reply({
        batch_id: saved.data.id,
        expires_at: saved.data.expires_at,
        count: manifest.entries.length,
        bytes: manifest.totalBytes,
        excluded,
        next:
          rows.length === 2
            ? { after_bucket: last.logical_bucket, after_path: last.logical_path }
            : null,
      });
    }
    if (body.action === 'execute') {
      if (
        Object.keys(body).some((key) => !['action', 'batch_id'].includes(key)) ||
        typeof body.batch_id !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(body.batch_id)
      )
        return reply({ error: 'Invalid batch' }, 400);
      if (Deno.env.get('MEDIA_MAINTENANCE_EXECUTION_APPROVED') !== 'true')
        return reply({ error: 'Execution disabled' }, 503);
      const saved = await db
        .from('media_migration_batches')
        .select('manifest,expires_at')
        .eq('id', body.batch_id)
        .single();
      if (saved.error || !saved.data || Date.parse(saved.data.expires_at) <= Date.now())
        return reply({ error: 'Batch unavailable or expired' }, 409);
      const manifest = saved.data.manifest;
      if (
        !Array.isArray(manifest.entries) ||
        manifest.entries.length > 2 ||
        !Number.isSafeInteger(manifest.totalBytes) ||
        manifest.totalBytes < 0 ||
        manifest.totalBytes > 20 * 1024 * 1024 ||
        manifest.entries.some(
          (item: any) =>
            item.target.bucket !== env('MEDIA_S3_BUCKET') ||
            item.target.key !==
              `${env('MEDIA_S3_PREFIX')}/${item.logicalBucket}/${item.logicalPath}`,
        )
      )
        return reply({ error: 'Batch destination mismatch' }, 409);
      const receipts = await migrateMedia({ manifest, ...ports, approved: true });
      return reply({ batch_id: body.batch_id, receipts });
    }
    return reply({ error: 'Unsupported action' }, 400);
  } catch {
    return reply({ error: 'Maintenance unconfirmed; inspect batch and retry same identity' }, 409);
  }
}
if (import.meta.main) Deno.serve(handler);
