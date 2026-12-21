type ExpiredImage = { id: string; owner_id: string };
type Outcome = { error: unknown };
/** Keep the job as reconciliation evidence until every private copy has been erased. */
export async function cleanupExpiredImages(
  rows: ExpiredImage[],
  remove: (paths: string[]) => Promise<Outcome>,
  complete: (id: string) => Promise<Outcome>,
) {
  const result = { attempted: rows.length, removed: 0, blocked: 0 };
  for (const row of rows) {
    try {
      const prefix = `${row.owner_id}/${row.id}`;
      const erased = await remove(
        ['reference', 'avatar', 'result'].map((n) => `${prefix}/${n}.png`),
      );
      if (erased.error) {
        result.blocked++;
        continue;
      }
      const saved = await complete(row.id);
      if (saved.error) result.blocked++;
      else result.removed++;
    } catch {
      // Never return keys, provider errors or private asset details to health consumers.
      result.blocked++;
    }
  }
  return result;
}
