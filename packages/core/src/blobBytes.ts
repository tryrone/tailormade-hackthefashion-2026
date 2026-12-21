/** React Native Blob uses FileReader rather than Blob.arrayBuffer(). */
export async function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new Error('Could not read private media bytes.'));
    };
    reader.onerror = () => reject(new Error('Could not read private media bytes.'));
    reader.onabort = () => reject(new Error('Private media read interrupted.'));
    reader.readAsArrayBuffer(blob);
  });
}
