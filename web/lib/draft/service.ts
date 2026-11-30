import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, cardStats, drafts, players, teams } from '../db/schema';
import { ApiError } from '../errors';
import { createRng } from '../engine/rng';
import { SLOTS, type Scheme, type Slot } from '../engine/types';
import { loadPools } from '../market/service';
import { weekKey } from '../market/week';
import { CAP, cheapestBySlot, dealOptions, dealSeed, minRestCost, shuffledSlots } from './rules';
import { teamFromCards, teamRating } from './teamRating';
import type { DealtOption, DraftPick } from './types';
import type { CardFace, DraftView } from './view';

export class DraftError extends ApiError {
  constructor(status: number, message: string) {
    super(status, message);
    this.name = 'DraftError';
  }
}

type DraftRow = typeof drafts.$inferSelect;
type CardRow = typeof cards.$inferSelect;
type DealState = Pick<DraftRow, 'seed' | 'week' | 'slotOrder' | 'round' | 'capLeft' | 'minPrices'>;

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; // fits a Postgres integer
}

async function bumpStats(db: Db, week: string, cardIds: string[], field: 'offers' | 'picks'): Promise<void> {
  if (cardIds.length === 0) return;
  const column = field === 'offers' ? cardStats.offers : cardStats.picks;
  await db
    .insert(cardStats)
    .values(cardIds.map((cardId) => ({ cardId, week, offers: field === 'offers' ? 1 : 0, picks: field === 'picks' ? 1 : 0 })))
    .onConflictDoUpdate({ target: [cardStats.cardId, cardStats.week], set: { [field]: sql`${column} + 1` } });
}

/** Deals the current round from current prices; the budget comes from the minimum prices locked at start. */
async function deal(db: Db, state: DealState, reroll: boolean): Promise<{ options: DealtOption[]; budget: number }> {
  const slot = state.slotOrder[state.round];
  const pools = await loadPools(db, state.week, [slot]);
  const budget = state.capLeft - minRestCost(state.slotOrder.slice(state.round + 1), state.minPrices);
  const options = dealOptions(createRng(dealSeed(state.seed, state.round, reroll)), pools[slot], budget);
  return { options, budget };
}

/** Counts offers only for options the player could afford. */
async function recordOffers(db: Db, week: string, options: DealtOption[], budget: number): Promise<void> {
  await bumpStats(db, week, options.filter((o) => o.price <= budget).map((o) => o.cardId), 'offers');
}

function face(c: CardRow): CardFace {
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
  };
}

async function buildView(db: Db, row: DraftRow): Promise<DraftView> {
  const ids = [...row.options.map((o) => o.cardId), ...row.picks.map((p) => p.cardId)];
  const rows = ids.length ? await db.select().from(cards).where(inArray(cards.id, ids)) : [];
  const byId = new Map(rows.map((c) => [c.id, c]));
  let teamId: string | null = null;
  let rating: number | null = null;
  if (row.status === 'complete') {
    const [team] = await db.select().from(teams).where(eq(teams.draftId, row.id));
    teamId = team?.id ?? null;
    rating = team?.teamRating ?? null;
  }
  return {
    id: row.id,
    status: row.status,
    slotOrder: row.slotOrder,
    round: row.round,
    currentSlot: row.status === 'active' ? row.slotOrder[row.round] : null,
    cap: CAP,
    capLeft: row.capLeft,
    rerollAvailable: row.status === 'active' && !row.rerollUsed,
    options: row.options.map((o) => ({ ...face(byId.get(o.cardId)!), price: o.price, affordable: o.price <= row.budget })),
    picks: row.picks.map((p) => ({ ...face(byId.get(p.cardId)!), price: p.price, rating: byId.get(p.cardId)!.rating })),
    teamId,
    teamRating: rating,
  };
}

async function findDraft(db: Db, playerId: string, draftId: string, lock: boolean): Promise<DraftRow> {
  const query = db.select().from(drafts).where(and(eq(drafts.id, draftId), eq(drafts.playerId, playerId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw new DraftError(404, 'Draft not found');
  return row;
}

async function lockActiveDraft(db: Db, playerId: string, draftId: string): Promise<DraftRow> {
  const row = await findDraft(db, playerId, draftId, true);
  if (row.status !== 'active') throw new DraftError(409, 'This draft is already complete');
  return row;
}

/** Returns the player's active draft, or starts a new one. */
export async function startDraft(db: Db, playerId: string, now = new Date(), seed = randomSeed()): Promise<DraftView> {
  return db.transaction(async (tx) => {
    await tx.insert(players).values({ id: playerId }).onConflictDoNothing();
    await tx.select().from(players).where(eq(players.id, playerId)).for('update');
    const [active] = await tx
      .select()
      .from(drafts)
      .where(and(eq(drafts.playerId, playerId), eq(drafts.status, 'active')))
      .orderBy(desc(drafts.createdAt))
      .limit(1);
    if (active) return buildView(tx, active);
    const week = weekKey(now);
    const minPrices = cheapestBySlot(await loadPools(tx, week));
    const state: DealState = { seed, week, slotOrder: shuffledSlots(createRng(seed)), round: 0, capLeft: CAP, minPrices };
    const { options, budget } = await deal(tx, state, false);
    const [row] = await tx
      .insert(drafts)
      .values({ ...state, playerId, budget, options, picks: [], rerollUsed: false, status: 'active' })
      .returning();
    await recordOffers(tx, week, options, budget);
    return buildView(tx, row);
  });
}

export async function getDraft(db: Db, playerId: string, draftId: string): Promise<DraftView> {
  return buildView(db, await findDraft(db, playerId, draftId, false));
}

export async function pickCard(db: Db, playerId: string, draftId: string, cardId: string): Promise<DraftView> {
  return db.transaction(async (tx) => {
    const draft = await lockActiveDraft(tx, playerId, draftId);
    const option = draft.options.find((o) => o.cardId === cardId);
    if (!option) throw new DraftError(400, 'That card is not on offer');
    if (option.price > draft.budget) throw new DraftError(400, 'Not enough cap left for that card');

    const slot: Slot = draft.slotOrder[draft.round];
    const picks: DraftPick[] = [...draft.picks, { slot, cardId, price: option.price }];
    const capLeft = draft.capLeft - option.price;
    const round = draft.round + 1;
    await bumpStats(tx, draft.week, [cardId], 'picks');

    if (round === SLOTS.length) {
      const picked = await tx.select().from(cards).where(inArray(cards.id, picks.map((p) => p.cardId)));
      const team = teamFromCards(
        draft.id,
        picked.map((c) => ({ id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined })),
      );
      await tx.insert(teams).values({
        playerId,
        draftId: draft.id,
        cards: Object.fromEntries(picks.map((p) => [p.slot, p.cardId])) as Record<Slot, string>,
        prices: Object.fromEntries(picks.map((p) => [p.slot, p.price])) as Record<Slot, number>,
        teamRating: teamRating(team),
      });
      await tx
        .update(drafts)
        .set({ picks, capLeft, round, options: [], budget: 0, status: 'complete', completedAt: new Date() })
        .where(eq(drafts.id, draft.id));
    } else {
      const { options, budget } = await deal(tx, { ...draft, round, capLeft }, false);
      await tx.update(drafts).set({ picks, capLeft, round, options, budget }).where(eq(drafts.id, draft.id));
      await recordOffers(tx, draft.week, options, budget);
    }
    return buildView(tx, await findDraft(tx, playerId, draft.id, false));
  });
}

export async function rerollOptions(db: Db, playerId: string, draftId: string): Promise<DraftView> {
  return db.transaction(async (tx) => {
    const draft = await lockActiveDraft(tx, playerId, draftId);
    if (draft.rerollUsed) throw new DraftError(409, 'You already used your reroll');
    const { options, budget } = await deal(tx, draft, true);
    await tx.update(drafts).set({ options, budget, rerollUsed: true }).where(eq(drafts.id, draft.id));
    await recordOffers(tx, draft.week, options, budget);
    return buildView(tx, await findDraft(tx, playerId, draft.id, false));
  });
}
