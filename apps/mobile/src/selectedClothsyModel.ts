export type TryOnForm = 'masculine' | 'feminine';
export function selectedClothsyForm(
  savedBody: unknown,
  profileBody: unknown,
  selectedGender: unknown,
): TryOnForm | null {
  // My Fit currently uses the selected profile gender to choose its body model.
  if (selectedGender === 'male') return 'masculine';
  if (selectedGender === 'female') return 'feminine';
  for (const form of [profileBody, savedBody]) {
    if (form === 'masculine' || form === 'feminine') return form;
  }
  return null;
}
export const selectedClothsyMessages: Record<string, string> = {
  sign_in: 'Sign in to TailorMade Staging to use try-on.',
  not_enabled_for_account: 'Try-on is not enabled for this staging account.',
  disabled: 'Gallery try-on is not enabled on staging.',
  model_rejected:
    'Clothsy did not accept this 3D render as a person image. No other model was substituted.',
  garment_rejected: 'Clothsy could not identify this garment. Crop to one garment and try again.',
  image_rejected: 'Clothsy could not use one of the images. Try a clear crop of a single garment.',
  image_limit: 'The selected image is too large. Try a smaller garment crop.',
  invalid_image: 'This image could not be prepared. Choose a clear garment photo.',
  daily_limit: 'You’ve reached the staging try-on limit for today.',
  provider_quota: 'Clothsy preview credits are temporarily unavailable.',
  provider_busy: 'Clothsy is busy. Check the preview again shortly.',
  expired: 'This preview expired. Choose the garment again for a fresh preview.',
  generation_failed:
    'Clothsy couldn’t render this garment on your model. No sample image was used.',
  staging_setup: 'The gallery try-on service isn’t ready on staging.',
};
