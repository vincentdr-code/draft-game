import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { players, runs } from '../../db/schema';
import { addTestChampions, seededTestDb } from '../../db/testing';
import { pickCard, startDraft } from '../../draft/service';
import { SLOTS } from '../../engine/types';
import { ApiError } from '../../errors';
import { abandonRun, startRun } from '../../play/service';
import { getRecap } from '../service';

const T0 = new Date('2026-12-01T15:00:00Z');
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = await seededTestDb();
  await addTestChampions(db, 10);
  await db.insert(players).values([{ id: ME, displayName: 'Dan' }, { id: OTHER }]);
  const teamFor = async (playerId: string) => {
    let view = await startDraft(db, playerId, T0, 7);
    for (let i = 0; i < SLOTS.length; i++) {
      const pick = view.options.filter((o) => o.affordable).sort((a, b) => b.price - a.price)[0];
      view = await pickCard(db, playerId, view.id, pick.id);
    }
    return view.teamId!;
  };
  return { db, teamFor };
}

describe('getRecap', () => {
  it('refuses a run that is still active, and unknown runs', async () => {
    const { db, teamFor } = await setup();
    const run = await startRun(db, ME, await teamFor(ME), 'champions', T0);
    await expect(getRecap(db, run.id)).rejects.toThrow(ApiError);
    await expect(getRecap(db, '33333333-3333-4333-8333-333333333333')).rejects.toThrow(ApiError);
  });

  it('shows an ended run with its cards, name, headline and rank', async () => {
    const { db, teamFor } = await setup();
    const run = await startRun(db, ME, await teamFor(ME), 'champions', T0);
    await abandonRun(db, ME, run.id, T0);
    const recap = await getRecap(db, run.id);
    expect(recap.status).toBe('abandoned');
    expect(recap.playerName).toBe('DAN');
    expect(recap.cards.map((c) => c.slot)).toEqual([...SLOTS]);
    expect(recap.headline).toMatch(/BEFORE CALLING IT AT 0-0$/);
    expect(recap.rank).toBe(1);
    expect(recap.final).toBeNull();
    expect(JSON.stringify(recap)).not.toContain(ME);
  });

  it('ranks behind another player whose best run is better', async () => {
    const { db, teamFor } = await setup();
    const mine = await startRun(db, ME, await teamFor(ME), 'champions', T0);
    await abandonRun(db, ME, mine.id, T0);
    const theirs = await startRun(db, OTHER, await teamFor(OTHER), 'champions', T0);
    await abandonRun(db, OTHER, theirs.id, T0);
    await db.update(runs).set({ wins: 3 }).where(eq(runs.id, theirs.id));
    expect((await getRecap(db, mine.id)).rank).toBe(2);
    expect((await getRecap(db, theirs.id)).rank).toBe(1);
  });
});
