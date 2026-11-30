import { eq } from 'drizzle-orm';
import { ApiError } from '../../errors';
import { describe, expect, it } from 'vitest';
import { games, players, runs } from '../../db/schema';
import { addTestChampions, seededTestDb } from '../../db/testing';
import { pickCard, startDraft } from '../../draft/service';
import { tapMsFor } from '../../engine/needle';
import { SLOTS, type Decision, type Pending } from '../../engine/types';
import { ENGINE_VERSION, simulate } from '../../engine';
import { abandonRun, createGame, getGame, getRun, startRun, submitDecision } from '../service';
import { forfeitMargin } from '../runState';
import type { GameView } from '../types';

const T0 = new Date('2026-12-01T15:00:00Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = await seededTestDb();
  await addTestChampions(db, 10);
  await db.insert(players).values([{ id: ME }, { id: OTHER }]);
  let view = await startDraft(db, ME, T0, 7);
  for (let i = 0; i < SLOTS.length; i++) {
    const pick = view.options.filter((o) => o.affordable).sort((a, b) => b.price - a.price)[0];
    view = await pickCard(db, ME, view.id, pick.id);
  }
  return { db, teamId: view.teamId! };
}

const answer = (p: Pending): Decision =>
  p.kind === 'call'
    ? { kind: 'call', call: p.options[0], power: false }
    : { kind: 'clutch', option: 'AGGRESSIVE', tapMs: tapMsFor(p.needle, p.zones.AGGRESSIVE.center) };

async function playOut(db: Awaited<ReturnType<typeof setup>>['db'], game: GameView): Promise<GameView> {
  let view = game;
  let clock = 10;
  while (view.pending) {
    clock += 10;
    view = await submitDecision(db, ME, view.id, view.promptIndex, answer(view.pending), at(clock));
  }
  return view;
}

describe('play service', () => {
  it('starts one run at a time and checks team ownership', async () => {
    const { db, teamId } = await setup();
    await expect(startRun(db, OTHER, teamId, 'champions', T0)).rejects.toMatchObject({ status: 404 });
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    expect(run).toMatchObject({ mode: 'champions', status: 'active', wins: 0, length: 8, games: [] });
    expect((await startRun(db, ME, teamId, 'shuffle', T0)).id).toBe(run.id);
  });

  it('creates a game once and never exposes the seed', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const a = await createGame(db, ME, run.id, T0);
    const b = await createGame(db, ME, run.id, T0);
    expect(b.id).toBe(a.id);
    expect(a.opponent.kind).toBe('champion');
    expect(a.pending).not.toBeNull();
    const json = JSON.stringify(a);
    expect(json).not.toContain('seed');
    const [row] = await db.select().from(games).where(eq(games.id, a.id));
    expect(row.seed).toMatch(/^[0-9a-f]{64}$/);
    expect(json).not.toContain(row.seed);
    expect(json).not.toContain('"rating"');
    expect(Object.keys(a.opponent).sort()).toEqual(['colors', 'kind', 'name', 'subtitle', 'teamRating']);
    expect(Object.keys(a.names.human).every((k) => typeof (a.names.human as Record<string, unknown>)[k] === 'string')).toBe(true);
    await expect(getGame(db, OTHER, a.id, T0)).rejects.toMatchObject({ status: 404 });
  });

  it('plays a game to the end and updates the run', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const done = await playOut(db, await createGame(db, ME, run.id, T0));
    expect(done.status).toBe('done');
    expect(done.result).not.toBeNull();
    const after = await getRun(db, ME, run.id);
    expect(after.games).toHaveLength(1);
    const won = done.result!.winner === 'human';
    expect(after.wins).toBe(won ? 1 : 0);
    expect(after.status).toBe(won ? 'active' : 'lost');
    const [row] = await db.select().from(runs).where(eq(runs.id, run.id));
    expect(row.week).toBe(won ? null : '2026-11-30');
    if (won) expect((await createGame(db, ME, run.id, at(999))).number).toBe(2);
    else await expect(createGame(db, ME, run.id, at(999))).rejects.toMatchObject({ status: 409 });
  });

  it('rejects stale, illegal and impossible decisions without changing the game', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    const good = answer(game.pending!);
    await expect(submitDecision(db, ME, game.id, 3, good, at(1))).rejects.toMatchObject({ status: 409 });
    await expect(
      submitDecision(db, ME, game.id, 0, { kind: 'clutch', option: 'AGGRESSIVE', tapMs: 300 }, at(1)),
    ).rejects.toMatchObject({ status: 400 });
    expect((await getGame(db, ME, game.id, at(2))).promptIndex).toBe(0);
  });

  it('rejects a tap longer than the time since the prompt', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    let view = await createGame(db, ME, run.id, T0);
    let clock = 0;
    while (view.pending && view.pending.kind !== 'clutch') {
      clock += 10;
      view = await submitDecision(db, ME, view.id, view.promptIndex, answer(view.pending), at(clock));
    }
    if (!view.pending) return; // this seed had no clutch moment
    await expect(
      submitDecision(db, ME, view.id, view.promptIndex, { kind: 'clutch', option: 'AGGRESSIVE', tapMs: 4000 }, at(clock + 1)),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('applies the default decision to a prompt left too long', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    const later = await getGame(db, ME, game.id, at(121));
    expect(later.promptIndex).toBe(1);
    const [row] = await db.select().from(games).where(eq(games.id, game.id));
    expect(row.decisions).toHaveLength(1);
    // Reading again immediately does not apply another one.
    expect((await getGame(db, ME, game.id, at(122))).promptIndex).toBe(1);
  });

  it('abandons a run and blocks its game', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'shuffle', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    const ended = await abandonRun(db, ME, run.id, at(5));
    expect(ended.status).toBe('abandoned');
    await expect(submitDecision(db, ME, game.id, 0, answer(game.pending!), at(6))).rejects.toMatchObject({ status: 409 });
    expect((await startRun(db, ME, teamId, 'champions', at(7))).id).not.toBe(run.id);
  });

  it('stores the engine version and refuses to continue a game from another version', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    const [row] = await db.select().from(games).where(eq(games.id, game.id));
    expect(row.engineVersion).toBe(ENGINE_VERSION);
    await db.update(games).set({ engineVersion: ENGINE_VERSION + 1 }).where(eq(games.id, game.id));
    await expect(getGame(db, ME, game.id, at(1))).rejects.toMatchObject({ status: 409 });
    await expect(submitDecision(db, ME, game.id, 0, answer(game.pending!), at(2))).rejects.toMatchObject({ status: 409 });
    // The run can still be ended.
    expect((await abandonRun(db, ME, run.id, at(3))).status).toBe('abandoned');
  });

  it('returns 409, not a crash, when a stored game cannot be replayed', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    await db.update(games).set({ decisions: [{ kind: 'bogus' } as unknown as Decision] }).where(eq(games.id, game.id));
    await expect(getGame(db, ME, game.id, at(1))).rejects.toMatchObject({ status: 409 });
  });

  it('shows a finished game from its stored result even after the engine version changes', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const done = await playOut(db, await createGame(db, ME, run.id, T0));
    await db.update(games).set({ engineVersion: ENGINE_VERSION + 1, decisions: [] }).where(eq(games.id, done.id));
    const again = await getGame(db, ME, done.id, at(9999));
    expect(again.status).toBe('done');
    expect(again.result).toEqual(done.result);
    expect(again.state.score).toEqual(done.result!.score);
    expect(again.state.elapsed).toBe(3600);
    expect(again.drives).toEqual(done.drives);
    expect(again.pending).toBeNull();
  });


  it('counts an abandoned game as a forfeit and ends it', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'shuffle', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    const ended = await abandonRun(db, ME, run.id, at(5));
    const [row] = await db.select().from(games).where(eq(games.id, game.id));
    expect(row.status).toBe('done');
    expect(row.result!.winner).toBe('opponent');
    expect(row.result!.score).toEqual({ human: 0, opponent: 0 });
    expect(ended.pointDiff).toBe(-21);
    expect(ended.activeGameId).toBeNull();
  });

  it('forfeits by at least 21 points even when ahead, and by the deficit when further behind', () => {
    expect(forfeitMargin({ human: 14, opponent: 0 })).toBe(-21);
    expect(forfeitMargin({ human: 0, opponent: 0 })).toBe(-21);
    expect(forfeitMargin({ human: 0, opponent: 28 })).toBe(-28);
    expect(forfeitMargin({ human: 10, opponent: 14 })).toBe(-21);
  });

  it('applies the forfeit margin to a game abandoned mid-way', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'shuffle', T0, 5);
    let view = await createGame(db, ME, run.id, T0);
    let clock = 0;
    while (view.pending && view.state.score.human === view.state.score.opponent) {
      clock += 10;
      view = await submitDecision(db, ME, view.id, view.promptIndex, answer(view.pending), at(clock));
    }
    if (view.status === 'done') return; // finished level; nothing to forfeit
    const { human, opponent } = view.state.score;
    const ended = await abandonRun(db, ME, run.id, at(clock + 1));
    expect(ended.pointDiff).toBe(Math.min(human - opponent, -21));
    const [row] = await db.select().from(games).where(eq(games.id, view.id));
    expect(row.result!.score).toEqual({ human, opponent });
    expect(row.result!.drives.length).toBe(view.drives.length);
  });

  it('rejects a decision that is not an object', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    for (const bad of [null, 'AGGRESSIVE', 7]) {
      await expect(submitDecision(db, ME, game.id, 0, bad as unknown as Decision, at(1))).rejects.toMatchObject({ status: 400 });
    }
  });

  it('lets a finished server game be audited with simulate()', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const done = await playOut(db, await createGame(db, ME, run.id, T0));
    const [row] = await db.select().from(games).where(eq(games.id, done.id));
    expect(simulate(row.human, row.opponent.team, row.seed, row.decisions)).toEqual(row.result);
  });

  it('lets unexpected replay errors through instead of calling them a stale game', async () => {
    const { db, teamId } = await setup();
    const run = await startRun(db, ME, teamId, 'champions', T0, 5);
    const game = await createGame(db, ME, run.id, T0);
    await db.update(games).set({ decisions: {} as never }).where(eq(games.id, game.id));
    const err = await getGame(db, ME, game.id, at(1)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ApiError);
  });
});
