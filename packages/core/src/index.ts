export * from './brandIdentity';
export * from './stylist';
export * from './previewLibrary';
export * from './designSystem';
export * from './outfitPreview';
export * from './avatarBody';
export * from './referencePreview';
export * from './garmentAsset';
export * from './garmentDesign';
export * from './reconstruction';
export * from './reconstructionAsset';
export * from './reconstructionJobs';
export type SupportTicket = {
  id: string;
  user_id: string;
  subject: string;
  status: 'open' | 'resolved';
  created_at: string;
};
export type SupportMessage = {
  id: string;
  ticket_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};
export type SupportPage = { tickets: SupportTicket[]; messages: SupportMessage[] };
import type { SupabaseClient } from '@supabase/supabase-js';
import { blobBytes } from './blobBytes';
export * from './measurements';
import type { Garment, MeasurementValues } from './measurements';
export type Profile = {
  id: string;
  name: string;
  maker_status: 'none' | 'pending' | 'approved' | 'rejected';
  disabled_at?: string | null;
  reminders: boolean;
  gender?: 'male' | 'female' | 'prefer_not_to_say';
  body_form?: 'masculine' | 'feminine';
};
export type MeasurementVersion = {
  id: string;
  values_cm: MeasurementValues;
  source: string;
  confirmed_at: string;
  body_form: 'masculine' | 'feminine';
};
export type MakerSettings = {
  user_id: string;
  studio_name: string;
  area: string;
  phone: string;
  categories: Garment[];
  capacity: number;
  paused: boolean;
  next_available: string | null;
  payout_name: string;
  payout_bank: string;
  payout_last4: string;
  alerts?: Record<string, boolean>;
  payout_verified: boolean;
};
export type MakerRequest = {
  id: string;
  maker_id: string;
  kind: string;
  body: string;
  status: string;
  response: string;
  created_at: string;
};
export type MakerPayment = {
  id: string;
  order_id: string;
  amount_kobo: number;
  materials_kobo: number | null;
  making_kobo: number | null;
  reference: string | null;
  created_at: string;
};
export type Order = {
  request_reference_id?: string | null;
  request_finalized_at?: string | null;
  inspiration_look_id?: string | null;
  inspiration_snapshot?: Pick<
    import('./stylist').StyleLook,
    'id' | 'title' | 'description' | 'category' | 'image_url' | 'updated_at'
  > | null;
  outfit_preview?: import('./outfitPreview').OutfitPreview | null;
  delivery_location?: import('./placeLocation').PlaceReference | null;
  revision?: number;
  reservation_expires_at?: string | null;
  measurement_review?: { notes: string; reviewer: string } | null;
  customer_context?: { gender?: string; body_form?: string; guide_version?: string };
  accepted_at?: string | null;
  id: string;
  customer_id: string;
  tailor_id: string | null;
  garment: Garment;
  title: string;
  brief: string;
  fit: string;
  preferences: string;
  budget_kobo: number;
  desired_date: string;
  address: string;
  status: string;
  created_at: string;
  measurement_snapshot: MeasurementValues | null;
  approved_spec: Specification | null;
  quote_id: string | null;
  tracking: string | null;
  delivered_at: string | null;
};
export type Specification = {
  fabric: string;
  colour: string;
  cut: string;
  fit: string;
  details: string;
  production_date: string;
  delivery_start: string;
  delivery_end: string;
};
export type Quote = {
  id: string;
  order_id: string;
  version: number;
  spec: Specification;
  fabric_kobo: number;
  making_kobo: number;
  service_kobo: number;
  delivery_kobo: number;
  total_kobo: number;
  status: string;
  created_at: string;
};
export type Message = {
  id: string;
  order_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};
export type Attachment = {
  id: string;
  order_id: string;
  path: string;
  kind: string;
  created_at: string;
};
export type Pilot = {
  enabled: boolean;
  makers_assessed: boolean;
  coverage: string;
  backup_operator?: string;
  inspection_location?: string;
  inspector: string;
  inspector_available: boolean;
  payments_ready: boolean;
  policies_reviewed: boolean;
  devices_verified: boolean;
  reserve_kobo: number;
  committed_kobo: number;
  capacity: number;
  budget_kobo: number;
};
export type Workspace = {
  maker_inspector?: string | null;
  maker_settings?: MakerSettings[];
  maker_requests?: MakerRequest[];
  maker_payments?: MakerPayment[];
  profile: Profile;
  role: 'customer' | 'tailor' | 'admin';
  measurement: MeasurementVersion | null;
  orders: Order[];
  quotes: Quote[];
  messages: Message[];
  attachments: Attachment[];
  notifications: {
    id: string;
    order_id: string | null;
    ticket_id?: string | null;
    preview_id?: string | null;
    body: string;
    created_at: string;
    read_at: string | null;
  }[];
  changes: { id: string; order_id: string; spec: Specification; reason: string; status: string }[];
  issues: {
    id: string;
    order_id: string;
    body: string;
    resolution: string | null;
    created_at: string;
  }[];
  events: {
    id: string;
    order_id: string;
    kind: string;
    detail: Record<string, unknown>;
    created_at: string;
  }[];
  pilot: Pilot | null;
  makers: Profile[];
  deletions: { id: string; user_id: string; status: string; created_at: string }[];
  metrics: Record<string, number>;
};
export function mergeWorkspace(base: Workspace, page: Workspace): Workspace {
  const merge = <T extends { id: string }>(a: T[], b: T[]) =>
    Array.from(new Map([...a, ...b].map((v) => [v.id, v])).values());
  return {
    ...page,
    orders: merge(base.orders, page.orders),
    quotes: merge(base.quotes, page.quotes),
    messages: merge(base.messages, page.messages),
    attachments: merge(base.attachments, page.attachments),
    changes: merge(base.changes, page.changes),
    issues: merge(base.issues, page.issues),
    events: merge(base.events, page.events),
    notifications: merge(base.notifications, page.notifications).sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
    ),
    maker_payments: merge(base.maker_payments ?? [], page.maker_payments ?? []),
  };
}
export const money = (kobo: number) =>
  new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(kobo / 100);
export function price(fabric: number, making: number, delivery: number, feePercent = 15) {
  for (const n of [fabric, making, delivery, feePercent])
    if (!Number.isFinite(n) || n < 0) throw new Error('Costs must be nonnegative numbers.');
  const service = Math.round(((fabric + making) * feePercent) / 100);
  return {
    fabric_kobo: fabric,
    making_kobo: making,
    service_kobo: service,
    delivery_kobo: delivery,
    total_kobo: fabric + making + service + delivery,
  };
}
export const policy = {
  fit: 'Report fit or workmanship issues within seven days of delivery; support can review exceptions. Your maker uses the measurements you confirm. We cover confirmed maker errors, including necessary alteration transport. Incorrect submitted measurements receive evidence-based operator review. Changes require explicit approval; changes requiring extra payment are deferred during the pilot. If a maker error cannot reasonably be corrected, we offer a remake or refund.',
  cancellation:
    'Cancel before materials purchase or work starts for a full refund. After either begins, only documented, nonrecoverable costs may be deducted. Applicable consumer rights remain unaffected.',
  privacy:
    'Measurements, images, and messages are private to you, relevant assigned makers, and authorised support. No marketing reuse. Request deletion in Account. Order records needed for unresolved orders or legal obligations are retained; other personal data is removed through the deletion review process. The operator must publish the applicable retention schedule before opening paid ordering.',
};
export function api(
  client: SupabaseClient,
  options: { randomUUID?: () => string; mediaTransport?: 'edge' } = {},
) {
  async function media(body: Record<string, unknown>) {
    const { data, error } = await client.functions.invoke('media', { body });
    if (error) throw error;
    if (!data || data.error) throw new Error('Media service unavailable');
    return data;
  }
  async function mediaUpload(
    bucket: string,
    path: string,
    bytes: ArrayBuffer,
    contentType: string,
  ) {
    if (options.mediaTransport !== 'edge') return false;
    const capability = await media({ action: 'capabilities' });
    if (capability.write_provider === 'supabase') return false;
    if (capability.write_provider !== 's3') throw new Error('Invalid media configuration');
    let binary = '';
    const values = new Uint8Array(bytes);
    for (let i = 0; i < values.length; i += 8192)
      binary += String.fromCharCode(...values.subarray(i, i + 8192));
    const result = await media({
      action: 'upload',
      bucket,
      path,
      content_type: contentType,
      base64: btoa(binary),
    });
    if (result.path !== path || result.provider !== 's3') throw new Error('Invalid media receipt');
    return true;
  }
  const pending = new Map<string, Record<string, unknown>>();
  return {
    async designAnalysis(input: {
      reference: string;
      request?: string;
      consent?: string;
      analysis?: string;
    }): Promise<{
      id: string;
      status: 'queued' | 'processing' | 'ready' | 'unavailable';
      result: {
        supported: boolean;
        explanation: string;
        design: import('./garmentDesign').GarmentDesign | null;
      } | null;
      model: string;
    }> {
      const { data, error } = await client.rpc('reference_design_analysis', input);
      if (error) throw error;
      return data;
    },
    async referencePreviewDetail(
      jobId: string,
    ): Promise<import('./referencePreview').ReferencePreviewJob> {
      const { data, error } = await client.rpc('reference_preview_detail', { job_id: jobId });
      if (error) throw error;
      return data;
    },
    async referencePreviews(
      orderId?: string,
      cursor?: { created_at: string; id: string },
    ): Promise<import('./referencePreview').ReferencePreviewPage> {
      const { data, error } = await client.rpc('reference_preview_page', {
        oid: orderId ?? null,
        before_time: cursor?.created_at ?? null,
        before_id: cursor?.id ?? null,
      });
      if (error) throw error;
      return data;
    },
    async referenceAsset(path: string): Promise<Uint8Array> {
      if (options.mediaTransport === 'edge') {
        const result = await media({ action: 'read', bucket: 'preview-assets', path });
        const response = await fetch(result.signed_url);
        if (!response.ok) throw new Error('Preview asset unavailable');
        return new Uint8Array(await response.arrayBuffer());
      }
      const { data, error } = await client.storage.from('preview-assets').download(path);
      if (error) throw error;
      return blobBytes(data);
    },
    async uploadReferenceAsset(
      job: import('./referencePreview').ReferencePreviewJob,
      bytes: ArrayBuffer,
      manifest: import('./referencePreview').GarmentAssetManifest,
    ) {
      // Validate before sending; the server repeats validation independently.
      const { inspectGarmentAsset } = await import('./garmentAsset');
      inspectGarmentAsset(new Uint8Array(bytes), manifest, job.snapshot);
      const path = `${job.order_id}/${job.id}/${(options.randomUUID ?? (() => globalThis.crypto.randomUUID()))()}.glb`;
      const s3 = await mediaUpload('preview-assets', path, bytes, 'model/gltf-binary');
      const { error } = s3
        ? { error: null }
        : await client.storage
            .from('preview-assets')
            .upload(path, bytes, { contentType: 'model/gltf-binary', upsert: false });
      if (error) throw error;
      const { data, error: validation } = await client.functions.invoke('reference-preview-asset', {
        body: { job_id: job.id, revision: job.revision, path, manifest },
      });
      if (validation)
        throw new Error(
          'Asset validation or registration failed. Refresh the review before retrying.',
        );
      return data as { hash: string };
    },
    async support(
      ticket?: string,
      cursor?: { created_at: string; id: string },
    ): Promise<SupportPage> {
      const { data, error } = await client.rpc('support_page', {
        ticket: ticket ?? null,
        before_time: cursor?.created_at ?? null,
        before_id: cursor?.id ?? null,
      });
      if (error) throw error;
      return data;
    },
    async workspace(
      cursor?: { created_at: string; id: string },
      detailId?: string,
    ): Promise<Workspace> {
      const { data, error } = await client.rpc('workspace_page', {
        page_before: cursor?.created_at ?? null,
        page_before_id: cursor?.id ?? null,
        page_size: 25,
        detail_id: detailId ?? null,
      });
      if (error) throw error;
      return data;
    },
    async notifications(cursor?: {
      created_at: string;
      id: string;
    }): Promise<Workspace['notifications']> {
      const { data, error } = await client.rpc('notification_page', {
        before_time: cursor?.created_at ?? null,
        before_id: cursor?.id ?? null,
      });
      if (error) throw error;
      return data;
    },
    async command(action: string, payload: Record<string, unknown> = {}): Promise<unknown> {
      const { expected_revision: _revision, ...input } = payload;
      const fingerprint = JSON.stringify([action, input]);
      const original = pending.get(fingerprint) ?? {
        ...payload,
        request_id:
          payload.request_id ?? (options.randomUUID ?? (() => globalThis.crypto.randomUUID()))(),
      };
      pending.set(fingerprint, original);
      const { data, error } = await client.rpc('command', {
        action,
        payload: original,
      });
      if (error) {
        if (['P0001', '42501', '23503', '23514'].includes(error.code)) pending.delete(fingerprint);
        throw error;
      }
      pending.delete(fingerprint);
      return data;
    },
    async checkout(orderId: string): Promise<string> {
      const { data, error } = await client.functions.invoke('checkout', {
        body: { order_id: orderId },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const detail = await context?.json().catch(() => null);
        throw new Error(detail?.error ?? error.message);
      }
      if (!data?.authorization_url) throw new Error('Checkout is unavailable. Contact support.');
      return data.authorization_url;
    },
    async upload(
      orderId: string,
      bytes: ArrayBuffer,
      type: string,
      kind: 'reference' | 'progress' | 'issue',
      attemptId?: string,
    ) {
      const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
      const mediaId = attemptId ?? (options.randomUUID ?? (() => globalThis.crypto.randomUUID()))();
      if (
        attemptId &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)
      )
        throw new Error('Invalid upload recovery identifier.');
      const path = `${orderId}/${mediaId}.${extension}`;
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(type) ||
        bytes.byteLength > 8 * 1024 * 1024
      )
        throw new Error('Choose a JPEG, PNG, or WebP under 8 MB.');
      const s3 = await mediaUpload('order-images', path, bytes, type);
      const { error } = s3
        ? { error: null }
        : await client.storage
            .from('order-images')
            .upload(path, bytes, { contentType: type, upsert: false });
      if (error) {
        if (
          String((error as { statusCode?: string }).statusCode) !== '409' &&
          !/already exists|duplicate/i.test(error.message)
        )
          throw error;
        // An uncertain upload may already exist. Reuse only byte-identical owned content.
        const existing = await client.storage.from('order-images').download(path);
        if (existing.error || !existing.data)
          throw new Error('Could not reconcile the uploaded reference.');
        const previous = await blobBytes(existing.data),
          next = new Uint8Array(bytes);
        if (previous.length !== next.length || previous.some((v, i) => v !== next[i]))
          throw new Error('The recovered upload differs. Choose the reference again.');
      }
      const { error: registerError } = await client.rpc('command', {
        action: 'attach',
        payload: { order_id: orderId, path, kind, request_id: mediaId },
      });
      if (registerError) {
        // A lost response may follow a committed registration. Never delete that image.
        if (!s3 && !error && ['P0001', '42501', '23503', '23514'].includes(registerError.code))
          await client.storage.from('order-images').remove([path]);
        throw registerError;
      }
      return path;
    },
    async image(path: string) {
      if (options.mediaTransport === 'edge') {
        const result = await media({ action: 'read', bucket: 'order-images', path });
        if (typeof result.signed_url !== 'string') throw new Error('Media link unavailable');
        return result.signed_url as string;
      }
      const { data, error } = await client.storage.from('order-images').createSignedUrl(path, 60);
      if (error) throw error;
      return data.signedUrl;
    },
  };
}

export {
  automaticImageConsent,
  automaticImageDisclosure,
  currentImageValue,
  imageBase64,
} from './automaticImage.ts';
export type { ImageJobStatus } from './automaticImage.ts';
export * from './automaticImageReview';

export * from './approximateModel';
