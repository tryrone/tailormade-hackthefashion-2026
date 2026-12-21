/** Illustration choices, never inferred from or fitted to customer measurements. */
export type ApproximateModelForm = 'feminine' | 'masculine';
export const approximateModelShapes = [
  'standard',
  'fuller-bust',
  'fuller-hips',
  'fuller-hips-and-seat',
  'curvier',
  'broader-shoulders',
  'fuller-torso',
] as const;
export type ApproximateModelShape = (typeof approximateModelShapes)[number];
const feminineShapes: readonly ApproximateModelShape[] = [
  'standard',
  'fuller-bust',
  'fuller-hips',
  'fuller-hips-and-seat',
  'curvier',
];
const masculineShapes: readonly ApproximateModelShape[] = [
  'standard',
  'broader-shoulders',
  'fuller-torso',
];
export function approximateModelShapesFor(
  form: ApproximateModelForm,
): readonly ApproximateModelShape[] {
  if (form === 'feminine') return feminineShapes;
  if (form === 'masculine') return masculineShapes;
  throw new Error('Choose a supported illustration model');
}
export function approximateModelShapeLabel(shape: ApproximateModelShape): string {
  return {
    standard: 'Standard shape',
    'fuller-bust': 'Fuller bust',
    'fuller-hips': 'Fuller hips',
    'fuller-hips-and-seat': 'Fuller hips and seat',
    curvier: 'Curvier shape',
    'broader-shoulders': 'Broader shoulders',
    'fuller-torso': 'Fuller torso',
  }[shape];
}
const models = {
  standard: 'hm08-standard-v1',
  'fuller-bust': 'hm08-illustrative-fuller-bust-v1',
  'fuller-hips': 'hm08-illustrative-fuller-hips-v1',
  'fuller-hips-and-seat': 'hm08-illustrative-fuller-hips-and-seat-v1',
  curvier: 'hm08-illustrative-curvier-v1',
  'broader-shoulders': 'hm08-illustrative-broader-shoulders-v1',
  'fuller-torso': 'hm08-illustrative-fuller-torso-v1',
} as const;
export const approximateModelDisclosure =
  'This illustrative model is not your body and does not use your saved measurements. The image is a visual preview only, never a guarantee of fit, sizing or garment accuracy.';
function validSelection(form: unknown, shape: unknown): boolean {
  return (
    (form === 'feminine' || form === 'masculine') &&
    typeof shape === 'string' &&
    Object.hasOwn(models, shape) &&
    approximateModelShapesFor(form).includes(shape as ApproximateModelShape)
  );
}
export function approximateModelBinding(
  form: ApproximateModelForm,
  rendererHash: string,
  shape: ApproximateModelShape = 'standard',
) {
  if (!validSelection(form, shape) || !/^[a-f0-9]{64}$/.test(rendererHash))
    throw new Error('Invalid approximate model identity');
  return {
    version: 1,
    kind: 'approximate-model-render-v1',
    renderer_hash: rendererHash,
    model: models[shape],
    form,
    measurement_matched: false,
  } as const;
}
/** Reject unknown model identities, measurements, and unsupported accuracy flags. */
export function validApproximateModelBinding(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const b = value as Record<string, unknown>;
  const shape = approximateModelShapes.find((key) => models[key] === b.model);
  return (
    Object.keys(b).sort().join(',') ===
      'form,kind,measurement_matched,model,renderer_hash,version' &&
    b.version === 1 &&
    b.kind === 'approximate-model-render-v1' &&
    validSelection(b.form, shape) &&
    b.measurement_matched === false &&
    typeof b.renderer_hash === 'string' &&
    /^[a-f0-9]{64}$/.test(b.renderer_hash)
  );
}
/** No measurement snapshot. Preset deformation is confined to stock illustration capture. */
export function approximateModelCaptureConfig(
  form: ApproximateModelForm,
  shape: ApproximateModelShape = 'standard',
) {
  if (!validSelection(form, shape)) throw new Error('Choose a supported illustration model');
  return {
    form,
    illustrativeShape: shape,
    stockModelCapture: true,
    captureAvatar: true,
    reduced: true,
    rotation: 0,
    zoom: 1,
  } as const;
}
