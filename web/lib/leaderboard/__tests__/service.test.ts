import { describe, expect, it } from 'vitest';
import { players, runs, teams, drafts } from '../../db/schema';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/client';
import type { RunStatus } from '../../play/types';
import { leaderboard } from '../service';

const NOW = new Date('2026-12-01T15:00:00Z');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

async function team(db: Db, playerId: string): Promise<string> {
  const [draft] = await db
    .insert(drafts)
    .values({ playerId, week: 'w', seed: 1, slotOrder: [], capLeft: 0, budget: 0, minPrices: {} as never, options: [], picks: [], status: 'complete' })
    .returning();
  const [row] = await db
    .insert(teams)
    .values({ playerId, draftId: draft.id, cards: {} as never, prices: {} as never, teamRating: 70 })
    .returning();
  return row.id;
}

describe('leaderboard', () => {
  it('shows each player once with their best run, ranked, without ids', async () => {
    const db = await createTestDb();
    await db.insert(players).values([{ id: A, displayName: 'Ana' }, { id: B }]);
    const ta = await team(db, A);
    const tb = await team(db, B);
    const run = (playerId: string, teamId: string, wins: number, pointDiff: number, week: string, status: RunStatus = 'lost') => ({
      playerId, teamId, mode: 'champions' as const, seed: 1, schedule: [], wins, pointDiff, week, status, endedAt: NOW,
    });
    await db.insert(runs).values([
      run(A, ta, 2, 10, '2026-11-30'),
      run(A, ta, 5, 3, '2026-11-23'),
      run(B, tb, 2, 25, '2026-11-30'),
      run(B, tb, 8, 90, '2026-11-23', 'won'),
    ]);
    const all = await leaderboard(db, 'champions', 'all', A, NOW);
    expect(all.map((r) => [r.rank, r.name, r.wins, r.dynasty, r.you])).toEqual([
      [1, 'ANONYMOUS', 8, true, false],
      [2, 'ANA', 5, false, true],
    ]);
    const week = await leaderboard(db, 'champions', 'week', A, NOW);
    expect(week.map((r) => [r.name, r.wins, r.pointDiff])).toEqual([
      ['ANONYMOUS', 2, 25],
      ['ANA', 2, 10],
    ]);
    expect(JSON.stringify(all)).not.toContain(A);
    expect(await leaderboard(db, 'shuffle', 'all', A, NOW)).toEqual([]);
  });

  it('ignores active runs', async () => {
    const db = await createTestDb();
    await db.insert(players).values([{ id: A }]);
    const ta = await team(db, A);
    await db.insert(runs).values({ playerId: A, teamId: ta, mode: 'shuffle', seed: 1, schedule: [], wins: 9 });
    expect(await leaderboard(db, 'shuffle', 'all', A, NOW)).toEqual([]);
  });
});
