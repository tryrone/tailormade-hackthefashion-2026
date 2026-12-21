import { cleanupExpiredImages } from './_shared/automaticImageRetention.ts';
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error('Unexpected retention outcome');
}
Deno.test('blocked erasure retains the job and successful siblings still finish', async () => {
  const deleted: string[] = [],
    paths: string[][] = [];
  const result = await cleanupExpiredImages(
    [
      { id: 'blocked', owner_id: 'owner' },
      { id: 'ok', owner_id: 'owner' },
    ],
    async (keys) => {
      paths.push(keys);
      return { error: keys[0].includes('/blocked/') ? new Error('private provider detail') : null };
    },
    async (id) => {
      deleted.push(id);
      return { error: null };
    },
  );
  equal(deleted, ['ok']);
  equal(paths[0], [
    'owner/blocked/reference.png',
    'owner/blocked/avatar.png',
    'owner/blocked/result.png',
  ]);
  equal(result, { attempted: 2, removed: 1, blocked: 1 });
});
Deno.test(
  'failed persistence and thrown erasure count as blocked without exposing details',
  async () => {
    equal(
      await cleanupExpiredImages(
        [{ id: 'one', owner_id: 'owner' }],
        async () => ({ error: null }),
        async () => ({ error: new Error('database secret') }),
      ),
      { attempted: 1, removed: 0, blocked: 1 },
    );
    let deletes = 0;
    equal(
      await cleanupExpiredImages(
        [{ id: 'one', owner_id: 'owner' }],
        async () => {
          throw new Error('private object key');
        },
        async () => {
          deletes++;
          return { error: null };
        },
      ),
      { attempted: 1, removed: 0, blocked: 1 },
    );
    equal(deletes, 0);
  },
);
