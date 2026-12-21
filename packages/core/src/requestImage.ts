import {
  approximateModelBinding,
  type ApproximateModelForm,
  type ApproximateModelShape,
} from './approximateModel.ts';
import {
  avatarBodyBinding,
  createAvatarBodySnapshot,
  type AvatarBodySnapshot,
} from './avatarBody.ts';
import type { ImageJobStatus } from './automaticImage.ts';

export type RequestImageModel =
  | { mode: 'stock'; form: ApproximateModelForm; shape: ApproximateModelShape }
  | { mode: 'measured'; measurement_version_id: string };
export type RequestImageContext = {
  order_id: string;
  owner_id: string;
  reference_id: string;
  reference_url: string | null;
  measurement_version_id: string | null;
  snapshot: AvatarBodySnapshot | null;
  attempt: null | {
    id: string;
    model: RequestImageModel;
    binding: Record<string, unknown>;
    source_hash: string;
    reference_hash: string;
    avatar_hash: string;
    consent_version: string;
    status: ImageJobStatus | 'expired';
    url: string | null;
    expires_at: string;
    code: string | null;
  };
};
/** Generate the binding from owned server data, never accept a client supplied body snapshot. */
export function requestImageBinding(
  model: RequestImageModel,
  rendererHash: string,
  measurement: { id: string; values_cm: unknown; body_form: unknown } | null,
) {
  if (typeof rendererHash !== 'string' || !/^[a-f0-9]{64}$/.test(rendererHash))
    throw new Error('Invalid renderer identity');
  if (model?.mode === 'stock' && Object.keys(model).sort().join(',') === 'form,mode,shape')
    return approximateModelBinding(model.form, rendererHash, model.shape);
  if (
    model?.mode !== 'measured' ||
    Object.keys(model).sort().join(',') !== 'measurement_version_id,mode' ||
    !measurement ||
    model.measurement_version_id !== measurement.id
  )
    throw new Error('Use the measurements saved with this request');
  const body = createAvatarBodySnapshot(measurement.values_cm, measurement.body_form);
  if (body.status !== 'ready')
    throw new Error('These saved measurements cannot make a model. Choose a standard model.');
  return avatarBodyBinding(body.snapshot, rendererHash);
}
export function requestImageStatus(status: ImageJobStatus | 'expired') {
  switch (status) {
    case 'uploading':
      return 'Pictures need to finish sending';
    case 'queued':
      return 'Waiting to make your picture';
    case 'submitting':
    case 'waiting':
    case 'polling':
      return 'Making your picture';
    case 'ready':
      return 'Your picture is ready';
    case 'uncertain':
      return 'We could not confirm the picture result';
    case 'cancelled':
      return 'Picture cancelled';
    case 'expired':
      return 'This picture has expired';
    case 'failed':
      return 'The picture could not be made';
  }
}
/** Owner/order changes invalidate synchronous render and in-flight continuations. */
export function requestImageScope(owner: string | undefined, order: string, demo: boolean) {
  return JSON.stringify([owner ?? null, order, demo]);
}
export function matchingRequestImage(
  context: RequestImageContext | null,
  owner: string | undefined,
  order: string,
) {
  return context && context.owner_id === owner && context.order_id === order ? context : null;
}
