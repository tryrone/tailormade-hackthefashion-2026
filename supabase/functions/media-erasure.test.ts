import { parseVersionPage, s3Erasure } from './_shared/s3Erasure.ts';
import { mediaStore } from './_shared/mediaStore.ts';
const assert = (v: unknown) => {
  if (!v) throw new Error('Assertion failed');
};
Deno.test('version inventory parser rejects hostile XML and decodes exact keys', () => {
  const page = parseVersionPage(
    '<ListVersionsResult><IsTruncated>false</IsTruncated><Version><Key>folder/a&amp;b</Key><VersionId>x&amp;y</VersionId></Version><DeleteMarker><Key>folder/a&amp;b</Key><VersionId>marker</VersionId></DeleteMarker></ListVersionsResult>',
  );
  assert(
    page.versions.length === 2 &&
      page.versions[0].key === 'folder/a&b' &&
      page.versions[1].deleteMarker,
  );
  for (const xml of [
    '<!DOCTYPE a><ListVersionsResult/>',
    '<ListVersionsResult><IsTruncated>maybe</IsTruncated></ListVersionsResult>',
    '<broken>',
  ]) {
    let failed = false;
    try {
      parseVersionPage(xml);
    } catch {
      failed = true;
    }
    assert(failed);
  }
});
Deno.test(
  'erasure uses separate gated credentials, removes every version and retained legacy copy',
  async () => {
    const settings = {
      MEDIA_REGISTRY_ENABLED: 'true',
      MEDIA_S3_ERASURE_ENABLED: 'true',
      MEDIA_S3_BUCKET: 'test-media-bucket',
      MEDIA_S3_REGION: 'eu-west-1',
      MEDIA_S3_PREFIX: 'tailormade',
      MEDIA_ERASURE_AWS_ACCESS_KEY_ID: 'erasure-dummy',
      MEDIA_ERASURE_AWS_SECRET_ACCESS_KEY: 'dummy',
    };
    const before = Object.fromEntries(Object.keys(settings).map((k) => [k, Deno.env.get(k)])),
      fetchBefore = globalThis.fetch;
    for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
    const path = '11111111-1111-4111-8111-111111111111/11111111-1111-4111-8111-111111111111.png';
    const key = `tailormade/order-images/${path}`,
      events: string[] = [];
    const remaining = new Set(['old', 'marker']);
    globalThis.fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init),
        url = new URL(req.url);
      assert(req.redirect === 'error');
      assert(req.headers.get('authorization')?.includes('erasure-dummy'));
      if (req.method === 'DELETE') {
        const version = url.searchParams.get('versionId');
        assert(!!version && remaining.has(version));
        remaining.delete(version!);
        events.push(`delete:${version}`);
        return new Response(null, { status: 204 });
      }
      assert(url.searchParams.has('versions') && url.searchParams.get('prefix') === key);
      events.push('list');
      return new Response(
        `<ListVersionsResult><IsTruncated>false</IsTruncated>${Array.from(remaining, (v) => `<${v === 'marker' ? 'DeleteMarker' : 'Version'}><Key>${key}</Key><VersionId>${v}</VersionId></${v === 'marker' ? 'DeleteMarker' : 'Version'}>`).join('')}</ListVersionsResult>`,
      );
    };
    const row = { provider: 's3', physical_bucket: 'test-media-bucket', object_key: key };
    const db: any = {
      storage: {
        from: () => ({
          remove: async () => {
            events.push('legacy-remove');
            return { error: null };
          },
        }),
      },
      from: (table: string) => {
        const query: any = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: table === 'media_registry' ? row : null, error: null }),
        };
        return query;
      },
      rpc: async (name: string) => {
        events.push(name);
        return { error: null };
      },
    };
    try {
      const result = await mediaStore(db, 'order-images').remove([path]);
      assert(!result.error);
      assert(
        events.join(',') ===
          'assert_media_erasure_quiescent,list,delete:old,delete:marker,list,finalize_media_erasure,legacy-remove',
      );
      events.length = 0;
      Deno.env.set('MEDIA_S3_ERASURE_ENABLED', 'false');
      const blocked = await mediaStore(db, 'order-images').remove([path]);
      assert(!!blocked.error);
      assert(events.join(',') === 'assert_media_erasure_quiescent');
      let failed = false;
      try {
        s3Erasure('other-bucket');
      } catch {
        failed = true;
      }
      assert(failed);
    } finally {
      globalThis.fetch = fetchBefore;
      for (const [k, v] of Object.entries(before))
        if (v === undefined) Deno.env.delete(k);
        else Deno.env.set(k, v);
    }
  },
);
