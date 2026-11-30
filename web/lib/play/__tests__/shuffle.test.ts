import { describe, expect, it } from 'vitest';
import { players, runs, teams } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { pickCard, startDraft } from '../../draft/service';
import { createRng } from '../../engine/rng';
import { SLOTS } from '../../engine/types';
import { bandFor, botOpponent, shuffleOpponent } from '../shuffle';

const NOW = new Date('2026-12-01T15:00:00Z');
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = await seededTestDb();
  await db.insert(players).values([{ id: ME }, { id: OTHER, displayName: 'Mike' }]);
  return db;
}

async function draftTeam(db: Awaited<ReturnType<typeof setup>>, player: string, seed: number) {
  let view = await startDraft(db, player, NOW, seed);
  for (let i = 0; i < SLOTS.length; i++) {
    const pick = view.options.filter((o) => o.affordable).sort((a, b) => a.price - b.price)[0];
    view = await pickCard(db, player, view.id, pick.id);
  }
  return view.teamId!;
}

describe('bandFor', () => {
  it('rises 3 points per win and is open at both ends', () => {
    expect(bandFor(0)).toEqual({ min: 0, max: 65 });
    expect(bandFor(1)).toEqual({ min: 65, max: 68 });
    expect(bandFor(7)).toEqual({ min: 83, max: 86 });
    expect(bandFor(8)).toEqual({ min: 86, max: Infinity });
    expect(bandFor(30)).toEqual({ min: 86, max: Infinity });
  });
});

describe('botOpponent', () => {
  it('drafts a labeled bot deterministically', async () => {
    const db = await setup();
    const a = await botOpponent(db, createRng(3), '2026-11-30', 2);
    const b = await botOpponent(db, createRng(3), '2026-11-30', 2);
    expect(a.kind).toBe('bot');
    expect(a.name).toContain('BOT');
    expect(b.team).toEqual(a.team);
    expect(Object.keys(a.team.cards).sort()).toEqual([...SLOTS].sort());
  });
});

describe('shuffleOpponent', () => {
  it('uses bots when no saved team is eligible', async () => {
    const db = await setup();
    const opp = await shuffleOpponent(db, { playerId: ME, wins: 0, usedIds: [], rng: createRng(1), week: '2026-11-30' });
    expect(opp.kind).toBe('bot');
  });

  it('can pick another player team from a finished run, never my own or a used one', async () => {
    const db = await setup();
    const mine = await draftTeam(db, ME, 1);
    const theirs = await draftTeam(db, OTHER, 2);
    for (const [playerId, teamId] of [[ME, mine], [OTHER, theirs]]) {
      await db.insert(runs).values({ playerId, teamId, mode: 'shuffle', seed: 1, schedule: [], status: 'lost' });
    }
    // Put both saved teams in the first band.
    await db.update(teams).set({ teamRating: 60 });
    const seen = new Set<string>();
    // One eligible team is chosen 1 time in 20, so try enough seeds that missing it is practically impossible.
    for (let i = 0; i < 300 && !seen.has(theirs); i++) {
      const opp = await shuffleOpponent(db, { playerId: ME, wins: 0, usedIds: [], rng: createRng(i), week: '2026-11-30' });
      seen.add(opp.kind === 'bot' ? 'bot' : opp.id);
      if (opp.kind === 'player') expect(opp.name).toBe('MIKE\'S DYNASTY');
    }
    expect(seen.has(theirs)).toBe(true);
    expect(seen.has(mine)).toBe(false);
    for (let i = 0; i < 60; i++) {
      const opp = await shuffleOpponent(db, { playerId: ME, wins: 0, usedIds: [theirs], rng: createRng(i), week: '2026-11-30' });
      expect(opp.kind).toBe('bot');
    }
  });
});
