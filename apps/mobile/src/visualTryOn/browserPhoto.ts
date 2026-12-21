import { checkInput, limits, resizedDimensions, bytesData, type PreparedPhoto } from './photo';
export async function browserHash(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
export async function normalizeBrowserPhoto(
  file: Blob,
  width: number,
  height: number,
): Promise<PreparedPhoto> {
  checkInput(file.size, width, height);
  const source = new Uint8Array(await file.arrayBuffer());
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(source)], { type: file.type }), {
    imageOrientation: 'from-image',
  });
  try {
    checkInput(source.length, bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas'),
      size = resizedDimensions(bitmap.width, bitmap.height);
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image editor unavailable.');
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))),
        'image/png',
      ),
    );
    canvas.width = canvas.height = 1;
    if (blob.size > limits.outputBytes)
      throw new Error('Normalized photo is too detailed. Choose a smaller image.');
    const normalized = new Uint8Array(await blob.arrayBuffer());
    return {
      source,
      normalized,
      data: bytesData(normalized),
      metadata: {
        version: 1,
        sourceHash: await browserHash(source),
        normalizedHash: await browserHash(normalized),
        sourceBytes: source.length,
        originalWidth: width,
        originalHeight: height,
        width: size.width,
        height: size.height,
        frame: 'decoded-oriented-v1',
        mime: 'image/png',
      },
    };
  } finally {
    bitmap.close();
  }
}
