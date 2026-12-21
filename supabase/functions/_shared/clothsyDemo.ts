const origin = 'https://api.clothsyai.fabricvton.com';
const base = origin + '/api/v1';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export type ClothsyDemoConfig = {
  apiKey: string;
  idempotencyKey: string;
  personUrl?: string;
  personId?: string;
  garmentUrl?: string;
  garmentId?: string;
};
export type ClothsyDemoResult =
  { status: 'ready'; imageUrl: string } | { status: 'pending' | 'unavailable' | 'quota' };

function httpsUrl(value: string) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.port || u.username || u.password)
    throw new Error('Invalid preset');
  return u;
}

export async function runClothsyDemo(
  cfg: ClothsyDemoConfig,
  options: {
    request?: typeof fetch;
    pause?: (ms: number) => Promise<unknown>;
    polls?: number;
    trace?: (kind: string, value: string | number) => void;
  } = {},
): Promise<ClothsyDemoResult> {
  const trace = options.trace ?? (() => {});
  try {
    if (!cfg.apiKey || !uuid.test(cfg.idempotencyKey)) return { status: 'unavailable' };
    const imageRef = (
      id: string | undefined,
      url: string | undefined,
      kind: 'person' | 'garment',
    ) => {
      if (id && !url && /^img_[A-Za-z0-9_.-]{12,4096}$/.test(id)) return { [kind + 'ImageId']: id };
      if (url && !id) return { [kind + 'ImageUrl']: httpsUrl(url).href };
      throw new Error('Invalid preset image reference');
    };
    const inputs = {
      ...imageRef(cfg.personId, cfg.personUrl, 'person'),
      ...imageRef(cfg.garmentId, cfg.garmentUrl, 'garment'),
    };
    const request = options.request ?? fetch;
    const pause = options.pause ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const auth = { Authorization: 'Bearer ' + cfg.apiKey };
    const deadline = Date.now() + 19000;
    const send = (url: string, init: RequestInit) =>
      request(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(Math.max(1, Math.min(11000, deadline - Date.now()))),
      });
    let response = await send(base + '/tryons', {
      method: 'POST',
      headers: {
        ...auth,
        'Content-Type': 'application/json',
        'Idempotency-Key': cfg.idempotencyKey,
      },
      body: JSON.stringify({ ...inputs, consent: true }),
    });
    let id: string | undefined;
    for (let remaining = options.polls ?? 4; ; remaining--) {
      trace('provider_http', response.status);
      if (response.status === 402) return { status: 'quota' };
      if (!response.ok) return { status: 'unavailable' };
      const result = (await response.json()) as Record<string, unknown> | null;
      const status = result?.status;
      trace(
        'provider_status',
        typeof status === 'string' && /^[a-z_]{2,35}$/i.test(status) ? status : 'missing',
      );
      if (
        !result ||
        typeof result.id !== 'string' ||
        !uuid.test(result.id) ||
        (id && id !== result.id)
      ) {
        trace('validation', 'job_id');
        return { status: 'unavailable' };
      }
      const jobId = result.id;
      id = jobId;
      if (result.status === 'success' && typeof result.resultUrl === 'string') {
        const url = httpsUrl(result.resultUrl);
        if (url.origin !== origin || !url.pathname.startsWith('/i/')) {
          trace('validation', 'result_url');
          return { status: 'unavailable' };
        }
        return { status: 'ready', imageUrl: url.href };
      }
      if (result.status === 'failed') return { status: 'unavailable' };
      if (remaining <= 0 || Date.now() + 2500 >= deadline) return { status: 'pending' };
      await pause(2500);
      response = await send(base + '/tryons/' + encodeURIComponent(jobId), { headers: auth });
    }
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown';
    trace(
      'transport',
      ['TimeoutError', 'AbortError', 'TypeError', 'SyntaxError'].includes(name) ? name : 'error',
    );
    return { status: 'unavailable' };
  }
}
