import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../testing';

describe('schema', () => {
  it('creates every table', async () => {
    const db = await createTestDb();
    const result = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    );
    const names = (result as unknown as { rows: { table_name: string }[] }).rows.map((r) => r.table_name);
    expect(names).toEqual(
      expect.arrayContaining(['card_stats', 'cards', 'champions', 'drafts', 'games', 'market_prices', 'players', 'runs', 'teams']),
    );
  });
});
