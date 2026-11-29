import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cards, champions } from '../../db/schema';
import { createTestDb, fixtureCatalog } from '../../db/testing';
import { loadCatalog } from '../load';

describe('loadCatalog', () => {
  it('loads every card and champion', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cards);
    expect(n).toBe(cardList.length);
    const champs = await db.select().from(champions);
    expect(champs.map((c) => c.id).sort()).toEqual(championList.map((c) => c.id).sort());
  });

  it('is idempotent and updates changed rows', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const changed = cardList.map((c, i) => (i === 0 ? { ...c, statLine: 'CHANGED' } : c));
    await loadCatalog(db, changed, championList);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cards);
    expect(n).toBe(cardList.length);
    const [row] = await db.select().from(cards).where(eq(cards.id, cardList[0].id));
    expect(row.statLine).toBe('CHANGED');
  });

  it('stores scheme only for coaches', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const rows = await db.select().from(cards);
    for (const r of rows) {
      if (r.slot === 'COACH') expect(r.scheme).not.toBeNull();
      else expect(r.scheme).toBeNull();
    }
  });
});
