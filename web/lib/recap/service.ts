import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, games, players, runs, teams } from '../db/schema';
import { SLOTS, type DriveLog } from '../engine/types';
import { ApiError } from '../errors';
import { bestPerformer, boxScore, headline, shortName } from './text';
import type { RecapCard, RecapView } from './types';

const NOT_FOUND = 'Recap not found';

/** An ended run as a public recap. Never includes player ids or game seeds. */
export async function getRecap(db: Db, runId: string): Promise<RecapView> {
  const [row] = await db
    .select({ run: runs, team: teams, name: players.displayName })
    .from(runs)
    .innerJoin(teams, eq(teams.id, runs.teamId))
    .innerJoin(players, eq(players.id, runs.playerId))
    .where(eq(runs.id, runId));
  if (!row || row.run.status === 'active') throw new ApiError(404, NOT_FOUND);
  const { run, team } = row;
  const status = run.status as RecapView['status'];

  const cardRows = await db.select().from(cards).where(inArray(cards.id, Object.values(team.cards)));
  const byId = new Map(cardRows.map((c) => [c.id, c]));
  const recapCards: RecapCard[] = SLOTS.map((slot) => {
    const c = byId.get(team.cards[slot]);
    if (!c) throw new Error(`Card ${team.cards[slot]} is missing`);
    return { slot, name: c.name, season: c.season, cityLabel: c.cityLabel, tier: c.tier, statLine: c.statLine, colors: c.colors };
  });

  const gameRows = (await db.select().from(games).where(eq(games.runId, run.id)).orderBy(asc(games.number))).filter(
    (g) => g.result,
  );
  const summaries = gameRows.map((g) => ({
    number: g.number,
    opponent: g.opponent.name,
    you: g.result!.score.human,
    them: g.result!.score.opponent,
    won: g.result!.winner === 'human',
  }));
  const wins = summaries.filter((g) => g.won).length;
  const losses = summaries.length - wins;

  const allDrives: DriveLog[] = gameRows.flatMap((g) => g.result!.drives);
  const slot = bestPerformer(allDrives);
  const star = recapCards.find((c) => c.slot === slot)!;

  const last = gameRows.at(-1);
  const final = last
    ? (() => {
        const { human, opponent } = boxScore(last.result!.drives, last.result!.overtime);
        return {
          opponent: last.opponent.name,
          subtitle: last.opponent.subtitle,
          human,
          opponentPoints: opponent,
          total: { human: last.result!.score.human, opponent: last.result!.score.opponent },
          overtime: last.result!.overtime,
        };
      })()
    : null;

  return {
    id: run.id,
    mode: run.mode,
    status,
    playerName: (row.name ?? 'Anonymous').toUpperCase(),
    wins,
    losses,
    pointDiff: run.pointDiff,
    headline: headline({ star: shortName(star.name, star.season), slot, mode: run.mode, status, wins, losses }),
    cards: recapCards,
    games: summaries,
    final,
    rank: await rankOf(db, run),
    endedAt: (run.endedAt ?? run.createdAt).toISOString(),
  };
}

/** 1 + the number of other players whose best ended run in this mode beats this run. */
async function rankOf(db: Db, run: typeof runs.$inferSelect): Promise<number> {
  const endedAt = run.endedAt ?? run.createdAt;
  const better = sql`(${runs.wins} > ${run.wins}
    or (${runs.wins} = ${run.wins} and ${runs.pointDiff} > ${run.pointDiff})
    or (${runs.wins} = ${run.wins} and ${runs.pointDiff} = ${run.pointDiff} and ${runs.endedAt} < ${endedAt.toISOString()}::timestamptz))`;
  const [{ count }] = await db
    .select({ count: sql<number>`count(distinct ${runs.playerId})::int` })
    .from(runs)
    .where(and(eq(runs.mode, run.mode), ne(runs.status, 'active'), ne(runs.playerId, run.playerId), better));
  return count + 1;
}
