import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { champions, games, players, runs, teams } from '../db/schema';
import { dealSeed } from '../draft/rules';
import { Game } from '../engine/game';
import { ENGINE_VERSION } from '../engine';
import { POWER_NAMES } from '../engine/powers';
import { createRng } from '../engine/rng';
import { defaultDecision } from '../engine/simulate';
import { GameError, SLOTS, type Decision, type DriveLog, type Slot, type Team } from '../engine/types';
import { ApiError } from '../errors';
import { weekKey } from '../market/week';
import { forfeitMargin, nextRunState } from './runState';
import { GAUNTLET_LENGTH, championSchedule } from './schedule';
import { shuffleOpponent } from './shuffle';
import { championOpponent, loadTeam } from './teams';
import type { GameView, Mode, RunView } from './types';

export const STALE_PROMPT_MS = 120_000;
export const TAP_SLACK_MS = 500;

type RunRow = typeof runs.$inferSelect;
type GameRow = typeof games.$inferSelect;

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; // fits a Postgres integer
}

/** 256 random bits as 64 hex characters: the key of a game's secure random stream. */
function randomGameSeed(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function findRun(db: Db, playerId: string, runId: string, lock: boolean): Promise<RunRow> {
  const query = db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.playerId, playerId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw new ApiError(404, 'Run not found');
  return row;
}

async function runView(db: Db, run: RunRow): Promise<RunView> {
  const rows = await db.select().from(games).where(eq(games.runId, run.id)).orderBy(asc(games.number));
  const active = run.status === 'active' ? rows.find((g) => g.status === 'active') : undefined;
  return {
    id: run.id,
    mode: run.mode,
    status: run.status,
    wins: run.wins,
    pointDiff: run.pointDiff,
    length: run.mode === 'champions' ? GAUNTLET_LENGTH : null,
    dynasty: run.status === 'won',
    activeGameId: active?.id ?? null,
    games: rows
      .filter((g) => g.result)
      .map((g) => ({
        number: g.number,
        opponent: g.opponent.name,
        you: g.result!.score.human,
        them: g.result!.score.opponent,
        won: g.result!.winner === 'human',
      })),
  };
}

const CANNOT_CONTINUE = "This game can't continue after an update; end the run from the play screen";

/** Rebuilds the live game from its stored decisions. */
function replay(row: GameRow): Game {
  if (row.engineVersion !== ENGINE_VERSION) throw new ApiError(409, CANNOT_CONTINUE);
  try {
    const game = new Game({ human: row.human, opponent: row.opponent.team }, row.seed);
    for (const d of row.decisions) game.apply(d);
    return game;
  } catch (err) {
    if (err instanceof GameError) throw new ApiError(409, CANNOT_CONTINUE);
    throw err; // a real bug should stay a 500
  }
}

const namesOf = (team: Team) => Object.fromEntries(SLOTS.map((s) => [s, team.cards[s].name])) as Record<Slot, string>;

function gameView(row: GameRow, run: RunRow, live?: Game): GameView {
  // A finished game is shown from its stored result, so later engine changes cannot rewrite history.
  const stored = row.status === 'done' ? row.result : null;
  const game = stored ? null : (live ?? replay(row));
  const state = game?.state();
  const result = stored ?? game!.result();
  const { kind, name, subtitle, teamRating, colors } = row.opponent;
  return {
    id: row.id,
    runId: run.id,
    mode: run.mode,
    number: row.number,
    status: row.status,
    opponent: { kind, name, subtitle, teamRating, colors },
    youColors: { primary: '#ff2e88', secondary: '#39d0ff', accent: '#ffe23d' },
    names: { human: namesOf(row.human), opponent: namesOf(row.opponent.team) },
    powerName: POWER_NAMES[row.human.cards.COACH.scheme!],
    state: stored
      ? {
          quarter: stored.drives.length > 0 ? stored.drives[stored.drives.length - 1].quarter : 4,
          elapsed: 3600,
          score: stored.score,
          overtime: stored.overtime,
        }
      : { quarter: state!.quarter, elapsed: state!.elapsed, score: state!.score, overtime: state!.overtime },
    promptIndex: row.decisions.length,
    pending: row.status === 'active' && run.status === 'active' && game ? game.pending() : null,
    drives: stored ? stored.drives : game!.log(),
    result: result ? { winner: result.winner, score: result.score, overtime: result.overtime } : null,
    run: { wins: run.wins, status: run.status },
  };
}

/** Returns the player's active run, or starts one with the given team. */
export async function startRun(
  db: Db,
  playerId: string,
  teamId: string,
  mode: Mode,
  now = new Date(),
  seed = randomSeed(),
): Promise<RunView> {
  return db.transaction(async (tx) => {
    await tx.select().from(players).where(eq(players.id, playerId)).for('update');
    const [active] = await tx.select().from(runs).where(and(eq(runs.playerId, playerId), eq(runs.status, 'active')));
    if (active) return runView(tx, active);
    const [team] = await tx.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.playerId, playerId)));
    if (!team) throw new ApiError(404, 'Team not found');
    const schedule =
      mode === 'champions'
        ? championSchedule(createRng(seed), await tx.select({ id: champions.id, teamRating: champions.teamRating }).from(champions))
        : [];
    const [row] = await tx.insert(runs).values({ playerId, teamId, mode, seed, schedule, createdAt: now }).returning();
    return runView(tx, row);
  });
}

export async function getRun(db: Db, playerId: string, runId: string): Promise<RunView> {
  return runView(db, await findRun(db, playerId, runId, false));
}

export async function abandonRun(db: Db, playerId: string, runId: string, now = new Date()): Promise<RunView> {
  return db.transaction(async (tx) => {
    const run = await findRun(tx, playerId, runId, true);
    if (run.status !== 'active') throw new ApiError(409, 'This run is already over');
    // Leaving a game in progress counts as a loss, so quitting never improves point differential.
    // Lock order: run first (above), then the game (see lockGame).
    const [open] = await tx
      .select()
      .from(games)
      .where(and(eq(games.runId, run.id), eq(games.status, 'active')))
      .for('update');
    let margin = -21;
    if (open) {
      let score = { human: 0, opponent: 0 };
      let drives: DriveLog[] = [];
      let overtime = false;
      try {
        const live = replay(open);
        const state = live.state();
        score = { ...state.score };
        overtime = state.overtime;
        drives = live.log() as DriveLog[];
      } catch {
        // A game that cannot be replayed is charged the minimum forfeit.
      }
      margin = forfeitMargin(score);
      await tx
        .update(games)
        .set({ status: 'done', result: { score, winner: 'opponent', overtime, drives }, promptAt: now })
        .where(eq(games.id, open.id));
    }
    const [ended] = await tx
      .update(runs)
      .set({ status: 'abandoned', pointDiff: run.pointDiff + (open ? margin : 0), week: weekKey(now), endedAt: now })
      .where(eq(runs.id, run.id))
      .returning();
    return runView(tx, ended);
  });
}

/** Returns the run's game in progress, or creates the next one. */
export async function createGame(db: Db, playerId: string, runId: string, now = new Date()): Promise<GameView> {
  return db.transaction(async (tx) => {
    const run = await findRun(tx, playerId, runId, true);
    if (run.status !== 'active') throw new ApiError(409, 'This run is over');
    const played = await tx.select().from(games).where(eq(games.runId, run.id)).orderBy(asc(games.number));
    const open = played.find((g) => g.status === 'active');
    if (open) return gameView(open, run);
    const number = played.length + 1;
    const [team] = await tx.select().from(teams).where(eq(teams.id, run.teamId));
    const opponent =
      run.mode === 'champions'
        ? await championOpponent(tx, run.schedule[number - 1])
        : await shuffleOpponent(tx, {
            playerId,
            wins: run.wins,
            usedIds: played.map((g) => g.opponent.id),
            rng: createRng(dealSeed(run.seed, number, false)),
            week: weekKey(now),
          });
    const human = (await loadTeam(tx, team.id, team.cards)).team;
    const [row] = await tx
      .insert(games)
      .values({ runId: run.id, number, opponent, human, seed: randomGameSeed(), engineVersion: ENGINE_VERSION, decisions: [], promptAt: now, createdAt: now })
      .returning();
    return gameView(row, run);
  });
}

/**
 * Locks the run, then the game, checking ownership.
 * LOCK ORDER RULE: every transaction locks a run row before any of its game rows (createGame and
 * abandonRun lock the run first too). Locking in one order everywhere prevents deadlocks.
 */
async function lockGame(db: Db, playerId: string, gameId: string): Promise<{ row: GameRow; run: RunRow }> {
  const [peek] = await db.select({ runId: games.runId }).from(games).where(eq(games.id, gameId));
  if (!peek) throw new ApiError(404, 'Game not found');
  const [run] = await db.select().from(runs).where(and(eq(runs.id, peek.runId), eq(runs.playerId, playerId))).for('update');
  if (!run) throw new ApiError(404, 'Game not found');
  const [row] = await db.select().from(games).where(and(eq(games.id, gameId), eq(games.runId, run.id))).for('update');
  if (!row) throw new ApiError(404, 'Game not found');
  return { row, run };
}

/** Applies one validated decision and stores the outcome. */
async function advance(db: Db, row: GameRow, run: RunRow, game: Game, decision: Decision, now: Date): Promise<GameView> {
  try {
    game.apply(decision);
  } catch (err) {
    if (err instanceof GameError) throw new ApiError(400, err.message);
    throw err;
  }
  // Store only the fields the engine reads.
  const clean: Decision =
    decision.kind === 'call'
      ? { kind: 'call', call: decision.call, power: decision.power }
      : { kind: 'clutch', option: decision.option, tapMs: decision.tapMs };
  const result = game.result();
  const [nextRow] = await db
    .update(games)
    .set({ decisions: [...row.decisions, clean], promptAt: now, status: result ? 'done' : 'active', result })
    .where(eq(games.id, row.id))
    .returning();
  let nextRun = run;
  if (result) {
    const state = nextRunState(run, result);
    const over = state.status !== 'active';
    [nextRun] = await db
      .update(runs)
      .set({ ...state, week: over ? weekKey(now) : null, endedAt: over ? now : null })
      .where(eq(runs.id, run.id))
      .returning();
  }
  return gameView(nextRow, nextRun, game);
}

const isStale = (row: GameRow, now: Date) => now.getTime() - row.promptAt.getTime() > STALE_PROMPT_MS;

export async function getGame(db: Db, playerId: string, gameId: string, now = new Date()): Promise<GameView> {
  return db.transaction(async (tx) => {
    const { row, run } = await lockGame(tx, playerId, gameId);
    if (row.status === 'active' && run.status === 'active' && isStale(row, now)) {
      const game = replay(row);
      return advance(tx, row, run, game, defaultDecision(game.pending()!), now);
    }
    return gameView(row, run);
  });
}

export async function submitDecision(
  db: Db,
  playerId: string,
  gameId: string,
  promptIndex: number,
  decision: Decision,
  now = new Date(),
): Promise<GameView> {
  if (typeof decision !== 'object' || decision === null) throw new ApiError(400, 'Decision must be an object');
  return db.transaction(async (tx) => {
    const { row, run } = await lockGame(tx, playerId, gameId);
    if (row.status !== 'active' || run.status !== 'active') throw new ApiError(409, 'This game is over');
    if (promptIndex !== row.decisions.length) throw new ApiError(409, 'The game has moved on; reload it');
    const game = replay(row);
    if (isStale(row, now)) return advance(tx, row, run, game, defaultDecision(game.pending()!), now);
    const elapsed = now.getTime() - row.promptAt.getTime();
    if (decision.kind === 'clutch' && decision.tapMs !== null && decision.tapMs > elapsed + TAP_SLACK_MS) {
      throw new ApiError(400, 'That tap is longer than the time since the prompt');
    }
    return advance(tx, row, run, game, decision, now);
  });
}
