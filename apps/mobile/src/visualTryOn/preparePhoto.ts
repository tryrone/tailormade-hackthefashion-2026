import type { ImagePickerAsset } from 'expo-image-picker';
import type { ImageManipulatorContext, ImageRef } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { checkInput, limits, resizedDimensions, bytesData, type PreparedPhoto } from './photo';
export async function sha256(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
export async function preparePhoto(asset: ImagePickerAsset): Promise<PreparedPhoto> {
  // Keep older development binaries usable until the new native module is linked.
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  if (!/^(file|content):\/\//.test(asset.uri)) throw new Error('Choose a local image.');
  const sourceFile = new File(asset.uri);
  checkInput(sourceFile.size, asset.width, asset.height);
  const source = await sourceFile.bytes();
  checkInput(source.length, asset.width, asset.height);
  const snapshot = new File(Paths.cache, `visual-source-${Crypto.randomUUID()}.bin`);
  let context: ImageManipulatorContext | undefined,
    decoded: ImageRef | undefined,
    rendered: ImageRef | undefined,
    outputFile: File | undefined;
  try {
    snapshot.write(source);
    // Decode the exact captured bytes, not a potentially changed picker URI.
    context = ImageManipulator.manipulate(snapshot.uri);
    decoded = await context.renderAsync();
    checkInput(source.length, decoded.width, decoded.height);
    const size = resizedDimensions(decoded.width, decoded.height);
    const resized = ImageManipulator.manipulate(decoded);
    try {
      resized.resize(size);
      rendered = await resized.renderAsync();
      const result = await rendered.saveAsync({ format: SaveFormat.PNG });
      outputFile = new File(result.uri);
      if (outputFile.size > limits.outputBytes)
        throw new Error('Normalized photo is too detailed. Choose a smaller image.');
      const normalized = await outputFile.bytes();
      return {
        source,
        normalized,
        data: bytesData(normalized),
        metadata: {
          version: 1,
          sourceHash: await sha256(source),
          normalizedHash: await sha256(normalized),
          sourceBytes: source.length,
          originalWidth: asset.width,
          originalHeight: asset.height,
          width: result.width,
          height: result.height,
          frame: 'decoded-oriented-v1',
          mime: 'image/png',
        },
      };
    } finally {
      resized.release();
    }
  } finally {
    let cleanupFailed = false;
    for (const cleanup of [
      () => {
        if (outputFile?.exists) outputFile.delete();
      },
      () => rendered?.release(),
      () => decoded?.release(),
      () => context?.release(),
      () => {
        if (snapshot.exists) snapshot.delete();
      },
    ]) {
      try {
        cleanup();
      } catch {
        cleanupFailed = true;
      }
    }
    if (cleanupFailed)
      throw new Error('Local photo cleanup failed. Clear the app cache before retrying.');
  }
}
