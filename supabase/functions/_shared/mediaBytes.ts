/** Bounded bodies for untrusted clients and storage verification. */
export async function boundedBytes(
  response: Request | Response,
  limit: number,
): Promise<Uint8Array> {
  const length = response.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))
    throw new Error('Media payload too large');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Media payload required');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error('Media payload too large');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export function validateMediaSignature(type: string, bytes: Uint8Array) {
  const starts = (...values: number[]) => values.every((v, i) => bytes[i] === v);
  const text = (start: number, end: number) => new TextDecoder().decode(bytes.slice(start, end));
  const valid =
    type === 'image/jpeg'
      ? starts(255, 216, 255)
      : type === 'image/png'
        ? starts(137, 80, 78, 71, 13, 10, 26, 10)
        : type === 'image/webp'
          ? text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP'
          : ['model/gltf-binary', 'application/octet-stream'].includes(type)
            ? text(0, 4) === 'glTF'
            : false;
  if (!valid) throw new Error('Media type does not match content');
}
export async function mediaDigest(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('');
}
