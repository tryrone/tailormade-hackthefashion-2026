import {
  imageBase64,
  pngBytes,
  type ImageProvider,
} from '../../../packages/core/src/automaticImage.ts';
/** Server-owned evaluation profiles. Never select from an untrusted client request. */
export type FashnEvaluationProfile = 'baseline' | 'v1-quality' | 'max-quality';
export const fashnEvaluationCredits = { baseline: 1, 'v1-quality': 1, 'max-quality': 3 } as const;
const preservationPrompt =
  'Render one person wearing the outfit in a single, full-body frame. The figure in model_image is the only subject. Keep that figure’s face, skin tone, pose, camera framing and body proportions. Use product_image only as a clothing reference. Preserve the garment silhouette, hem length, neckline, sleeves, colour and visible construction details. No side-by-side panels, extra people, separate garments or undressed mannequin. Use a clean background.';
/** Fixed destination. No provider URLs, shell commands, or secrets from clients. */
export function fashnImage(
  key: string,
  fetcher: typeof fetch = fetch,
  profile: FashnEvaluationProfile = 'baseline',
): ImageProvider {
  if (!Object.prototype.hasOwnProperty.call(fashnEvaluationCredits, profile))
    throw new Error('Unsupported provider profile');
  async function call(path: string, body?: unknown) {
    const response = await fetcher(`https://api.fashn.ai/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(body ? 45000 : 15000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Provider unavailable');
    // Bound response before parsing; do not log payloads, credentials or provider errors.
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Empty provider result');
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 6 * 1024 * 1024) {
        await reader.cancel();
        throw new Error('Provider result too large');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  return {
    async submit(reference, avatar) {
      const modelImage = `data:image/png;base64,${imageBase64(avatar)}`;
      const garmentImage = `data:image/png;base64,${imageBase64(reference)}`;
      const body = await call(
        'run',
        profile === 'max-quality'
          ? {
              model_name: 'tryon-max',
              inputs: {
                model_image: modelImage,
                product_image: garmentImage,
                prompt: preservationPrompt,
                resolution: '1k',
                generation_mode: 'quality',
                num_images: 1,
                output_format: 'png',
                return_base64: true,
              },
            }
          : {
              model_name: 'tryon-v1.6',
              inputs: {
                model_image: modelImage,
                garment_image: garmentImage,
                category: 'auto',
                mode: profile === 'v1-quality' ? 'quality' : 'balanced',
                num_samples: 1,
                output_format: 'png',
                return_base64: true,
                moderation_level: 'permissive',
              },
            },
      );
      if (body.error || typeof body.id !== 'string')
        throw new Error('Provider submission unconfirmed');
      return body.id;
    },
    async poll(id) {
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) throw new Error('Invalid provider identifier');
      const body = await call(`status/${encodeURIComponent(id)}`);
      if (body.status === 'failed') return { status: 'failed', code: 'provider_rejected' };
      if (body.status === 'completed') {
        if (
          !Array.isArray(body.output) ||
          body.output.length !== 1 ||
          typeof body.output[0] !== 'string'
        )
          throw new Error('Invalid output');
        // Never fetch a returned CDN URL; only bounded PNG base64 is accepted.
        const encoded = body.output[0].replace(/^data:image\/png;base64,/, '');
        return { status: 'complete', png: pngBytes(encoded) };
      }
      if (!['starting', 'in_queue', 'processing'].includes(body.status))
        throw new Error('Unknown provider state');
      return { status: 'pending' };
    },
  };
}
