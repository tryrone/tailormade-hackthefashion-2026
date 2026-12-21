import type { ImagePickerAsset } from 'expo-image-picker';
import { normalizeBrowserPhoto, browserHash } from './browserPhoto';
export const sha256 = browserHash;
export async function preparePhoto(asset: ImagePickerAsset) {
  if (!asset.file) throw new Error('Choose a local image file again.');
  return normalizeBrowserPhoto(asset.file, asset.width, asset.height);
}
