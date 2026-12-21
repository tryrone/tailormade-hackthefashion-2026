import { mediaStore } from './mediaStore.ts';
import { automaticImageConsent, pngBytes } from '../../../packages/core/src/automaticImage.ts';
import { createAvatarBodySnapshot } from '../../../packages/core/src/avatarBody.ts';
import { requestImageBinding } from '../../../packages/core/src/requestImage.ts';
import { normalizeRequestImage } from './requestImageSource.ts';
const uuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
async function digest(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
/** Called only after verified active account authentication. All storage is service-only. */
export async function requestImageAction(
  db: any,
  user: { id: string },
  body: any,
  cfg: any,
  enabled: boolean,
) {
  if (!uuid(body.order_id)) throw new Error('Open the picture from your saved request.');
  const { data: order, error: orderError } = await db
    .from('orders')
    .select(
      'id,customer_id,request_reference_id,request_finalized_at,request_measurement_version_id',
    )
    .eq('id', body.order_id)
    .eq('customer_id', user.id)
    .single();
  if (orderError || !order || !order.request_finalized_at || !order.request_reference_id)
    throw new Error(
      'A finalized request with its original photo is required. Your price request is unchanged.',
    );
  const { data: reference, error: referenceError } = await db
    .from('attachments')
    .select('id,path')
    .eq('id', order.request_reference_id)
    .eq('order_id', order.id)
    .eq('kind', 'reference')
    .eq('uploader_id', user.id)
    .single();
  if (referenceError || !reference) throw new Error('The original request photo is unavailable.');
  const { data: saved, error: savedError } = await db
    .from('request_image_previews')
    .select('*')
    .eq('order_id', order.id)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (savedError)
    throw new Error(
      'Your saved picture status could not be checked. No new picture was submitted.',
    );
  if (saved && (saved.reference_id !== reference.id || saved.reference_path !== reference.path))
    throw new Error(
      'The original request reference changed. This picture cannot be shown with a different photo.',
    );
  let measurement: any = null;
  const measurementId = saved?.measurement_version_id ?? order.request_measurement_version_id;
  if (measurementId) {
    const { data, error } = await db
      .from('measurement_versions')
      .select('id,values_cm,body_form')
      .eq('id', measurementId)
      .eq('user_id', user.id)
      .single();
    if (!error) measurement = data;
  }
  let attempt = saved;
  const bucket = mediaStore(db, 'automatic-images', user.id);
  if (body.action === 'request_create') {
    const fields = [
      'action',
      'order_id',
      'avatar',
      'model',
      'renderer_hash',
      'consent',
      'consent_version',
    ];
    if (Object.keys(body).some((k) => !fields.includes(k)))
      throw new Error('Picture options are controlled by the service.');
    if (
      body.consent !== true ||
      body.consent_version !== automaticImageConsent ||
      body.consent_version !== cfg.consent_version
    )
      throw new Error('Review and agree to the current external-processing disclosure.');
    const binding = requestImageBinding(body.model, body.renderer_hash, measurement);
    const avatar = pngBytes(body.avatar);
    const ah = await digest(avatar),
      bh = await digest(new TextEncoder().encode(JSON.stringify(binding)));
    if (saved) {
      // Refresh/retry the exact reserved inputs only. Cancelled/expired/ready never reserve again.
      if (
        saved.avatar_hash !== ah ||
        saved.binding_hash !== bh ||
        saved.model.mode !== body.model.mode ||
        saved.model.form !== body.model.form ||
        saved.model.shape !== body.model.shape ||
        saved.model.measurement_version_id !== body.model.measurement_version_id ||
        saved.consent_version !== body.consent_version
      )
        throw new Error(
          'This request already has a different frozen picture attempt. Open its saved status.',
        );
      const { data: existing } = await db
        .from('automatic_image_jobs')
        .select('status')
        .eq('id', saved.job_id)
        .eq('owner_id', user.id)
        .maybeSingle();
      if (!existing || existing.status !== 'uploading') return context();
    }
    if (!enabled)
      throw new Error(
        'Picture generation is not activated. Your saved request and price are still available.',
      );
    const { data: source, error: download } = await mediaStore(db, 'order-images').download(
      reference.path,
    );
    if (download || !source || source.size > 12 * 1024 * 1024)
      throw new Error('The original request photo could not be loaded.');
    const sourceBytes = new Uint8Array(await source.arrayBuffer()),
      sourceHash = await digest(sourceBytes);
    const { data: draft, error: draftError } = await db
      .from('request_drafts')
      .select('payload')
      .eq('id', order.id)
      .eq('customer_id', user.id)
      .single();
    if (draftError || !draft || draft.payload.reference_sha256 !== sourceHash)
      throw new Error(
        'The saved request photo does not match its frozen reference. No picture was submitted.',
      );
    const normalized = await normalizeRequestImage(sourceBytes),
      rh = await digest(normalized);
    const { data: reserved, error: reserveError } = await db.rpc('reserve_request_image', {
      jid: saved?.job_id ?? crypto.randomUUID(),
      uid: user.id,
      oid: order.id,
      rid: reference.id,
      source_hash: sourceHash,
      rh,
      ah,
      bh,
      b: binding,
      model: body.model,
      mid: body.model.mode === 'measured' ? measurement.id : null,
      consent: body.consent_version,
    });
    const job = Array.isArray(reserved) ? reserved[0] : reserved;
    if (reserveError || !job)
      throw new Error(
        'This picture could not be reserved. Check this request again before trying.',
      );
    // Another device may have won the same-order lock; use the ID the server reserved.
    attempt = {
      order_id: order.id,
      owner_id: user.id,
      job_id: job.id,
      reference_id: reference.id,
      reference_path: reference.path,
      measurement_version_id: body.model.mode === 'measured' ? measurement.id : null,
      source_hash: sourceHash,
      reference_hash: rh,
      avatar_hash: ah,
      binding_hash: bh,
      binding,
      model: body.model,
      consent_version: body.consent_version,
      expires_at: job.expires_at,
    };
    if (job.status === 'uploading') {
      for (const [name, bytes] of [
        ['reference', normalized],
        ['avatar', avatar],
      ] as const) {
        const path = `${user.id}/${job.id}/${name}.png`;
        const { error } = await bucket.upload(path, bytes, {
          contentType: 'image/png',
          upsert: false,
        });
        if (error) {
          const { data: old } = await bucket.download(path);
          if (
            !old ||
            old.size !== bytes.length ||
            (await digest(new Uint8Array(await old.arrayBuffer()))) !== (await digest(bytes))
          )
            throw new Error('Pictures did not finish sending. Reopen this same request to check.');
        }
      }
      const { error } = await db
        .from('automatic_image_jobs')
        .update({ status: 'queued', lease_until: null })
        .eq('id', job.id)
        .eq('owner_id', user.id)
        .eq('status', 'uploading');
      if (error)
        throw new Error(
          'Picture submission is unconfirmed. Check this request; do not start another.',
        );
    }
  } else if (body.action === 'request_cancel') {
    if (attempt) {
      const { error } = await db
        .from('automatic_image_jobs')
        .update({ status: 'cancelled', token: null })
        .eq('id', attempt.job_id)
        .eq('owner_id', user.id)
        .in('status', ['uploading', 'queued', 'submitting', 'waiting', 'polling', 'uncertain']);
      if (error)
        throw new Error('Cancellation could not be confirmed. Check this same request again.');
    }
  } else if (body.action !== 'request_context') throw new Error('Unknown picture action.');
  return context();

  async function context() {
    let result: any = null;
    if (attempt) {
      const { data: job, error } = await db
        .from('automatic_image_jobs')
        .select('id,status,result_path,expires_at,code')
        .eq('id', attempt.job_id)
        .eq('owner_id', user.id)
        .maybeSingle();
      if (error) throw new Error('Picture status could not be checked.');
      const expired = !job || Date.parse(job.expires_at) <= Date.now();
      let url = null;
      if (!expired && job.status === 'ready' && job.result_path) {
        const { data, error } = await bucket.createSignedUrl(job.result_path, 60);
        if (error) throw new Error('The picture link could not be refreshed.');
        url = data?.signedUrl ?? null;
      }
      result = {
        id: attempt.job_id,
        model: attempt.model,
        binding: attempt.binding,
        source_hash: attempt.source_hash,
        reference_hash: attempt.reference_hash,
        avatar_hash: attempt.avatar_hash,
        consent_version: attempt.consent_version,
        status: expired ? 'expired' : job.status,
        url,
        expires_at: attempt.expires_at,
        code: job?.code ?? null,
      };
    }
    const { data: photo } = await mediaStore(db, 'order-images').createSignedUrl(
      reference.path,
      60,
    );
    const body = measurement
      ? createAvatarBodySnapshot(measurement.values_cm, measurement.body_form)
      : null;
    return {
      order_id: order.id,
      owner_id: user.id,
      reference_id: reference.id,
      reference_url: photo?.signedUrl ?? null,
      measurement_version_id: measurement?.id ?? null,
      snapshot: body?.status === 'ready' ? body.snapshot : null,
      attempt: result,
    };
  }
}
