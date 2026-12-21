import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const a = 'b18c19c9-fc91-4b04-9492-5cad34269a6a';
const b = 'ff566b52-3797-4041-9736-1c57487770e8';
describe('Clothsy selected attempts', () => {
  it('deduplicates retries within each account and caps distinct jobs; only the service role can query', async () => {
    const db = new PGlite();
    try {
      await db.exec(`create schema auth; create table auth.users(id uuid primary key);
        insert into auth.users values ('${a}'), ('${b}');
        create role service_role; create role authenticated; create role anon;`);
      await db.exec(
        readFileSync('supabase/migrations/202612210053_clothsy_tryon_attempts.sql', 'utf8'),
      );
      await db.exec('set role service_role');
      const claim = async (owner: string, hash: string) =>
        (
          await db.query<{ id: string; created: boolean }>(
            'select * from public.claim_clothsy_tryon($1::uuid,$2)',
            [owner, hash],
          )
        ).rows;
      const first = (await claim(a, 'a'.repeat(64)))[0];
      expect(first.created).toBe(true);
      expect(await claim(a, 'a'.repeat(64))).toMatchObject([{ id: first.id, created: false }]);
      const other = (await claim(b, 'a'.repeat(64)))[0];
      expect(other.id).not.toBe(first.id);
      for (const char of 'bcdef') expect(await claim(a, char.repeat(64))).toHaveLength(1);
      expect(await claim(a, '0'.repeat(64))).toHaveLength(0);
      expect(await claim(a, 'a'.repeat(64))).toHaveLength(1);
      await db.exec('reset role; set role authenticated');
      await expect(db.query('select * from public.clothsy_tryon_attempts')).rejects.toThrow(
        /permission denied/,
      );
      await expect(claim(a, 'a'.repeat(64))).rejects.toThrow(/permission denied/);
    } finally {
      await db.close();
    }
  });
});
