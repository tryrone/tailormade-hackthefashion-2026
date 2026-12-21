import {
  approximateModelShapesFor,
  type ApproximateModelForm,
  type ApproximateModelShape,
} from '@tailormade/core';
/** Deep-link input is a display hint only. Never persisted or used for image capture. */
export function initialMotionSelection(
  form: unknown,
  shape: unknown,
): { form: ApproximateModelForm; shape: ApproximateModelShape } {
  const safeForm: ApproximateModelForm = form === 'masculine' ? 'masculine' : 'feminine';
  const safeShape =
    typeof shape === 'string' &&
    approximateModelShapesFor(safeForm).includes(shape as ApproximateModelShape)
      ? (shape as ApproximateModelShape)
      : 'standard';
  return { form: safeForm, shape: safeShape };
}
