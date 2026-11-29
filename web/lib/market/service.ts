import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, cardStats, marketPrices } from '../db/schema';
import { SLOTS, type Slot } from '../engine/types';
import type { PoolCard } from '../draft/types';
import type { CardFace } from '../draft/view';
import { MIN_OFFERS, nextPrice } from './pricing';
import { previousWeek, weekKey } from './week';

/** cardId -> latest market price at or before `week` (cards with no row are absent: use base price). */
export async function latestPrices(db: Db, week: string): Promise<Map<string, number>> {
  const rows = await db
    .selectDistinctOn([marketPrices.cardId], { cardId: marketPrices.cardId, price: marketPrices.price })
    .from(marketPrices)
    .where(lte(marketPrices.week, week))
    .orderBy(marketPrices.cardId, desc(marketPrices.week));
  return new Map(rows.map((r) => [r.cardId, r.price]));
}

/** Draftable cards by slot (all slots, or only `slots`), at their price for `week`. */
export async function loadPools(db: Db, week: string, slots?: Slot[]): Promise<Record<Slot, PoolCard[]>> {
  const [rows, prices] = await Promise.all([
    db.select({ id: cards.id, slot: cards.slot, tier: cards.tier, basePrice: cards.basePrice }).from(cards).where(slots ? and(eq(cards.draftable, true), inArray(cards.slot, slots)) : eq(cards.draftable, true)),
    latestPrices(db, week),
  ]);
  const pools = Object.fromEntries(SLOTS.map((s) => [s, [] as PoolCard[]])) as Record<Slot, PoolCard[]>;
  for (const r of rows) pools[r.slot].push({ id: r.id, tier: r.tier, price: prices.get(r.id) ?? r.basePrice });
  return pools;
}

/**
 * Weekly job (spec section 6). Reprices from the previous week's offers and picks and writes a row for
 * the current week for each card whose price changes. Returns how many cards changed. Safe to rerun.
 */
export async function updateMarket(db: Db, now = new Date()): Promise<number> {
  const week = weekKey(now);
  const prev = previousWeek(week);
  const stats = await db.select().from(cardStats).where(and(eq(cardStats.week, prev), gte(cardStats.offers, MIN_OFFERS)));
  if (stats.length === 0) return 0;
  const bases = new Map(
    (
      await db
        .select({ id: cards.id, basePrice: cards.basePrice })
        .from(cards)
        .where(inArray(cards.id, stats.map((s) => s.cardId)))
    ).map((r) => [r.id, r.basePrice]),
  );
  const prevPrices = await latestPrices(db, prev);
  let changed = 0;
  for (const s of stats) {
    const base = bases.get(s.cardId);
    if (base === undefined) continue;
    const current = prevPrices.get(s.cardId) ?? base;
    const price = nextPrice(base, current, s.offers, s.picks);
    if (price === current) continue;
    await db
      .insert(marketPrices)
      .values({ cardId: s.cardId, week, price })
      .onConflictDoUpdate({ target: [marketPrices.cardId, marketPrices.week], set: { price } });
    changed++;
  }
  return changed;
}

export interface Mover extends CardFace {
  price: number;
  previousPrice: number;
  change: number;
}

/** This week's biggest risers and fallers for a slot, against last week. */
export async function marketMovers(
  db: Db,
  slot: Slot,
  now = new Date(),
  limit = 10,
): Promise<{ week: string; risers: Mover[]; fallers: Mover[] }> {
  const week = weekKey(now);
  const [rows, current, previous] = await Promise.all([
    db.select().from(cards).where(and(eq(cards.slot, slot), eq(cards.draftable, true))),
    latestPrices(db, week),
    latestPrices(db, previousWeek(week)),
  ]);
  const movers: Mover[] = rows.map((c) => {
    const price = current.get(c.id) ?? c.basePrice;
    const previousPrice = previous.get(c.id) ?? c.basePrice;
    return {
      id: c.id,
      slot: c.slot,
      name: c.name,
      cityLabel: c.cityLabel,
      season: c.season,
      tier: c.tier,
      statLine: c.statLine,
      colors: c.colors,
      scheme: c.scheme,
      price,
      previousPrice,
      change: price - previousPrice,
    };
  });
  const byId = (a: Mover, b: Mover) => (a.id < b.id ? -1 : 1);
  return {
    week,
    risers: movers.filter((m) => m.change > 0).sort((a, b) => b.change - a.change || byId(a, b)).slice(0, limit),
    fallers: movers.filter((m) => m.change < 0).sort((a, b) => a.change - b.change || byId(a, b)).slice(0, limit),
  };
}
