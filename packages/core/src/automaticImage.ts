/** Generated pixels only. Never a fitted garment, mesh, or measurement result. */
export const automaticImageConsent = 'automatic-image-fashn-v1';
export const automaticImageDisclosure =
  'Send this garment photo and a rendered view of your avatar to FASHN to generate an illustrative image. The provider processes them externally. The result may change body shape or garment details, invent hidden areas and cannot be rotated as 3D or used to judge fit. No raw measurements are sent to the provider.';
/** Server-owned, fixed-cost profiles. A cap is a request guard, not provider billing enforcement. */
export const automaticImageCredits = { baseline: 1, 'max-quality': 3 } as const;
export type AutomaticImageProfile = keyof typeof automaticImageCredits;
export function automaticImagePolicy(profile: unknown, creditCap: unknown) {
  if (
    typeof profile !== 'string' ||
    !Object.prototype.hasOwnProperty.call(automaticImageCredits, profile) ||
    creditCap !== automaticImageCredits[profile as AutomaticImageProfile]
  )
    throw new Error('Invalid server generation policy');
  return { profile: profile as AutomaticImageProfile, creditCap: creditCap as 1 | 3 };
}
export type ImageJobStatus =
  | 'uploading'
  | 'queued'
  | 'submitting'
  | 'waiting'
  | 'polling'
  | 'ready'
  | 'failed'
  | 'uncertain'
  | 'cancelled';
export type ImageJob = {
  id: string;
  owner_id: string;
  status: ImageJobStatus;
  provider_profile: AutomaticImageProfile;
  credit_cap: number;
  reference_hash: string;
  avatar_hash: string;
  binding_hash: string;
  binding: Record<string, unknown>;
  prediction_id: string | null;
  poll_count: number;
  token: string;
  result_path: string | null;
  code: string | null;
  expires_at: string;
};
export const imageLimit = 4 * 1024 * 1024;
export function pngBytes(data: unknown): Uint8Array {
  if (
    typeof data !== 'string' ||
    data.length > Math.ceil(imageLimit / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(data) ||
    data.length % 4
  )
    throw new Error('Invalid image encoding');
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (
    bytes.length < 33 ||
    bytes.length > imageLimit ||
    bytes.slice(0, 8).join() !== '137,80,78,71,13,10,26,10' ||
    String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR'
  )
    throw new Error('Normalized PNG required');
  const view = new DataView(bytes.buffer),
    width = view.getUint32(16),
    height = view.getUint32(20);
  if (!width || !height || width > 2048 || height > 2048 || width * height > 4194304)
    throw new Error('Image dimensions unsupported');
  if (
    view.getUint32(8) !== 13 ||
    bytes[24] !== 8 ||
    ![2, 6].includes(bytes[25]) ||
    bytes[26] !== 0 ||
    bytes[27] !== 0 ||
    bytes[28] > 1
  )
    throw new Error('Unsupported PNG format');
  let offset = 8,
    seenData = false,
    ended = false,
    chunks = 0;
  while (offset < bytes.length) {
    if (++chunks > 4096 || offset + 12 > bytes.length) throw new Error('Invalid PNG chunks');
    const length = view.getUint32(offset),
      end = offset + 12 + length;
    if (end > bytes.length) throw new Error('Truncated PNG');
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (offset !== 8 && type === 'IHDR') throw new Error('Duplicate PNG header');
    let crc = 0xffffffff;
    for (let i = offset + 4; i < offset + 8 + length; i++) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    if ((crc ^ 0xffffffff) >>> 0 !== view.getUint32(offset + 8 + length))
      throw new Error('Invalid PNG checksum');
    if (type === 'IDAT' && length > 0) seenData = true;
    if (type === 'IEND') {
      if (length !== 0 || end !== bytes.length) throw new Error('Invalid PNG end');
      ended = true;
    }
    offset = end;
  }
  if (!seenData || !ended) throw new Error('Incomplete PNG');
  return bytes;
}
export function imageBase64(bytes: Uint8Array): string {
  let value = '';
  for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}
export interface ImageProvider {
  submit(reference: Uint8Array, avatar: Uint8Array): Promise<string>;
  poll(
    id: string,
  ): Promise<
    | { status: 'pending' }
    | { status: 'failed'; code: string }
    | { status: 'complete'; png: Uint8Array }
  >;
}
export interface ImageRepository {
  claim(): Promise<ImageJob | null>;
  inputs(job: ImageJob): Promise<{ reference: Uint8Array; avatar: Uint8Array }>;
  transition(job: ImageJob, patch: Record<string, unknown>): Promise<boolean>;
  store(job: ImageJob, png: Uint8Array): Promise<string>;
  remove(path: string): Promise<void>;
}
/** One paid dispatch per job. Uncertain POST outcomes NEVER trigger automatic resubmission. */
export async function imageWorkerTick(
  repo: ImageRepository,
  providerForJob: ImageProvider | ((job: ImageJob) => ImageProvider),
) {
  const job = await repo.claim();
  if (!job) return { processed: 0 };
  let provider: ImageProvider;
  try {
    automaticImagePolicy(job.provider_profile, job.credit_cap);
    provider = typeof providerForJob === 'function' ? providerForJob(job) : providerForJob;
  } catch {
    // No external request has been attempted. Never fall back to a different model/price.
    await repo.transition(job, { status: 'failed', code: 'generation_policy_invalid' });
    return { processed: 1 };
  }
  if (job.status === 'submitting') {
    try {
      const input = await repo.inputs(job),
        id = await provider.submit(input.reference, input.avatar);
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) throw new Error('Invalid provider identifier');
      await repo.transition(job, { status: 'waiting', prediction_id: id, code: null });
    } catch {
      await repo.transition(job, { status: 'uncertain', code: 'submission_unconfirmed' });
    }
  } else {
    try {
      if (!job.prediction_id) throw new Error('Missing provider identifier');
      const result = await provider.poll(job.prediction_id);
      if (result.status === 'complete') {
        pngBytes(imageBase64(result.png));
        const path = await repo.store(job, result.png);
        // Cancelled/expired/lease-lost jobs never publish; delete their orphan result.
        if (!(await repo.transition(job, { status: 'ready', result_path: path, code: null })))
          await repo.remove(path);
      } else if (result.status === 'failed') {
        await repo.transition(job, { status: 'failed', code: 'provider_rejected' });
      } else
        await repo.transition(job, {
          status: job.poll_count >= 20 ? 'uncertain' : 'waiting',
          code: job.poll_count >= 20 ? 'poll_limit' : null,
        });
    } catch {
      await repo.transition(job, {
        status: job.poll_count >= 20 ? 'uncertain' : 'waiting',
        code: 'status_unavailable',
      });
    }
  }
  return { processed: 1 };
}

/** Hide stale account/body/reference work synchronously, before React effects run. */
export function currentImageValue<T extends { localIdentity: string }>(
  value: T | null,
  identity: string,
): T | null {
  return value?.localIdentity === identity ? value : null;
}
