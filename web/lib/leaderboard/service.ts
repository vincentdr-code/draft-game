import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import { players, runs } from '../db/schema';
import { weekKey } from '../market/week';
import type { Mode } from '../play/types';

export type Scope = 'week' | 'all';

export interface LeaderRow {
  rank: number;
  name: string;
  wins: number;
  pointDiff: number;
  dynasty: boolean;
  you: boolean;
}

export async function leaderboard(
  db: Db,
  mode: Mode,
  scope: Scope,
  playerId: string,
  now = new Date(),
  limit = 25,
): Promise<LeaderRow[]> {
  const filters = [eq(runs.mode, mode), ne(runs.status, 'active')];
  if (scope === 'week') filters.push(eq(runs.week, weekKey(now)));
  const best = await db
    .selectDistinctOn([runs.playerId], {
      playerId: runs.playerId,
      name: players.displayName,
      wins: runs.wins,
      pointDiff: runs.pointDiff,
      status: runs.status,
      endedAt: runs.endedAt,
    })
    .from(runs)
    .innerJoin(players, eq(players.id, runs.playerId))
    .where(and(...filters))
    .orderBy(runs.playerId, desc(runs.wins), desc(runs.pointDiff), asc(runs.endedAt));
  return best
    .sort((a, b) => b.wins - a.wins || b.pointDiff - a.pointDiff || (a.endedAt?.getTime() ?? 0) - (b.endedAt?.getTime() ?? 0))
    .slice(0, limit)
    .map((r, i) => ({
      rank: i + 1,
      name: (r.name ?? 'Anonymous').toUpperCase(),
      wins: r.wins,
      pointDiff: r.pointDiff,
      dynasty: r.status === 'won',
      you: r.playerId === playerId,
    }));
}
