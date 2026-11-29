import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cards, cardStats, marketPrices } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { latestPrices, loadPools, marketMovers, updateMarket } from '../service';

const NOW = new Date('2026-12-01T15:00:00Z'); // week 2026-11-30; previous week 2026-11-23

async function someQb(db: Awaited<ReturnType<typeof seededTestDb>>) {
  const [card] = await db.select().from(cards).where(and(eq(cards.slot, 'QB'), eq(cards.draftable, true))).limit(1);
  return card;
}

describe('market service', () => {
  it('uses the latest market price at or before the week, else base', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(marketPrices).values([
      { cardId: qb.id, week: '2026-11-16', price: qb.basePrice + 1 },
      { cardId: qb.id, week: '2026-12-07', price: qb.basePrice + 2 },
    ]);
    const prices = await latestPrices(db, '2026-11-30');
    expect(prices.get(qb.id)).toBe(qb.basePrice + 1);
    const pools = await loadPools(db, '2026-11-30');
    expect(pools.QB.find((c) => c.id === qb.id)?.price).toBe(qb.basePrice + 1);
    expect(pools.QB.every((c) => c.price > 0)).toBe(true);
  });

  it('pools contain only draftable cards for every slot', async () => {
    const db = await seededTestDb();
    const pools = await loadPools(db, '2026-11-30');
    const undraftable = await db.select().from(cards).where(eq(cards.draftable, false));
    const ids = new Set(Object.values(pools).flat().map((c) => c.id));
    for (const c of undraftable) expect(ids.has(c.id)).toBe(false);
    for (const slot of ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const) expect(pools[slot].length).toBeGreaterThan(0);
  });

  it('reprices popular cards from last week and is idempotent', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(cardStats).values({ cardId: qb.id, week: '2026-11-23', offers: 40, picks: 30 });
    expect(await updateMarket(db, NOW)).toBe(1);
    expect(await updateMarket(db, NOW)).toBe(1);
    const rows = await db.select().from(marketPrices).where(eq(marketPrices.cardId, qb.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].week).toBe('2026-11-30');
    expect(rows[0].price).toBeGreaterThan(qb.basePrice);
    const movers = await marketMovers(db, 'QB', NOW);
    expect(movers.risers[0].id).toBe(qb.id);
    expect(movers.risers[0].change).toBe(rows[0].price - qb.basePrice);
  });

  it('leaves cards with too few offers alone', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(cardStats).values({ cardId: qb.id, week: '2026-11-23', offers: 5, picks: 5 });
    expect(await updateMarket(db, NOW)).toBe(0);
  });
});
