# Plan 4a: Server-Resolved Games and Modes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A saved team can play a full run through the API: the Champions Gauntlet (8 champions) or Shuffle (other players' and bot teams), with the server holding the seed and resolving every possession, display names, and weekly and all-time leaderboards. Plan 4b adds the screens.

**Architecture:** The engine stops trusting a client-reported meter: it derives the needle position from the tap time. Games are stored as seed + team snapshots + decision list; each request rebuilds the `Game` by replaying the decisions, applies one new decision, and stores the result. Pure rules (`needle`, `schedule`, `bots`, `runState`, `name`) are separate from database services, and route handlers stay thin.

**Tech Stack:** Existing: Next.js 16, Drizzle 0.45, PGlite for tests, zod 4, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md` sections 7, 8, 10, 11.

All commands run from `web/`. Lib code uses relative imports. Read `web/AGENTS.md` and the Next.js route docs before writing route handlers. Do not run `npm run build` while a dev server is running in `web/`. Commit messages end with a blank line and the attribution line given by the controller.

---

## Decisions this plan makes (recorded in the spec in Task 8)

- Clutch input is `{ kind: 'clutch', option, tapMs }`. The needle is a triangle wave: period 1600 ms, or 1100 ms when late and close; its starting phase is drawn from the game seed. `tapMs` must be between 120 and 5000, or null for no tap. The server also rejects a `tapMs` more than 500 ms longer than the time since it issued the prompt.
- The 5-second call timer is enforced by the browser. The server applies the default decision only when a prompt has been unanswered for 120 seconds (disconnects).
- A player has at most one active run. Abandoning ends it and keeps its wins.
- A champions run's 8 opponents are fixed when it starts. A Shuffle opponent is chosen when each game is created, derived from the run seed, so it cannot be rerolled.
- Shuffle bands: wins 0 is below 65; wins n (1 to 7) is `[62 + 3n, 65 + 3n)`; 8 or more is 86 and up. A band with `k < 20` saved teams uses a saved team with probability `k / 20`, otherwise a bot. Bot teams are not stored; they are drafted on demand to be as close to the band's middle as the $110 cap allows.
- Leaderboards show each player's best ended run: most wins, then point differential, then earliest.

## Files

```
web/lib/
  errors.ts                 ApiError (status + message); DraftError extends it
  engine/needle.ts          needle position from tap time
  engine/{types,game,autoplay,simulate,index}.ts   updated for tapMs
  db/schema.ts              + runs, games
  play/types.ts             Opponent, views
  play/teams.ts             card ids -> engine Team and opponents
  play/schedule.ts          champions schedule
  play/runState.ts          what a finished game does to a run
  play/shuffle.ts           bands, bot teams, opponent choice
  play/service.ts           runs, games, decisions
  player/name.ts            display-name validation
  player/service.ts         set name, me
  leaderboard/service.ts    leaderboards
web/app/api/
  me/route.ts  player/route.ts  leaderboard/route.ts
  runs/route.ts  runs/[id]/route.ts  runs/[id]/game/route.ts  runs/[id]/abandon/route.ts
  games/[id]/route.ts  games/[id]/decision/route.ts
```

---

### Task 1: The engine derives the meter from the tap time

**Files:**
- Create: `lib/engine/needle.ts`, `lib/engine/__tests__/needle.test.ts`
- Modify: `lib/engine/types.ts`, `lib/engine/game.ts`, `lib/engine/autoplay.ts`, `lib/engine/simulate.ts`, `lib/engine/index.ts`, `lib/engine/__tests__/game.test.ts`

- [ ] **Step 0: Branch.** This plan is committed on `plan-4a-games` (cut from `main`): `git checkout plan-4a-games && git pull`

- [ ] **Step 1: Failing test** `lib/engine/__tests__/needle.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { MIN_TAP_MS } from '../clutch';
import { CLUTCH_LIMIT_MS, FAST_PERIOD_MS, SLOW_PERIOD_MS, needlePosition, tapMsFor } from '../needle';

describe('needlePosition', () => {
  const n = { periodMs: 1000, phase: 0 };
  it('sweeps up then back down once per period', () => {
    expect(needlePosition(n, 0)).toBeCloseTo(0);
    expect(needlePosition(n, 250)).toBeCloseTo(0.5);
    expect(needlePosition(n, 500)).toBeCloseTo(1);
    expect(needlePosition(n, 750)).toBeCloseTo(0.5);
    expect(needlePosition(n, 1000)).toBeCloseTo(0);
  });
  it('starts at the phase offset', () => {
    expect(needlePosition({ periodMs: 1000, phase: 0.25 }, 0)).toBeCloseTo(0.5);
  });
  it('runs faster under pressure', () => {
    expect(FAST_PERIOD_MS).toBeLessThan(SLOW_PERIOD_MS);
  });
});

describe('tapMsFor', () => {
  it('finds a legal tap time that lands on the target', () => {
    for (const phase of [0, 0.1, 0.37, 0.5, 0.93]) {
      for (const target of [0, 0.3, 0.55, 0.8, 1]) {
        for (const periodMs of [SLOW_PERIOD_MS, FAST_PERIOD_MS]) {
          const ms = tapMsFor({ periodMs, phase }, target);
          expect(ms).toBeGreaterThanOrEqual(MIN_TAP_MS);
          expect(ms).toBeLessThanOrEqual(CLUTCH_LIMIT_MS);
          expect(needlePosition({ periodMs, phase }, ms)).toBeCloseTo(target, 6);
        }
      }
    }
  });
});
```
Run `npx vitest run lib/engine/__tests__/needle.test.ts` — expect FAIL (no module).

- [ ] **Step 2: Implement** `lib/engine/needle.ts`:
```ts
import { MIN_TAP_MS } from './clutch';

export const CLUTCH_LIMIT_MS = 5000;
export const SLOW_PERIOD_MS = 1600;
export const FAST_PERIOD_MS = 1100;

export interface Needle {
  /** Time for one full sweep up and back. */
  periodMs: number;
  /** Starting point in the cycle, 0..1. */
  phase: number;
}

/** Needle position (0..1) `tapMs` after the meter started: a triangle wave. */
export function needlePosition(needle: Needle, tapMs: number): number {
  const t = (needle.phase + tapMs / needle.periodMs) % 1;
  return t < 0.5 ? t * 2 : 2 - t * 2;
}

/** The earliest legal tap time at which the needle is at `target`. Used by bots and balance runs. */
export function tapMsFor(needle: Needle, target: number): number {
  const candidates: number[] = [];
  for (const t of [target / 2, 1 - target / 2]) {
    for (let k = -1; k <= 3; k++) {
      const ms = (t - needle.phase + k) * needle.periodMs;
      if (ms >= MIN_TAP_MS && ms <= CLUTCH_LIMIT_MS) candidates.push(ms);
    }
  }
  return Math.min(...candidates);
}
```
Run the test — expect PASS.

- [ ] **Step 3: Types.** In `lib/engine/types.ts`:
  - add `import type { Needle } from './needle';`
  - replace the clutch member of `Decision` with `| { kind: 'clutch'; option: ClutchOption; tapMs: number | null };`
  - in the clutch member of `Pending`, after `zones: Record<ClutchOption, MeterZone>;` add `needle: Needle;`
  - in `DriveLog`, replace the `clutch` field with `clutch: { option: ClutchOption; grade: MeterGrade; meter: number | null } | null;`

- [ ] **Step 4: Game.** In `lib/engine/game.ts`:
  - add `import { CLUTCH_LIMIT_MS, FAST_PERIOD_MS, SLOW_PERIOD_MS, needlePosition } from './needle';`
  - in `apply`, replace everything from the `if ((d.meter === null) !== (d.tapMs === null))` line through the final `this.finishDrive(...)` line of the clutch branch with:
```ts
    if (
      d.tapMs !== null &&
      !(typeof d.tapMs === 'number' && Number.isFinite(d.tapMs) && d.tapMs >= MIN_TAP_MS && d.tapMs <= CLUTCH_LIMIT_MS)
    ) {
      throw new GameError(`tapMs must be null or between ${MIN_TAP_MS} and ${CLUTCH_LIMIT_MS}`);
    }
    const meter = d.tapMs === null ? null : needlePosition(p.needle, d.tapMs);
    this.finishDrive({ option: d.option, grade: gradeMeter(p.zones[d.option], meter), meter });
```
  - in `startDrive`, replace the `this.pendingDecision = { kind: 'clutch', ... }; return;` block with:
```ts
      const zones = makeZones(this.rng, this.teams.human, offense === 'human' ? 'offense' : 'defense', meterBonus);
      const diff = this.st.score.human - this.st.score.opponent;
      const pressured = isLateAndClose(this.st.elapsed, this.st.quarter, diff);
      this.pendingDecision = {
        kind: 'clutch',
        possession: this.st.possession,
        offense,
        options: CLUTCH_OPTIONS,
        zones,
        needle: { periodMs: pressured ? FAST_PERIOD_MS : SLOW_PERIOD_MS, phase: this.rng.next() },
      };
      return;
```
  - change the `finishDrive` signature to `private finishDrive(clutch: { option: ClutchOption; grade: MeterGrade; meter: number | null } | null): void {`

- [ ] **Step 5: Policies.** In `lib/engine/autoplay.ts`: add `import { MIN_TAP_MS } from './clutch';` and `import { CLUTCH_LIMIT_MS, tapMsFor } from './needle';`, delete `TYPICAL_TAP_MS`, and replace both policies:
```ts
/** Random calls, power 30% of the time when available, random clutch option and a random tap time. */
export const randomPolicy: Policy = (p, driver) =>
  p.kind === 'call'
    ? { kind: 'call', call: driver.pick(p.options), power: p.powerAvailable && driver.chance(0.3) }
    : { kind: 'clutch', option: driver.pick(p.options), tapMs: MIN_TAP_MS + driver.next() * (CLUTCH_LIMIT_MS - MIN_TAP_MS) };

export const DEFAULT_TAP_ERROR = 0.2;

/** Random calls and clutch options; taps land within +/-tapError of the zone center, like a decent human. */
export function decentPolicy(tapError = DEFAULT_TAP_ERROR): Policy {
  return (p, driver) => {
    if (p.kind === 'call') return randomPolicy(p, driver);
    const option = driver.pick(p.options);
    const target = Math.min(1, Math.max(0, p.zones[option].center + (driver.next() - 0.5) * 2 * tapError));
    return { kind: 'clutch', option, tapMs: tapMsFor(p.needle, target) };
  };
}
```
Search the repo (`grep -rn TYPICAL_TAP_MS lib scripts`) and remove any other use of `TYPICAL_TAP_MS`; `scripts/balance.ts` and the balance test should only need `decentPolicy`/`randomPolicy`. In `simulate.ts` the default clutch decision becomes `{ kind: 'clutch', option: 'CONSERVATIVE', tapMs: null }`. In `index.ts` remove `TYPICAL_TAP_MS` from the autoplay export and add:
```ts
export { needlePosition, tapMsFor, CLUTCH_LIMIT_MS, type Needle } from './needle';
```

- [ ] **Step 6: Update `game.test.ts`.** Remove every `meter:` property from clutch decisions (for example `{ kind: 'clutch', option: 'CONSERVATIVE', tapMs: null }` and `{ kind: 'clutch', option: 'AGGRESSIVE', tapMs: 300 }`). In the malformed-decision test, replace the clutch cases built with the `c(meter, tapMs)` helper by:
```ts
          const c = (tapMs: unknown) =>
            expect(() => h.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs } as Decision)).toThrow(GameError);
          for (const bad of [Number.NaN, Infinity, '300', 50, 5001, undefined]) c(bad);
```
and add this test:
```ts
  it('derives the grade from the tap time, ignoring any client meter', () => {
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ human, opponent }, seed);
      for (let p = g.pending(); p; p = g.pending()) {
        if (p.kind === 'clutch') {
          const tapMs = tapMsFor(p.needle, p.zones.AGGRESSIVE.center);
          g.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs, meter: 0 } as Decision);
          const last = g.log().at(-1)!;
          expect(last.clutch?.grade).toBe('GREEN');
          expect(last.clutch?.meter).toBeCloseTo(p.zones.AGGRESSIVE.center, 6);
          return;
        }
        g.apply(defaultCall(p.offense));
      }
    }
    throw new Error('no clutch moment found');
  });
```
(import `tapMsFor` from `../needle`).

- [ ] **Step 7: Verify.** `npx vitest run lib/engine && npx tsc --noEmit && npm run lint && npm run balance`
Expected: all engine tests pass, including the balance ranges; the balance script still prints "great" above "decent" above "random". If a balance range fails, report the rates instead of widening it.

- [ ] **Step 8: Commit** `git add lib/engine && git commit -m "Engine: derive the clutch meter from the tap time"`

---

### Task 2: Runs and games tables

**Files:**
- Create: `lib/errors.ts`, `lib/play/types.ts`, `drizzle/0001_*.sql` (generated)
- Modify: `lib/db/schema.ts`, `lib/db/testing.ts`, `lib/draft/service.ts`, `lib/http.ts`
- Test: `lib/db/__tests__/schema.test.ts`

- [ ] **Step 1: Errors.** `lib/errors.ts`:
```ts
/** An error whose message is safe to show the player, with its HTTP status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
```
In `lib/draft/service.ts` replace the whole `DraftError` class with:
```ts
export class DraftError extends ApiError {
  constructor(status: number, message: string) {
    super(status, message);
    this.name = 'DraftError';
  }
}
```
and import `{ ApiError } from '../errors'`. In `lib/http.ts` import `{ ApiError } from './errors'` instead of `DraftError`, and check `err instanceof ApiError`.

- [ ] **Step 2: Play types.** `lib/play/types.ts`:
```ts
import type { CardColors } from '../db/schema';
import type { Decision, DriveLog, GameResult, Pending, Slot, Team } from '../engine/types';

export type Mode = 'champions' | 'shuffle';
export type RunStatus = 'active' | 'won' | 'lost' | 'abandoned';

export interface Opponent {
  kind: 'champion' | 'player' | 'bot';
  /** Champion id, saved team id, or "bot". */
  id: string;
  name: string;
  subtitle: string;
  teamRating: number;
  colors: CardColors;
  team: Team;
}

export interface RunGameSummary {
  number: number;
  opponent: string;
  you: number;
  them: number;
  won: boolean;
}

export interface RunView {
  id: string;
  mode: Mode;
  status: RunStatus;
  wins: number;
  pointDiff: number;
  /** Games needed to win a champions run; null for Shuffle. */
  length: number | null;
  dynasty: boolean;
  activeGameId: string | null;
  games: RunGameSummary[];
}

export interface GameView {
  id: string;
  runId: string;
  mode: Mode;
  number: number;
  status: 'active' | 'done';
  opponent: Pick<Opponent, 'kind' | 'name' | 'subtitle' | 'teamRating' | 'colors'>;
  youColors: CardColors;
  names: { human: Record<Slot, string>; opponent: Record<Slot, string> };
  powerName: string;
  state: { quarter: number; elapsed: number; score: { human: number; opponent: number }; overtime: boolean };
  /** Number of decisions applied so far; send it back with the next decision. */
  promptIndex: number;
  pending: Pending | null;
  drives: readonly DriveLog[];
  result: Pick<GameResult, 'winner' | 'score' | 'overtime'> | null;
  run: { wins: number; status: RunStatus };
}

export type { Decision };
```

- [ ] **Step 3: Schema.** Append to `lib/db/schema.ts` (add `import type { Decision, GameResult, Team } from '../engine/types';` merged with the existing Slot import, and `import type { Mode, Opponent, RunStatus } from '../play/types';`):
```ts
export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id').notNull().references(() => players.id),
    teamId: uuid('team_id').notNull().references(() => teams.id),
    mode: text('mode').$type<Mode>().notNull(),
    seed: integer('seed').notNull(),
    /** Champion ids in play order; empty for Shuffle. */
    schedule: jsonb('schedule').$type<string[]>().notNull(),
    wins: integer('wins').notNull().default(0),
    pointDiff: integer('point_diff').notNull().default(0),
    status: text('status').$type<RunStatus>().notNull().default('active'),
    /** Market week in which the run ended (for the weekly leaderboard). */
    week: text('week'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('runs_one_active_per_player').on(t.playerId).where(sql`status = 'active'`),
    index('runs_leaderboard_idx').on(t.mode, t.week),
    index('runs_team_idx').on(t.teamId),
  ],
);

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id').notNull().references(() => runs.id),
    number: integer('number').notNull(),
    opponent: jsonb('opponent').$type<Opponent>().notNull(),
    /** Snapshot, so rebuilding the card catalog never changes how a stored game replays. */
    human: jsonb('human').$type<Team>().notNull(),
    /** Server only. Never include it in any response. */
    seed: integer('seed').notNull(),
    decisions: jsonb('decisions').$type<Decision[]>().notNull(),
    status: text('status').$type<'active' | 'done'>().notNull().default('active'),
    result: jsonb('result').$type<GameResult>(),
    promptAt: timestamp('prompt_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('games_run_number').on(t.runId, t.number)],
);
```

- [ ] **Step 4: Migration and test.** Run `npm run db:generate` (creates `drizzle/0001_*.sql`). In `lib/db/__tests__/schema.test.ts` add `'games'` and `'runs'` to the expected table names.

- [ ] **Step 5: Test champions helper.** Append to `lib/db/testing.ts` (import `{ champions } from './schema'`):
```ts
/** The fixture has two champions; a Gauntlet needs eight. Adds copies of the first with rising ratings. */
export async function addTestChampions(db: Db, count: number): Promise<void> {
  const [first] = fixtureCatalog().championList;
  await db.insert(champions).values(
    Array.from({ length: count }, (_, i) => ({
      ...first,
      id: `CHAMP-TEST-${String(i).padStart(2, '0')}`,
      name: `Test '${String(i).padStart(2, '0')}`,
      teamRating: 60 + i,
    })),
  );
}
```

- [ ] **Step 6: Verify and commit.** `npx vitest run && npx tsc --noEmit && npm run lint`
`git add lib drizzle && git commit -m "Add runs and games tables"`

---

### Task 3: Teams from cards, champions schedule and run state

**Files:**
- Create: `lib/play/teams.ts`, `lib/play/schedule.ts`, `lib/play/runState.ts`
- Test: `lib/play/__tests__/rules.test.ts`, `lib/play/__tests__/teams.test.ts`

- [ ] **Step 1: Failing tests.** `lib/play/__tests__/rules.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { GAUNTLET_LENGTH, championSchedule } from '../schedule';
import { nextRunState } from '../runState';

const list = Array.from({ length: 27 }, (_, i) => ({ id: `C${String(i).padStart(2, '0')}`, teamRating: 70 + i / 2 }));

describe('championSchedule', () => {
  it('is 7 random champions in rising order, then the strongest', () => {
    const s = championSchedule(createRng(1), list);
    expect(s).toHaveLength(GAUNTLET_LENGTH);
    expect(new Set(s).size).toBe(8);
    expect(s[7]).toBe('C26');
    const ratings = s.map((id) => list.find((c) => c.id === id)!.teamRating);
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b));
  });
  it('is deterministic for a seed and varies across seeds', () => {
    expect(championSchedule(createRng(5), list)).toEqual(championSchedule(createRng(5), [...list].reverse()));
    expect(new Set(Array.from({ length: 20 }, (_, i) => championSchedule(createRng(i), list).join())).size).toBeGreaterThan(10);
  });
  it('needs at least 8 champions', () => {
    expect(() => championSchedule(createRng(1), list.slice(0, 7))).toThrow();
  });
});

describe('nextRunState', () => {
  const run = { mode: 'champions' as const, wins: 3, pointDiff: 10 };
  const result = (winner: 'human' | 'opponent', human: number, opponent: number) => ({ winner, score: { human, opponent } });
  it('adds a win and the margin', () => {
    expect(nextRunState(run, result('human', 21, 14))).toEqual({ wins: 4, pointDiff: 17, status: 'active' });
  });
  it('ends the run on a loss', () => {
    expect(nextRunState(run, result('opponent', 10, 24))).toEqual({ wins: 3, pointDiff: -4, status: 'lost' });
  });
  it('wins a champions run at 8, never a shuffle run', () => {
    expect(nextRunState({ ...run, wins: 7 }, result('human', 3, 0)).status).toBe('won');
    expect(nextRunState({ mode: 'shuffle', wins: 20, pointDiff: 0 }, result('human', 3, 0)).status).toBe('active');
  });
});
```
`lib/play/__tests__/teams.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { champions } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { Game } from '../../engine/game';
import { championOpponent, loadTeam } from '../teams';

describe('teams', () => {
  it('builds a playable engine team and champion opponent', async () => {
    const db = await seededTestDb();
    const [champ] = await db.select().from(champions).where(eq(champions.season, 2000));
    const loaded = await loadTeam(db, 'me', champ.cards);
    expect(loaded.team.cards.COACH.scheme).toBeTruthy();
    expect(loaded.colors.primary).toMatch(/^#/);
    const opp = await championOpponent(db, champ.id);
    expect(opp.name).toBe(champ.name.toUpperCase());
    expect(opp.subtitle).toBe(champ.title);
    expect(() => new Game({ human: loaded.team, opponent: opp.team }, 1)).not.toThrow();
  });
  it('fails loudly for a missing card', async () => {
    const db = await seededTestDb();
    const [champ] = await db.select().from(champions).limit(1);
    await expect(loadTeam(db, 'x', { ...champ.cards, QB: 'QB-1900-NOPE' })).rejects.toThrow(/NOPE/);
  });
});
```
Run `npx vitest run lib/play` — expect FAIL.

- [ ] **Step 2: Implement.** `lib/play/schedule.ts`:
```ts
import type { Rng } from '../engine/rng';

export const GAUNTLET_LENGTH = 8;

export interface RankedChampion {
  id: string;
  teamRating: number;
}

const byStrength = (a: RankedChampion, b: RankedChampion) => a.teamRating - b.teamRating || (a.id < b.id ? -1 : 1);

/** 7 random champions from weakest to strongest, then the strongest champion of all (spec section 8). */
export function championSchedule(rng: Rng, champions: readonly RankedChampion[]): string[] {
  if (champions.length < GAUNTLET_LENGTH) throw new Error(`A Gauntlet needs ${GAUNTLET_LENGTH} champions`);
  const sorted = [...champions].sort(byStrength);
  const strongest = sorted.pop()!;
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  }
  return [...sorted.slice(0, GAUNTLET_LENGTH - 1).sort(byStrength), strongest].map((c) => c.id);
}
```
`lib/play/runState.ts`:
```ts
import type { GameResult } from '../engine/types';
import { GAUNTLET_LENGTH } from './schedule';
import type { Mode, RunStatus } from './types';

export function nextRunState(
  run: { mode: Mode; wins: number; pointDiff: number },
  result: Pick<GameResult, 'winner' | 'score'>,
): { wins: number; pointDiff: number; status: RunStatus } {
  const won = result.winner === 'human';
  const wins = run.wins + (won ? 1 : 0);
  const pointDiff = run.pointDiff + result.score.human - result.score.opponent;
  if (!won) return { wins, pointDiff, status: 'lost' };
  return { wins, pointDiff, status: run.mode === 'champions' && wins >= GAUNTLET_LENGTH ? 'won' : 'active' };
}
```
`lib/play/teams.ts`:
```ts
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, champions, type CardColors } from '../db/schema';
import { teamFromCards } from '../draft/teamRating';
import { SLOTS, type Scheme, type Slot, type Team } from '../engine/types';
import type { Opponent } from './types';

/** An engine team built from card ids, plus the QB card's colors for the scoreboard. */
export async function loadTeam(db: Db, id: string, cardIds: Record<Slot, string>): Promise<{ team: Team; colors: CardColors }> {
  const wanted = SLOTS.map((s) => cardIds[s]);
  const rows = await db.select().from(cards).where(inArray(cards.id, wanted));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = wanted.filter((w) => !byId.has(w));
  if (missing.length) throw new Error(`Team ${id} is missing cards ${missing.join(', ')}`);
  const team = teamFromCards(
    id,
    wanted.map((w) => {
      const c = byId.get(w)!;
      return { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined };
    }),
  );
  return { team, colors: byId.get(cardIds.QB)!.colors };
}

export async function championOpponent(db: Db, championId: string): Promise<Opponent> {
  const [champ] = await db.select().from(champions).where(eq(champions.id, championId));
  if (!champ) throw new Error(`Unknown champion ${championId}`);
  const { team, colors } = await loadTeam(db, champ.id, champ.cards);
  return {
    kind: 'champion',
    id: champ.id,
    name: champ.name.toUpperCase(),
    subtitle: champ.title,
    teamRating: champ.teamRating,
    colors,
    team,
  };
}
```

- [ ] **Step 3: Verify and commit.** `npx vitest run lib/play && npx tsc --noEmit && npm run lint`
`git add lib/play && git commit -m "Add champion schedule, run state and team loading"`

---

### Task 4: Shuffle opponents and bot teams

**Files:**
- Create: `lib/play/shuffle.ts`
- Test: `lib/play/__tests__/shuffle.test.ts`

- [ ] **Step 1: Failing test:**
```ts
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

  it('can pick another player’s team from a finished run, never my own or a used one', async () => {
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
```
Run — expect FAIL.

- [ ] **Step 2: Implement** `lib/play/shuffle.ts`:
```ts
import { and, eq, gte, inArray, lt, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, players, runs, teams } from '../db/schema';
import { CAP, cheapestBySlot, dealOptions, minRestCost, shuffledSlots } from '../draft/rules';
import { teamRating } from '../draft/teamRating';
import type { PoolCard } from '../draft/types';
import type { Rng } from '../engine/rng';
import { SLOTS, type Scheme, type Slot, type Team } from '../engine/types';
import { loadPools } from '../market/service';
import { loadTeam } from './teams';
import type { Opponent } from './types';

export const BAND_FULL_SIZE = 20;
const BOT_CANDIDATES = 40;
const BOT_NAMES = ['BLITZ', 'GRIDIRON', 'HAIL MARY', 'RED ZONE', 'IRON CURTAIN', 'PLAY ACTION'];

export function bandFor(wins: number): { min: number; max: number } {
  const n = Math.min(wins, 8);
  return { min: n === 0 ? 0 : 62 + 3 * n, max: n >= 8 ? Infinity : 65 + 3 * n };
}

/** One draft by the same rules a player follows: mostly buys the priciest affordable card. */
function botDraft(rng: Rng, pools: Record<Slot, PoolCard[]>, cheapest: Record<Slot, number>): Record<Slot, string> {
  const order = shuffledSlots(rng);
  const picks = {} as Record<Slot, string>;
  let capLeft = CAP;
  order.forEach((slot, round) => {
    const budget = capLeft - minRestCost(order.slice(round + 1), cheapest);
    const affordable = dealOptions(rng, pools[slot], budget).filter((o) => o.price <= budget);
    const choice = rng.chance(0.6) ? affordable.reduce((a, b) => (b.price > a.price ? b : a)) : rng.pick(affordable);
    picks[slot] = choice.cardId;
    capLeft -= choice.price;
  });
  return picks;
}

/** A bot team drafted on demand, as close to the band's middle as the cap allows. */
export async function botOpponent(db: Db, rng: Rng, week: string, wins: number): Promise<Opponent> {
  const pools = await loadPools(db, week);
  const cheapest = cheapestBySlot(pools);
  const candidates = Array.from({ length: BOT_CANDIDATES }, () => botDraft(rng, pools, cheapest));
  const ids = [...new Set(candidates.flatMap((c) => SLOTS.map((s) => c[s])))];
  const rows = await db
    .select({ id: cards.id, slot: cards.slot, name: cards.name, rating: cards.rating, scheme: cards.scheme })
    .from(cards)
    .where(inArray(cards.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const { min, max } = bandFor(wins);
  const target = max === Infinity ? min + 3 : min === 0 ? max - 3 : (min + max) / 2;

  let best: { picks: Record<Slot, string>; rating: number } | undefined;
  for (const picks of candidates) {
    const team: Team = {
      id: 'bot',
      cards: Object.fromEntries(
        SLOTS.map((s) => {
          const c = byId.get(picks[s])!;
          return [s, { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined }];
        }),
      ) as Team['cards'],
    };
    const rating = teamRating(team);
    if (!best || Math.abs(rating - target) < Math.abs(best.rating - target)) best = { picks, rating };
  }
  const { team, colors } = await loadTeam(db, 'bot', best!.picks);
  return { kind: 'bot', id: 'bot', name: `${rng.pick(BOT_NAMES)} BOT`, subtitle: 'Computer team', teamRating: best!.rating, colors, team };
}

export async function shuffleOpponent(
  db: Db,
  args: { playerId: string; wins: number; usedIds: string[]; rng: Rng; week: string },
): Promise<Opponent> {
  const { min, max } = bandFor(args.wins);
  const inBand = [ne(teams.playerId, args.playerId), ne(runs.status, 'active'), gte(teams.teamRating, min)];
  if (max !== Infinity) inBand.push(lt(teams.teamRating, max));
  const rows = await db
    .selectDistinct({ id: teams.id, cards: teams.cards, rating: teams.teamRating, name: players.displayName })
    .from(teams)
    .innerJoin(runs, eq(runs.teamId, teams.id))
    .innerJoin(players, eq(players.id, teams.playerId))
    .where(and(...inBand))
    .orderBy(teams.id);
  const eligible = rows.filter((r) => !args.usedIds.includes(r.id));
  if (eligible.length === 0 || !args.rng.chance(Math.min(1, eligible.length / BAND_FULL_SIZE))) {
    return botOpponent(db, args.rng, args.week, args.wins);
  }
  const chosen = args.rng.pick(eligible);
  const { team, colors } = await loadTeam(db, chosen.id, chosen.cards);
  const owner = (chosen.name ?? 'Anonymous').toUpperCase();
  return { kind: 'player', id: chosen.id, name: `${owner}'S DYNASTY`, subtitle: 'Player team', teamRating: chosen.rating, colors, team };
}
```
Note: with one eligible team the saved team is chosen 5% of the time; the test tries up to 300 seeds. Don't change the probability to make the test faster.

- [ ] **Step 3: Verify and commit.** `npx vitest run lib/play && npx tsc --noEmit && npm run lint`
`git add lib/play && git commit -m "Add Shuffle opponents and bot teams"`

---

### Task 5: Run and game service

**Files:**
- Create: `lib/play/service.ts`
- Test: `lib/play/__tests__/service.test.ts`

- [ ] **Step 1: Failing test:**
```ts
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { games, players, runs } from '../../db/schema';
import { addTestChampions, seededTestDb } from '../../db/testing';
import { pickCard, startDraft } from '../../draft/service';
import { tapMsFor } from '../../engine/needle';
import { SLOTS, type Decision, type Pending } from '../../engine/types';
import { abandonRun, createGame, getGame, getRun, startRun, submitDecision } from '../service';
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
    expect(JSON.stringify(a)).not.toContain('seed');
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
});
```
Run — expect FAIL.

- [ ] **Step 2: Implement** `lib/play/service.ts`:
```ts
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { champions, games, players, runs, teams } from '../db/schema';
import { dealSeed } from '../draft/rules';
import { Game } from '../engine/game';
import { POWER_NAMES } from '../engine/powers';
import { createRng } from '../engine/rng';
import { defaultDecision } from '../engine/simulate';
import { GameError, SLOTS, type Decision, type Slot, type Team } from '../engine/types';
import { ApiError } from '../errors';
import { weekKey } from '../market/week';
import { nextRunState } from './runState';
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

/** Rebuilds the live game from its stored decisions. */
function replay(row: GameRow): Game {
  const game = new Game({ human: row.human, opponent: row.opponent.team }, row.seed);
  for (const d of row.decisions) game.apply(d);
  return game;
}

const namesOf = (team: Team) => Object.fromEntries(SLOTS.map((s) => [s, team.cards[s].name])) as Record<Slot, string>;

function gameView(row: GameRow, run: RunRow, game = replay(row)): GameView {
  const state = game.state();
  const result = game.result();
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
    state: { quarter: state.quarter, elapsed: state.elapsed, score: state.score, overtime: state.overtime },
    promptIndex: row.decisions.length,
    pending: row.status === 'active' && run.status === 'active' ? game.pending() : null,
    drives: game.log(),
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
    const [ended] = await tx
      .update(runs)
      .set({ status: 'abandoned', week: weekKey(now), endedAt: now })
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
      .values({ runId: run.id, number, opponent, human, seed: randomSeed(), decisions: [], promptAt: now, createdAt: now })
      .returning();
    return gameView(row, run);
  });
}

/** Locks the game and its run, checking ownership. */
async function lockGame(db: Db, playerId: string, gameId: string): Promise<{ row: GameRow; run: RunRow }> {
  const [row] = await db.select().from(games).where(eq(games.id, gameId)).for('update');
  if (!row) throw new ApiError(404, 'Game not found');
  const [run] = await db.select().from(runs).where(and(eq(runs.id, row.runId), eq(runs.playerId, playerId))).for('update');
  if (!run) throw new ApiError(404, 'Game not found');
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
```
`youColors` uses the house palette on purpose: your team is mixed from several franchises.

- [ ] **Step 3: Verify and commit.** `npx vitest run lib/play && npx vitest run && npx tsc --noEmit && npm run lint`
`git add lib/play && git commit -m "Add run and game service with server-resolved play"`

---

### Task 6: Display names and leaderboards

**Files:**
- Create: `lib/player/name.ts`, `lib/player/service.ts`, `lib/leaderboard/service.ts`
- Test: `lib/player/__tests__/name.test.ts`, `lib/leaderboard/__tests__/service.test.ts`

Note: `lib/player.ts` (the cookie helper) already exists; a folder `lib/player/` next to it is allowed, and `import ... from './player'` still resolves to `player.ts`. Keep the cookie helper where it is.

- [ ] **Step 1: Failing tests.** `lib/player/__tests__/name.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { validateDisplayName } from '../name';

describe('validateDisplayName', () => {
  it('trims and collapses spaces', () => {
    expect(validateDisplayName('  Mike   D ')).toBe('Mike D');
  });
  it('allows real football names that contain short blocked words', () => {
    expect(validateDisplayName('Dickerson 29')).toBe('Dickerson 29');
    expect(validateDisplayName('Hancock')).toBe('Hancock');
    expect(validateDisplayName('Cassel')).toBe('Cassel');
  });
  it('rejects bad lengths and characters', () => {
    for (const bad of ['a', 'x'.repeat(17), '<script>', 'tab\tname', 'emoji \u{1F600}', 42, null]) {
      expect(() => validateDisplayName(bad)).toThrow();
    }
  });
  it('rejects profanity, including spaced and digit-swapped spellings', () => {
    for (const bad of ['fuck', 'F U C K', 'sh1t head', 'a55hole', 'Dick', 'big ass']) {
      expect(() => validateDisplayName(bad)).toThrow(/different name/);
    }
  });
});
```
`lib/leaderboard/__tests__/service.test.ts`:
```ts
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
```
Run both — expect FAIL.

- [ ] **Step 2: Implement.** `lib/player/name.ts`:
```ts
import { ApiError } from '../errors';

const ALLOWED = /^[A-Za-z0-9 _.-]{2,16}$/;
/** Blocked anywhere, even with spaces or punctuation between letters. */
const BLOCKED_ANYWHERE = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'hitler', 'penis', 'vagina', 'pussy', 'asshole'];
/** Blocked only as whole words, so names like Dickerson or Cassel are allowed. */
const BLOCKED_WORDS = ['ass', 'cock', 'dick', 'nazi', 'rape'];
const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

const normalize = (s: string) => s.toLowerCase().replace(/[013457]/g, (d) => SWAPS[d]);

export function validateDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') throw new ApiError(400, 'Send a name');
  const name = raw.trim().replace(/ +/g, ' ');
  if (!ALLOWED.test(name)) throw new ApiError(400, 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores');
  const plain = normalize(name);
  const joined = plain.replace(/[^a-z]/g, '');
  const words = plain.split(/[^a-z]+/);
  if (BLOCKED_ANYWHERE.some((w) => joined.includes(w)) || words.some((w) => BLOCKED_WORDS.includes(w))) {
    throw new ApiError(400, 'Pick a different name');
  }
  return name;
}
```
`lib/player/service.ts`:
```ts
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { players, runs, teams } from '../db/schema';
import { validateDisplayName } from './name';

export interface MeView {
  displayName: string | null;
  team: { id: string; teamRating: number } | null;
  activeRunId: string | null;
}

export async function setDisplayName(db: Db, playerId: string, raw: unknown): Promise<MeView> {
  const displayName = validateDisplayName(raw);
  await db.update(players).set({ displayName }).where(eq(players.id, playerId));
  return getMe(db, playerId);
}

export async function getMe(db: Db, playerId: string): Promise<MeView> {
  const [player] = await db.select().from(players).where(eq(players.id, playerId));
  const [team] = await db.select().from(teams).where(eq(teams.playerId, playerId)).orderBy(desc(teams.createdAt)).limit(1);
  const [run] = await db.select().from(runs).where(and(eq(runs.playerId, playerId), eq(runs.status, 'active')));
  return {
    displayName: player?.displayName ?? null,
    team: team ? { id: team.id, teamRating: team.teamRating } : null,
    activeRunId: run?.id ?? null,
  };
}
```
`lib/leaderboard/service.ts`:
```ts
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
```

- [ ] **Step 3: Verify and commit.** `npx vitest run && npx tsc --noEmit && npm run lint`
`git add lib/player lib/leaderboard && git commit -m "Add display names and leaderboards"`

---

### Task 7: API routes

**Files:**
- Create: the nine route files listed under Files.

All follow the same shape as the existing draft routes: validate the id, validate the body, resolve the player, call one service, `errorResponse` on failure.

- [ ] **Step 1: Write the routes.**

`app/api/me/route.ts`:
```ts
import { connection } from 'next/server';
import { getDb } from '@/lib/db/client';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { getMe } from '@/lib/player/service';

export async function GET() {
  try {
    await connection();
    const db = getDb();
    return Response.json(await getMe(db, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/player/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { setDisplayName } from '@/lib/player/service';

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { displayName?: unknown } | null;
    const db = getDb();
    return Response.json(await setDisplayName(db, await currentPlayerId(db), body?.displayName));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/leaderboard/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse } from '@/lib/http';
import { leaderboard } from '@/lib/leaderboard/service';
import { currentPlayerId } from '@/lib/player';

const Query = z.object({ mode: z.enum(['champions', 'shuffle']), scope: z.enum(['week', 'all']) });

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const parsed = Query.safeParse({ mode: params.get('mode') ?? 'champions', scope: params.get('scope') ?? 'week' });
    if (!parsed.success) throw new ApiError(400, 'Unknown leaderboard');
    const db = getDb();
    return Response.json(await leaderboard(db, parsed.data.mode, parsed.data.scope, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/runs/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse } from '@/lib/http';
import { startRun } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

const Body = z.object({ teamId: z.uuid(), mode: z.enum(['champions', 'shuffle']) });

export async function POST(req: NextRequest) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Send { teamId, mode }');
    const db = getDb();
    return Response.json(await startRun(db, await currentPlayerId(db), parsed.data.teamId, parsed.data.mode));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/runs/[id]/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { getRun } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/runs/[id]'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Run not found');
    const db = getDb();
    return Response.json(await getRun(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/runs/[id]/game/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { createGame } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/runs/[id]/game'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Run not found');
    const db = getDb();
    return Response.json(await createGame(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/runs/[id]/abandon/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { abandonRun } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/runs/[id]/abandon'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Run not found');
    const db = getDb();
    return Response.json(await abandonRun(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/games/[id]/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { getGame } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/games/[id]'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Game not found');
    const db = getDb();
    return Response.json(await getGame(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```
`app/api/games/[id]/decision/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { submitDecision } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

const Body = z.object({
  promptIndex: z.number().int().min(0),
  decision: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('call'), call: z.enum(['FEED', 'AIR', 'BLEED', 'BLITZ', 'COVER', 'BASE']), power: z.boolean() }),
    z.object({ kind: z.literal('clutch'), option: z.enum(['AGGRESSIVE', 'CONSERVATIVE']), tapMs: z.number().min(0).max(60_000).nullable() }),
  ]),
});

export async function POST(req: NextRequest, ctx: RouteContext<'/api/games/[id]/decision'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Game not found');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Send { promptIndex, decision }');
    const db = getDb();
    const { promptIndex, decision } = parsed.data;
    return Response.json(await submitDecision(db, await currentPlayerId(db), id, promptIndex, decision));
  } catch (err) {
    return errorResponse(err);
  }
}
```

- [ ] **Step 2: Verify** (no dev server running): `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`. The build must succeed without `DATABASE_URL`, and every new route must be listed as dynamic.

- [ ] **Step 3: Smoke test against the real database** (skip and report if Docker is not running): `docker compose up -d db`, set `DATABASE_URL=postgres://playdynasty:playdynasty@localhost:5433/playdynasty`, `npm run db:migrate && npm run db:seed`, start `npx next dev -p 3011` in the background, then with one curl cookie jar: draft a team (POST /api/drafts, pick 7 times), PUT /api/player, POST /api/runs for `champions`, POST /api/runs/{id}/game, then loop POST /api/games/{id}/decision answering each `pending` (calls: first option, power false; clutch: option AGGRESSIVE, tapMs null) until `status` is `done`; check no response contains `"seed"`; GET /api/leaderboard?mode=champions&scope=all. Stop the server. Report statuses and the final score.

- [ ] **Step 4: Commit** `git add app/api && git commit -m "Add run, game, player and leaderboard API routes"`

---

### Task 8: Spec, push and pull request

**Files:** Modify `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`

- [ ] **Step 1:** In section 7 "Determinism and server-resolved play", change the clutch decision format to `{ kind: 'clutch', option, tapMs (120 to 5000, or null) }`, and replace the "replaces the engine's current client-reported meter" sentence with: "The needle sweeps up and down once every 1.6 s, or 1.1 s when late and close, starting at a phase drawn from the seed. The server rejects a tap more than 500 ms longer than the time since it issued the prompt." In section 7 "Player interaction" item 1 add: "The browser enforces the 5-second timer; the server applies the default decision to a prompt unanswered for 120 seconds."
- [ ] **Step 2:** In section 8, add the one-active-run rule, abandoning, fixed champions schedule, Shuffle opponent derivation, the band table and saved/bot probability, and "leaderboards show each player's best ended run" exactly as in this plan's Decisions section. In section 10 replace the `runs` and `games` rows with: `| runs | id, player, team, mode, seed, champion schedule, wins, point differential, status, week ended |` and `| games | id, run, number, opponent snapshot, your team snapshot, seed (server only), decisions, status, result |`.
- [ ] **Step 3:** `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`, commit `Spec: server play and game modes`, push, and `gh pr create --base main --title "PlayDynasty Plan 4a: server-resolved games and modes"` with a summary and test plan.
