import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

export async function prepareReferencePhoto(asset: ImagePickerAsset): Promise<ImagePickerAsset> {
  const highEfficiency = asset.mimeType
    ? /^image\/hei[cf](-sequence)?$/i.test(asset.mimeType)
    : /\.hei[cf]$/i.test(asset.uri);
  // iOS Photos can return HEIC even when the picker requests JPEG compression.
  if (Platform.OS !== 'ios' || !highEfficiency) return asset;
  try {
    const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
    const context = ImageManipulator.manipulate(asset.uri);
    try {
      const maxEdge = 2560;
      if (Math.max(asset.width, asset.height) > maxEdge)
        context.resize(asset.width >= asset.height ? { width: maxEdge } : { height: maxEdge });
      const image = await context.renderAsync();
      try {
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
        return { ...saved, type: 'image', mimeType: 'image/jpeg' };
      } finally {
        image.release();
      }
    } finally {
      context.release();
    }
  } catch {
    throw new Error('Could not prepare this photo. Choose another image.');
  }
}

/** Native file URIs are read as bytes, rather than uploaded as an incompatible RN Blob. */
export async function imageBytes(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS !== 'web') return new File(uri).arrayBuffer();
  const response = await fetch(uri);
  if (!response.ok) throw new Error('Could not read the selected image. Please choose it again.');
  return response.arrayBuffer();
}
