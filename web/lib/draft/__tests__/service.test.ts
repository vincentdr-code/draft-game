import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cards, cardStats, drafts, marketPrices, players, teams } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { SLOTS } from '../../engine/types';
import { CAP } from '../rules';
import { DraftError, getDraft, pickCard, rerollOptions, startDraft } from '../service';
import type { DraftView } from '../view';

const NOW = new Date('2026-12-01T15:00:00Z');
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = await seededTestDb();
  await db.insert(players).values([{ id: P1 }, { id: P2 }]);
  return db;
}

function cheapestAffordable(view: DraftView) {
  return [...view.options].filter((o) => o.affordable).sort((a, b) => a.price - b.price)[0];
}

describe('draft service', () => {
  it('starts a draft with a full slot order and an affordable deal', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 1234);
    expect(view.status).toBe('active');
    expect([...view.slotOrder].sort()).toEqual([...SLOTS].sort());
    expect(view.currentSlot).toBe(view.slotOrder[0]);
    expect(view.capLeft).toBe(CAP);
    expect(view.options.length).toBeGreaterThan(0);
    expect(view.options.length).toBeLessThanOrEqual(4);
    expect(view.options.some((o) => o.affordable)).toBe(true);
    for (const o of view.options) {
      expect(o.slot).toBe(view.currentSlot);
      expect(o).not.toHaveProperty('rating');
    }
  });

  it('resumes the active draft instead of starting another', async () => {
    const db = await setup();
    const a = await startDraft(db, P1, NOW, 1);
    const b = await startDraft(db, P1, NOW, 2);
    expect(b.id).toBe(a.id);
  });

  it('is deterministic for a seed', async () => {
    const db1 = await setup();
    const db2 = await setup();
    const a = await startDraft(db1, P1, NOW, 77);
    const b = await startDraft(db2, P1, NOW, 77);
    expect(b.slotOrder).toEqual(a.slotOrder);
    expect(b.options.map((o) => o.id)).toEqual(a.options.map((o) => o.id));
  });

  it('records offers and picks for the market', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 5);
    const choice = cheapestAffordable(view);
    await pickCard(db, P1, view.id, choice.id);
    const [row] = await db
      .select()
      .from(cardStats)
      .where(and(eq(cardStats.cardId, choice.id), eq(cardStats.week, '2026-11-30')));
    expect(row.offers).toBeGreaterThanOrEqual(1);
    expect(row.picks).toBe(1);
  });

  it('reveals the rating after a pick and moves to the next slot', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 9);
    const choice = cheapestAffordable(view);
    const next = await pickCard(db, P1, view.id, choice.id);
    expect(next.round).toBe(1);
    expect(next.capLeft).toBe(CAP - choice.price);
    expect(next.picks[0].id).toBe(choice.id);
    expect(next.picks[0].rating).toBeGreaterThanOrEqual(40);
    expect(next.currentSlot).toBe(view.slotOrder[1]);
  });

  it('rejects cards that are not on offer', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 3);
    await expect(pickCard(db, P1, view.id, 'QB-1900-NOPE')).rejects.toMatchObject({ status: 400 });
  });

  it('allows one reroll per draft', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 11);
    const rerolled = await rerollOptions(db, P1, view.id);
    expect(rerolled.rerollAvailable).toBe(false);
    expect(rerolled.currentSlot).toBe(view.currentSlot);
    await expect(rerollOptions(db, P1, view.id)).rejects.toMatchObject({ status: 409 });
  });

  it('completes after seven picks and saves the team', async () => {
    const db = await setup();
    let view = await startDraft(db, P1, NOW, 21);
    for (let i = 0; i < SLOTS.length; i++) view = await pickCard(db, P1, view.id, cheapestAffordable(view).id);
    expect(view.status).toBe('complete');
    expect(view.currentSlot).toBeNull();
    expect(view.options).toEqual([]);
    expect(view.capLeft).toBeGreaterThanOrEqual(0);
    expect(new Set(view.picks.map((p) => p.slot)).size).toBe(7);
    expect(view.teamRating).toBeGreaterThan(30);
    const [team] = await db.select().from(teams).where(eq(teams.draftId, view.id));
    expect(team.teamRating).toBe(view.teamRating);
    await expect(pickCard(db, P1, view.id, 'anything')).rejects.toMatchObject({ status: 409 });
    const fresh = await startDraft(db, P1, NOW, 22);
    expect(fresh.id).not.toBe(view.id);
  });

  it('hides other players drafts', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 8);
    await expect(getDraft(db, P2, view.id)).rejects.toBeInstanceOf(DraftError);
    await expect(getDraft(db, P2, view.id)).rejects.toMatchObject({ status: 404 });
  });

  it('completes even if prices rise sharply mid-draft', async () => {
    for (const seed of [31, 32, 33, 34, 35, 36]) {
      const db = await setup();
      let view = await startDraft(db, P1, NOW, seed);
      const all = await db.select().from(cards);
      await db
        .insert(marketPrices)
        .values(all.map((c) => ({ cardId: c.id, week: '2026-11-30', price: Math.ceil(c.basePrice * 3) })))
        .onConflictDoUpdate({ target: [marketPrices.cardId, marketPrices.week], set: { price: sql`excluded.price` } });
      for (let i = 0; i < SLOTS.length; i++) view = await pickCard(db, P1, view.id, cheapestAffordable(view).id);
      expect(view.status).toBe('complete');
      expect(view.capLeft).toBeGreaterThanOrEqual(0);
    }
  });

  it('refuses a second active draft row for a player', async () => {
    const db = await setup();
    await startDraft(db, P1, NOW, 41);
    const [row] = await db.select().from(drafts);
    const rest = { ...row, id: undefined };
    await expect(db.insert(drafts).values(rest)).rejects.toThrow();
  });

  it('returns the same draft for concurrent starts', async () => {
    const db = await setup();
    const [a, b] = await Promise.all([startDraft(db, P1, NOW, 51), startDraft(db, P1, NOW, 52)]);
    expect(b.id).toBe(a.id);
    expect(await db.select().from(drafts)).toHaveLength(1);
  });

  it('counts offers only for affordable options, including rerolls', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 61);
    await rerollOptions(db, P1, view.id);
    const [draft] = await db.select().from(drafts);
    const stats = await db.select().from(cardStats);
    const offered = stats.reduce((n, r) => n + r.offers, 0);
    const first = view.options.filter((o) => o.affordable).length;
    const second = draft.options.filter((o) => o.price <= draft.budget).length;
    expect(offered).toBe(first + second);
  });
});
