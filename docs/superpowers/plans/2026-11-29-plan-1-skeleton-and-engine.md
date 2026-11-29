# Plan 1: Project Skeleton and Game Engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Next.js app in `web/` with tests and CI, and build the deterministic, interactive game engine (`web/lib/engine`) that every later plan uses.

**Architecture:** The engine is plain TypeScript with no browser or server dependencies. A `Game` class is a state machine: it exposes the next decision the human must make (`pending()`), takes that decision (`apply()`), and resolves possessions with a seeded random generator. `simulate()` replays a game from a seed and a list of decisions, which is how the server will verify results later. `autoPlay()` plays a full game with a policy, used by tests, the balance script, and (in Plan 4) bot teams.

**Tech Stack:** Next.js (App Router, TypeScript), Vitest, tsx, GitHub Actions. Node 22.

**Spec:** `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md` (sections 3 and 7).

---

## Repository layout after this plan

```
draft-game/
  .github/workflows/ci.yml        CI: lint, test, build for web/
  docs/superpowers/...            spec and plans
  web/                            Next.js app (Railway service, Plan 5)
    app/layout.tsx                root layout, pixel font, disclaimer footer
    app/page.tsx                  placeholder home page
    lib/engine/
      types.ts                    shared types and GameError
      rng.ts                      seeded random generator, weightedPick
      strength.ts                 scheme bonuses, offense/defense strength, edge
      calls.ts                    call lists and outcome multipliers
      drive.ts                    possession outcome weights and resolution
      clutch.ts                   clutch triggers, timing-meter zones and grading
      powers.ts                   coach powers
      ai.ts                       opponent call policy
      game.ts                     Game state machine
      simulate.ts                 replay from seed + inputs, default decisions
      autoplay.ts                 play a whole game with a policy
      index.ts                    public exports
      __tests__/*.test.ts         unit tests (+ fixtures.ts)
    scripts/balance.ts            prints win-rate tables for tuning
    vitest.config.ts
  data/                           Python data build (Plan 2, not in this plan)
```

Engine files import each other with relative paths (no `@/` alias) so the balance script and tests run without extra config.

---

### Task 1: Scaffold the Next.js app, Vitest and CI

**Files:**
- Create: `web/` (via create-next-app)
- Modify: `web/app/page.tsx`, `web/app/layout.tsx`, `web/package.json`
- Create: `web/vitest.config.ts`, `.github/workflows/ci.yml`

- [ ] **Step 1: Create a branch**

Run (from the repo root `C:\Users\danie\projects\draft-game`):
```bash
git checkout design-spec && git pull && git checkout -b plan-1-engine
```
(The spec and this plan live on `design-spec`, which is not merged into `main` yet, so branch from it. The Task 8 pull request into `main` then carries the docs too.)

- [ ] **Step 2: Scaffold the app**

```bash
mkdir web && cd web
npx create-next-app@latest . --ts --eslint --app --no-src-dir --no-tailwind --import-alias "@/*" --use-npm --yes
```
Expected: "Success! Created web at ...". If it asks about Turbopack or React Compiler, accept the defaults.

- [ ] **Step 3: Add test tooling**

```bash
npm install -D vitest tsx
```
Then in `web/package.json`, add to `"scripts"`:
```json
"test": "vitest run",
"test:watch": "vitest",
"balance": "tsx scripts/balance.ts"
```

Create `web/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['lib/**/*.test.ts'],
    environment: 'node',
  },
});
```

- [ ] **Step 4: Replace the placeholder page and layout**

`web/app/layout.tsx`:
```tsx
import type { Metadata } from 'next';
import { Press_Start_2P } from 'next/font/google';
import './globals.css';

const pixel = Press_Start_2P({ weight: '400', subsets: ['latin'], variable: '--font-pixel' });

export const metadata: Metadata = {
  title: 'All-Time Draft',
  description: 'Draft an all-time football team under a moving salary cap, then run the gauntlet.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={pixel.variable}>
      <body>
        {children}
        <footer className="disclaimer">
          Fan-made game. Not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL
          Players Association.
        </footer>
      </body>
    </html>
  );
}
```

`web/app/page.tsx`:
```tsx
export default function Home() {
  return (
    <main className="home">
      <h1>ALL-TIME DRAFT</h1>
      <p>INSERT COIN · COMING SOON</p>
    </main>
  );
}
```

Replace the whole of `web/app/globals.css` with:
```css
:root {
  --bg: #0b0b1e;
  --pink: #ff2e88;
  --blue: #39d0ff;
  --yellow: #ffe23d;
  --text: #e8f7ff;
}
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
body {
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-pixel), monospace;
  background-image: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 3px);
}
.home { min-height: 80vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; }
.home h1 { color: var(--pink); text-shadow: 0 0 12px var(--pink); font-size: clamp(20px, 5vw, 48px); text-align: center; }
.home p { color: var(--yellow); font-size: 12px; }
.disclaimer { font-size: 8px; line-height: 1.8; color: #9aa; text-align: center; padding: 16px; }
```
Delete `web/app/page.module.css` if create-next-app made one.

- [ ] **Step 5: Add CI**

Create `.github/workflows/ci.yml` at the repo root:
```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  web:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: web
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: web/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm test -- --passWithNoTests
      - run: npm run build
```

- [ ] **Step 6: Verify locally**

```bash
npm run lint && npm test -- --passWithNoTests && npm run build
```
Expected: lint passes, Vitest reports "No test files found, exiting with code 0", build succeeds.

- [ ] **Step 7: Commit**

```bash
cd ..
git add web .github
git commit -m "Scaffold Next.js app with Vitest and CI"
```

---

### Task 2: Seeded random generator

**Files:**
- Create: `web/lib/engine/rng.ts`
- Test: `web/lib/engine/__tests__/rng.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/engine/__tests__/rng.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createRng, weightedPick } from '../rng';

describe('createRng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, () => a.next());
    const seqB = Array.from({ length: 5 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('gives different sequences for different seeds', () => {
    expect(createRng(1).next()).not.toEqual(createRng(2).next());
  });

  it('returns numbers in [0, 1)', () => {
    const rng = createRng(3);
    for (let i = 0; i < 1000; i++) {
      const n = rng.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it('int stays within inclusive bounds', () => {
    const rng = createRng(4);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(rng.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('pick throws on an empty list', () => {
    expect(() => createRng(5).pick([])).toThrow();
  });
});

describe('weightedPick', () => {
  it('never picks a zero-weight key', () => {
    const rng = createRng(7);
    for (let i = 0; i < 500; i++) expect(weightedPick(rng, { A: 1, B: 0 })).toBe('A');
  });

  it('roughly follows the weights', () => {
    const rng = createRng(8);
    let a = 0;
    for (let i = 0; i < 10000; i++) if (weightedPick(rng, { A: 3, B: 1 }) === 'A') a++;
    expect(a / 10000).toBeGreaterThan(0.72);
    expect(a / 10000).toBeLessThan(0.78);
  });

  it('throws when all weights are zero', () => {
    expect(() => weightedPick(createRng(9), { A: 0 })).toThrow();
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `cd web && npx vitest run lib/engine/__tests__/rng.test.ts`
Expected: FAIL, cannot find module `../rng`.

- [ ] **Step 3: Implement**

`web/lib/engine/rng.ts`:
```ts
export interface Rng {
  /** Uniform number in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
}

/** Mulberry32: small, fast, deterministic for a given 32-bit seed. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('pick() needs at least one item');
      return items[Math.floor(next() * items.length)];
    },
    chance: (p) => next() < p,
  };
}

/** Picks a key with probability proportional to its weight. Key order is the object's insertion order. */
export function weightedPick<K extends string>(rng: Rng, weights: Record<K, number>): K {
  const keys = Object.keys(weights) as K[];
  const positive = keys.filter((k) => weights[k] > 0);
  const total = positive.reduce((sum, k) => sum + weights[k], 0);
  if (total <= 0) throw new Error('weightedPick() needs a positive total weight');
  let r = rng.next() * total;
  for (const k of positive) {
    r -= weights[k];
    if (r < 0) return k;
  }
  return positive[positive.length - 1];
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/engine/__tests__/rng.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/engine/rng.ts lib/engine/__tests__/rng.test.ts
git commit -m "Add seeded random generator"
```

---

### Task 3: Types and team strength

**Files:**
- Create: `web/lib/engine/types.ts`, `web/lib/engine/strength.ts`, `web/lib/engine/__tests__/fixtures.ts`
- Test: `web/lib/engine/__tests__/strength.test.ts`

- [ ] **Step 1: Write the types (no behavior to test)**

`web/lib/engine/types.ts`:
```ts
export const SLOTS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const;
export type Slot = (typeof SLOTS)[number];

export type Scheme = 'AIR_RAID' | 'GROUND_POUND' | 'BALANCED' | 'DEFENSIVE';

export interface EngineCard {
  id: string;
  slot: Slot;
  /** Display name, e.g. "T. Brady" or "Baltimore '00 D/ST". */
  name: string;
  /** 40 to 99. */
  rating: number;
  /** Only on COACH cards. */
  scheme?: Scheme;
}

export interface Team {
  id: string;
  cards: Record<Slot, EngineCard>;
}

export type Side = 'human' | 'opponent';
export type OffCall = 'FEED' | 'AIR' | 'BLEED';
export type DefCall = 'BLITZ' | 'COVER' | 'BASE';
export type PlayableOutcome = 'TD' | 'FG' | 'PUNT' | 'TURNOVER';
export type ClutchOption = 'AGGRESSIVE' | 'CONSERVATIVE';
export type MeterGrade = 'GREEN' | 'YELLOW' | 'MISS';

/** Half-widths around a center, all on a 0..1 meter. */
export interface MeterZone {
  center: number;
  green: number;
  yellow: number;
}

export type Decision =
  | { kind: 'call'; call: OffCall | DefCall; power: boolean }
  | { kind: 'clutch'; option: ClutchOption; meter: number | null; tapMs: number | null };

export type Pending =
  | {
      kind: 'call';
      possession: number;
      offense: Side;
      options: readonly (OffCall | DefCall)[];
      powerAvailable: boolean;
    }
  | {
      kind: 'clutch';
      possession: number;
      offense: Side;
      options: readonly ClutchOption[];
      zones: Record<ClutchOption, MeterZone>;
    };

export interface DriveLog {
  possession: number;
  offense: Side;
  quarter: number;
  clockStart: number;
  duration: number;
  call: OffCall;
  defCall: DefCall;
  powerUsed: Side | null;
  clutch: { option: ClutchOption; grade: MeterGrade } | null;
  outcome: PlayableOutcome;
  points: number;
}

export interface GameResult {
  score: Record<Side, number>;
  winner: Side;
  overtime: boolean;
  drives: DriveLog[];
}

export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameError';
  }
}
```

- [ ] **Step 2: Write the test fixture**

`web/lib/engine/__tests__/fixtures.ts`:
```ts
import { SLOTS, type EngineCard, type Scheme, type Slot, type Team } from '../types';

/** A team where every card has the same rating; the coach carries `scheme`. */
export function makeTeam(id: string, rating: number, scheme: Scheme = 'BALANCED', coachRating = rating): Team {
  const cards = {} as Record<Slot, EngineCard>;
  for (const slot of SLOTS) {
    cards[slot] = {
      id: `${id}-${slot}`,
      slot,
      name: `${id} ${slot}`,
      rating: slot === 'COACH' ? coachRating : rating,
      ...(slot === 'COACH' ? { scheme } : {}),
    };
  }
  return { id, cards };
}
```

- [ ] **Step 3: Write the failing test**

`web/lib/engine/__tests__/strength.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { coachAdjustment, defenseStrength, edge, effectiveRating, offenseStrength } from '../strength';
import { makeTeam } from './fixtures';

describe('strength', () => {
  it('applies the scheme bonus only to its slots', () => {
    const team = makeTeam('A', 70, 'AIR_RAID');
    expect(effectiveRating(team, 'QB')).toBe(75);
    expect(effectiveRating(team, 'WR')).toBe(75);
    expect(effectiveRating(team, 'RB')).toBe(70);
  });

  it('weights offense slots and adds +2 everywhere for BALANCED', () => {
    expect(offenseStrength(makeTeam('A', 70, 'BALANCED'))).toBeCloseTo(72);
  });

  it('uses D/ST plus scheme for defense', () => {
    expect(defenseStrength(makeTeam('A', 70, 'DEFENSIVE'))).toBeCloseTo(75);
  });

  it('adds a coach adjustment of (rating - 70) / 10', () => {
    expect(coachAdjustment(makeTeam('A', 70, 'BALANCED', 90))).toBeCloseTo(2);
    expect(offenseStrength(makeTeam('A', 70, 'BALANCED', 90))).toBeCloseTo(74);
  });

  it('gives zero edge between identical teams and clamps extremes', () => {
    expect(edge(makeTeam('A', 70), makeTeam('B', 70))).toBeCloseTo(0);
    expect(edge(makeTeam('A', 99), makeTeam('B', 0))).toBe(1.5);
    expect(edge(makeTeam('A', 0), makeTeam('B', 99))).toBe(-1.5);
  });
});
```

- [ ] **Step 4: Run it to make sure it fails**

Run: `npx vitest run lib/engine/__tests__/strength.test.ts`
Expected: FAIL, cannot find module `../strength`.

- [ ] **Step 5: Implement**

`web/lib/engine/strength.ts`:
```ts
import type { Scheme, Slot, Team } from './types';

export const SCHEME_BONUS: Record<Scheme, Partial<Record<Slot, number>>> = {
  AIR_RAID: { QB: 5, WR: 5 },
  GROUND_POUND: { RB: 5, OL: 5 },
  BALANCED: { QB: 2, RB: 2, WR: 2, TE: 2, OL: 2, DST: 2 },
  DEFENSIVE: { DST: 5 },
};

export const OFFENSE_WEIGHTS: Partial<Record<Slot, number>> = { QB: 0.35, OL: 0.2, WR: 0.2, RB: 0.15, TE: 0.1 };

/** Bigger divisor = closer games. Tuned by the balance tests (Task 7). */
export const EDGE_DIVISOR = 40;
export const MAX_EDGE = 1.5;

export function coachAdjustment(team: Team): number {
  return (team.cards.COACH.rating - 70) / 10;
}

export function effectiveRating(team: Team, slot: Slot): number {
  const scheme = team.cards.COACH.scheme;
  const bonus = scheme ? (SCHEME_BONUS[scheme][slot] ?? 0) : 0;
  return team.cards[slot].rating + bonus;
}

export function offenseStrength(team: Team): number {
  let total = 0;
  for (const [slot, weight] of Object.entries(OFFENSE_WEIGHTS) as [Slot, number][]) {
    total += weight * effectiveRating(team, slot);
  }
  return total + coachAdjustment(team);
}

export function defenseStrength(team: Team): number {
  return effectiveRating(team, 'DST') + coachAdjustment(team);
}

/** Positive when the offense is stronger than the defense, clamped to ±MAX_EDGE. */
export function edge(offense: Team, defense: Team): number {
  const raw = (offenseStrength(offense) - defenseStrength(defense)) / EDGE_DIVISOR;
  return Math.max(-MAX_EDGE, Math.min(MAX_EDGE, raw));
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run lib/engine/__tests__/strength.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 7: Commit**

```bash
git add lib/engine/types.ts lib/engine/strength.ts lib/engine/__tests__/fixtures.ts lib/engine/__tests__/strength.test.ts
git commit -m "Add engine types and team strength"
```

---

### Task 4: Calls and possession resolution

**Files:**
- Create: `web/lib/engine/calls.ts`, `web/lib/engine/drive.ts`
- Test: `web/lib/engine/__tests__/drive.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/engine/__tests__/drive.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { OFF_CALL_MULT } from '../calls';
import { BASE_DRIVE_SECONDS, outcomeWeights, resolveDrive } from '../drive';
import { createRng } from '../rng';

const share = (w: Record<string, number>, k: string) => w[k] / Object.values(w).reduce((a, b) => a + b, 0);

describe('outcomeWeights', () => {
  it('raises touchdown share as the edge grows', () => {
    expect(share(outcomeWeights(0.5, 'FEED', 'BASE'), 'TD')).toBeGreaterThan(
      share(outcomeWeights(-0.5, 'FEED', 'BASE'), 'TD'),
    );
  });

  it('makes AIR riskier than FEED', () => {
    expect(share(outcomeWeights(0, 'AIR', 'BASE'), 'TURNOVER')).toBeGreaterThan(
      share(outcomeWeights(0, 'FEED', 'BASE'), 'TURNOVER'),
    );
    expect(share(outcomeWeights(0, 'AIR', 'BASE'), 'TD')).toBeGreaterThan(share(outcomeWeights(0, 'FEED', 'BASE'), 'TD'));
  });

  it('makes BLITZ force more turnovers than COVER', () => {
    expect(share(outcomeWeights(0, 'FEED', 'BLITZ'), 'TURNOVER')).toBeGreaterThan(
      share(outcomeWeights(0, 'FEED', 'COVER'), 'TURNOVER'),
    );
  });

  it('moves all touchdown weight to field goals when capped', () => {
    const w = outcomeWeights(0, 'FEED', 'BASE', { capAtFieldGoal: true });
    expect(w.TD).toBe(0);
    expect(w.FG).toBeGreaterThan(outcomeWeights(0, 'FEED', 'BASE').FG);
  });
});

describe('resolveDrive', () => {
  it('is deterministic for a seed', () => {
    expect(resolveDrive(createRng(11), 0.2, 'AIR', 'BLITZ')).toEqual(resolveDrive(createRng(11), 0.2, 'AIR', 'BLITZ'));
  });

  it('keeps duration within 0.6x to 1.4x of the call clock', () => {
    const rng = createRng(12);
    const base = BASE_DRIVE_SECONDS * OFF_CALL_MULT.BLEED.clock;
    for (let i = 0; i < 200; i++) {
      const { duration } = resolveDrive(rng, 0, 'BLEED', 'BASE');
      expect(duration).toBeGreaterThanOrEqual(Math.floor(base * 0.6));
      expect(duration).toBeLessThanOrEqual(Math.ceil(base * 1.4));
    }
  });

  it('halves the clock with a clock multiplier of 0.5', () => {
    const full = resolveDrive(createRng(13), 0, 'FEED', 'BASE').duration;
    const half = resolveDrive(createRng(13), 0, 'FEED', 'BASE', { clockMult: 0.5 }).duration;
    expect(Math.abs(half - full / 2)).toBeLessThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/engine/__tests__/drive.test.ts`
Expected: FAIL, cannot find module `../calls`.

- [ ] **Step 3: Implement calls**

`web/lib/engine/calls.ts`:
```ts
import type { DefCall, OffCall, PlayableOutcome } from './types';

export type OutcomeWeights = Record<PlayableOutcome, number>;

export const OFF_CALLS: readonly OffCall[] = ['FEED', 'AIR', 'BLEED'];
export const DEF_CALLS: readonly DefCall[] = ['BLITZ', 'COVER', 'BASE'];
export const DEFAULT_OFF_CALL: OffCall = 'FEED';
export const DEFAULT_DEF_CALL: DefCall = 'BASE';

/** League-average possession results (about 2 points per possession). Key order matters for determinism. */
export const BASE_WEIGHTS: OutcomeWeights = { TD: 0.22, FG: 0.16, PUNT: 0.48, TURNOVER: 0.14 };

/** weight *= exp(EDGE_EXP * edge). Tuned by the balance tests (Task 7). */
export const EDGE_EXP: OutcomeWeights = { TD: 0.5, FG: 0.2, PUNT: -0.25, TURNOVER: -0.4 };

export const OFF_CALL_MULT: Record<OffCall, OutcomeWeights & { clock: number }> = {
  FEED: { TD: 0.95, FG: 1.05, PUNT: 1, TURNOVER: 0.75, clock: 1.15 },
  AIR: { TD: 1.3, FG: 0.9, PUNT: 0.95, TURNOVER: 1.4, clock: 0.8 },
  BLEED: { TD: 0.85, FG: 1.1, PUNT: 1.05, TURNOVER: 0.8, clock: 1.4 },
};

export const DEF_CALL_MULT: Record<DefCall, OutcomeWeights> = {
  BLITZ: { TD: 1.15, FG: 0.95, PUNT: 0.95, TURNOVER: 1.3 },
  COVER: { TD: 0.85, FG: 1.1, PUNT: 1.05, TURNOVER: 0.95 },
  BASE: { TD: 1, FG: 1, PUNT: 1, TURNOVER: 1 },
};
```

- [ ] **Step 4: Implement drive resolution**

`web/lib/engine/drive.ts`:
```ts
import { BASE_WEIGHTS, DEF_CALL_MULT, EDGE_EXP, OFF_CALL_MULT, type OutcomeWeights } from './calls';
import { weightedPick, type Rng } from './rng';
import type { DefCall, OffCall, PlayableOutcome } from './types';

export interface DriveModifiers {
  tdMult?: number;
  turnoverMult?: number;
  clockMult?: number;
  capAtFieldGoal?: boolean;
}

export const BASE_DRIVE_SECONDS = 160;
const OUTCOMES: readonly PlayableOutcome[] = ['TD', 'FG', 'PUNT', 'TURNOVER'];

export function outcomeWeights(edge: number, call: OffCall, defCall: DefCall, mods: DriveModifiers = {}): OutcomeWeights {
  const w = {} as OutcomeWeights;
  for (const k of OUTCOMES) {
    w[k] = BASE_WEIGHTS[k] * Math.exp(EDGE_EXP[k] * edge) * OFF_CALL_MULT[call][k] * DEF_CALL_MULT[defCall][k];
  }
  w.TD *= mods.tdMult ?? 1;
  w.TURNOVER *= mods.turnoverMult ?? 1;
  if (mods.capAtFieldGoal) {
    w.FG += w.TD;
    w.TD = 0;
  }
  return w;
}

/** Rolls the outcome first, then the duration: always exactly two rng draws. */
export function resolveDrive(
  rng: Rng,
  edge: number,
  call: OffCall,
  defCall: DefCall,
  mods: DriveModifiers = {},
): { outcome: PlayableOutcome; duration: number } {
  const outcome = weightedPick(rng, outcomeWeights(edge, call, defCall, mods));
  const duration = Math.round(
    BASE_DRIVE_SECONDS * OFF_CALL_MULT[call].clock * (mods.clockMult ?? 1) * (0.6 + 0.8 * rng.next()),
  );
  return { outcome, duration };
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/engine/__tests__/drive.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/engine/calls.ts lib/engine/drive.ts lib/engine/__tests__/drive.test.ts
git commit -m "Add calls and possession resolution"
```

---

### Task 5: Clutch moments, coach powers and the opponent policy

**Files:**
- Create: `web/lib/engine/clutch.ts`, `web/lib/engine/powers.ts`, `web/lib/engine/ai.ts`
- Test: `web/lib/engine/__tests__/clutch.test.ts`, `web/lib/engine/__tests__/powers-ai.test.ts`

- [ ] **Step 1: Write the failing tests**

`web/lib/engine/__tests__/clutch.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { gradeMeter, greenHalfWidth, isLateAndClose, makeZones } from '../clutch';
import { createRng } from '../rng';
import { makeTeam } from './fixtures';

describe('greenHalfWidth', () => {
  it('scales from 0.03 at rating 40 to 0.13 at rating 99', () => {
    expect(greenHalfWidth(40)).toBeCloseTo(0.03);
    expect(greenHalfWidth(99)).toBeCloseTo(0.13);
  });
  it('clamps ratings outside 40..99 and adds a bonus', () => {
    expect(greenHalfWidth(120)).toBeCloseTo(0.13);
    expect(greenHalfWidth(10)).toBeCloseTo(0.03);
    expect(greenHalfWidth(40, 0.05)).toBeCloseTo(0.08);
  });
});

describe('gradeMeter', () => {
  const zone = { center: 0.5, green: 0.05, yellow: 0.17 };
  it('grades by distance from center', () => {
    expect(gradeMeter(zone, 0.52)).toBe('GREEN');
    expect(gradeMeter(zone, 0.6)).toBe('YELLOW');
    expect(gradeMeter(zone, 0.9)).toBe('MISS');
  });
  it('treats no tap as a miss', () => {
    expect(gradeMeter(zone, null)).toBe('MISS');
  });
});

describe('isLateAndClose', () => {
  it('is true in the last 2 minutes of the 4th within 8 points', () => {
    expect(isLateAndClose(3500, 4, -4)).toBe(true);
  });
  it('is false when the game is not close or not late', () => {
    expect(isLateAndClose(3500, 4, 14)).toBe(false);
    expect(isLateAndClose(3000, 4, 0)).toBe(false);
  });
  it('is always true in overtime', () => {
    expect(isLateAndClose(3600, 5, 0)).toBe(true);
  });
});

describe('makeZones', () => {
  it('uses QB for aggressive and RB for conservative on offense, sharing one center', () => {
    const team = makeTeam('A', 70, 'AIR_RAID'); // QB 75, RB 70
    const zones = makeZones(createRng(1), team, 'offense', 0);
    expect(zones.AGGRESSIVE.center).toBe(zones.CONSERVATIVE.center);
    expect(zones.AGGRESSIVE.green).toBeGreaterThan(zones.CONSERVATIVE.green);
    expect(zones.AGGRESSIVE.center).toBeGreaterThanOrEqual(0.3);
    expect(zones.AGGRESSIVE.center).toBeLessThanOrEqual(0.8);
  });
});
```

`web/lib/engine/__tests__/powers-ai.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { aiOffCall } from '../ai';
import { POWER_SIDE, powerEffect } from '../powers';
import { createRng } from '../rng';

describe('powers', () => {
  it('maps each scheme to the side it is used on', () => {
    expect(POWER_SIDE).toEqual({ AIR_RAID: 'offense', GROUND_POUND: 'defense', BALANCED: 'offense', DEFENSIVE: 'defense' });
  });
  it('gives each power its effect', () => {
    expect(powerEffect('AIR_RAID')).toEqual({ mods: { tdMult: 1.6 }, meterBonus: 0.05 });
    expect(powerEffect('GROUND_POUND').mods.capAtFieldGoal).toBe(true);
    expect(powerEffect('BALANCED').mods.clockMult).toBe(0.5);
    expect(powerEffect('DEFENSIVE').mods.turnoverMult).toBe(2.5);
  });
});

describe('aiOffCall', () => {
  it('airs it out when trailing in the 4th and bleeds clock when leading', () => {
    expect(aiOffCall(createRng(1), -3, 4)).toBe('AIR');
    expect(aiOffCall(createRng(1), 3, 4)).toBe('BLEED');
  });
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run lib/engine/__tests__/clutch.test.ts lib/engine/__tests__/powers-ai.test.ts`
Expected: FAIL, cannot find modules.

- [ ] **Step 3: Implement clutch**

`web/lib/engine/clutch.ts`:
```ts
import type { Rng } from './rng';
import { effectiveRating } from './strength';
import type { ClutchOption, MeterGrade, MeterZone, PlayableOutcome, Team } from './types';

export const MAX_CLUTCH = 3;
export const BIG_MOMENT_CHANCE = 0.12;
export const MIN_TAP_MS = 120;
export const YELLOW_EXTRA = 0.12;
export const CLUTCH_OPTIONS: readonly ClutchOption[] = ['AGGRESSIVE', 'CONSERVATIVE'];

/** Outcomes are always from the offense's point of view. */
export const CLUTCH_OUTCOMES: Record<
  'offense' | 'defense',
  Record<ClutchOption, Record<MeterGrade, PlayableOutcome>>
> = {
  offense: {
    AGGRESSIVE: { GREEN: 'TD', YELLOW: 'PUNT', MISS: 'TURNOVER' },
    CONSERVATIVE: { GREEN: 'FG', YELLOW: 'FG', MISS: 'PUNT' },
  },
  defense: {
    AGGRESSIVE: { GREEN: 'TURNOVER', YELLOW: 'TD', MISS: 'TD' },
    CONSERVATIVE: { GREEN: 'PUNT', YELLOW: 'FG', MISS: 'TD' },
  },
};

export function isLateAndClose(elapsed: number, quarter: number, scoreDiff: number): boolean {
  if (quarter >= 5) return true;
  return quarter === 4 && 3600 - elapsed <= 120 && Math.abs(scoreDiff) <= 8;
}

export function greenHalfWidth(rating: number, bonus = 0): number {
  const r = Math.max(0, Math.min(1, (rating - 40) / 59));
  return 0.03 + 0.1 * r + bonus;
}

export function gradeMeter(zone: MeterZone, meter: number | null): MeterGrade {
  if (meter === null) return 'MISS';
  const distance = Math.abs(meter - zone.center);
  if (distance <= zone.green) return 'GREEN';
  if (distance <= zone.yellow) return 'YELLOW';
  return 'MISS';
}

/** One rng draw (the shared center). Offense: QB drives AGGRESSIVE, RB drives CONSERVATIVE. Defense: D/ST for both. */
export function makeZones(
  rng: Rng,
  humanTeam: Team,
  humanSide: 'offense' | 'defense',
  bonus: number,
): Record<ClutchOption, MeterZone> {
  const center = 0.3 + 0.5 * rng.next();
  const zone = (rating: number): MeterZone => {
    const green = greenHalfWidth(rating, bonus);
    return { center, green, yellow: green + YELLOW_EXTRA };
  };
  if (humanSide === 'offense') {
    return {
      AGGRESSIVE: zone(effectiveRating(humanTeam, 'QB')),
      CONSERVATIVE: zone(effectiveRating(humanTeam, 'RB')),
    };
  }
  const dst = effectiveRating(humanTeam, 'DST');
  return { AGGRESSIVE: zone(dst), CONSERVATIVE: zone(dst) };
}
```

- [ ] **Step 4: Implement powers and the opponent policy**

`web/lib/engine/powers.ts`:
```ts
import type { DriveModifiers } from './drive';
import type { Scheme } from './types';

/** Which side of the ball the coach's power can be used on. */
export const POWER_SIDE: Record<Scheme, 'offense' | 'defense'> = {
  AIR_RAID: 'offense', // Hail Mary
  GROUND_POUND: 'defense', // Lockdown
  BALANCED: 'offense', // Timeout
  DEFENSIVE: 'defense', // Takeaway
};

export function powerEffect(scheme: Scheme): { mods: DriveModifiers; meterBonus: number } {
  switch (scheme) {
    case 'AIR_RAID':
      return { mods: { tdMult: 1.6 }, meterBonus: 0.05 };
    case 'GROUND_POUND':
      return { mods: { capAtFieldGoal: true }, meterBonus: 0 };
    case 'BALANCED':
      return { mods: { clockMult: 0.5 }, meterBonus: 0 };
    case 'DEFENSIVE':
      return { mods: { turnoverMult: 2.5 }, meterBonus: 0 };
  }
}
```

`web/lib/engine/ai.ts`:
```ts
import { DEF_CALLS, OFF_CALLS } from './calls';
import type { Rng } from './rng';
import type { DefCall, OffCall } from './types';

/** aiLead = opponent score minus human score. Uses one rng draw only when it picks at random. */
export function aiOffCall(rng: Rng, aiLead: number, quarter: number): OffCall {
  if (quarter >= 4 && aiLead < 0) return 'AIR';
  if (quarter >= 4 && aiLead > 0) return 'BLEED';
  return rng.pick(OFF_CALLS);
}

export function aiDefCall(rng: Rng): DefCall {
  return rng.pick(DEF_CALLS);
}

export function aiUsesPower(rng: Rng, quarter: number): boolean {
  return quarter >= 3 && rng.chance(0.25);
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/engine/__tests__/clutch.test.ts lib/engine/__tests__/powers-ai.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/engine/clutch.ts lib/engine/powers.ts lib/engine/ai.ts lib/engine/__tests__/clutch.test.ts lib/engine/__tests__/powers-ai.test.ts
git commit -m "Add clutch moments, coach powers and opponent policy"
```

---

### Task 6: Game state machine, replay and auto-play

**Files:**
- Create: `web/lib/engine/game.ts`, `web/lib/engine/simulate.ts`, `web/lib/engine/autoplay.ts`, `web/lib/engine/index.ts`
- Test: `web/lib/engine/__tests__/game.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/engine/__tests__/game.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { autoPlay } from '../autoplay';
import { Game } from '../game';
import { simulate } from '../simulate';
import { GameError, type Decision } from '../types';
import { makeTeam } from './fixtures';

const human = makeTeam('H', 75, 'AIR_RAID');
const opponent = makeTeam('O', 75, 'DEFENSIVE');
const defaultCall = (offense: string): Decision => ({
  kind: 'call',
  call: offense === 'human' ? 'FEED' : 'BASE',
  power: false,
});

describe('Game', () => {
  it('replays to the same result from the same seed and inputs', () => {
    const live = autoPlay(human, opponent, 123);
    expect(simulate(human, opponent, 123, live.inputs)).toEqual(live.result);
    expect(simulate(human, opponent, 123, live.inputs)).toEqual(live.result);
  });

  it('gives different games for different seeds', () => {
    const scores = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(autoPlay(human, opponent, i).result.score)),
    );
    expect(scores.size).toBeGreaterThan(5);
  });

  it('always finishes with a winner; a tied score only after overtime', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { result } = autoPlay(human, opponent, seed);
      expect(['human', 'opponent']).toContain(result.winner);
      if (result.score.human === result.score.opponent) expect(result.overtime).toBe(true);
    }
  });

  it('asks the human for a call on every possession', () => {
    const { inputs, result } = autoPlay(human, opponent, 9);
    expect(inputs.filter((d) => d.kind === 'call').length).toBe(result.drives.length);
  });

  it('never has more than 3 clutch moments', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { result } = autoPlay(human, opponent, seed);
      expect(result.drives.filter((d) => d.clutch).length).toBeLessThanOrEqual(3);
    }
  });

  it('rejects a second use of the coach power', () => {
    const g = new Game({ human, opponent }, 5);
    let used = false;
    for (let p = g.pending(); p; p = g.pending()) {
      if (p.kind === 'clutch') {
        g.apply({ kind: 'clutch', option: 'CONSERVATIVE', meter: null, tapMs: null });
        continue;
      }
      if (used && p.offense === 'human') {
        expect(p.powerAvailable).toBe(false);
        expect(() => g.apply({ kind: 'call', call: 'FEED', power: true })).toThrow(GameError);
        return;
      }
      const wantPower = !used && p.powerAvailable;
      g.apply({ ...defaultCall(p.offense), power: wantPower } as Decision);
      if (wantPower) used = true;
    }
    throw new Error('never reached a second human offensive possession after using the power');
  });

  it('rejects a decision of the wrong kind', () => {
    const g = new Game({ human, opponent }, 1);
    expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', meter: 0.5, tapMs: 300 })).toThrow(GameError);
  });

  it('rejects a call that is not on offer', () => {
    const g = new Game({ human, opponent }, 1);
    const p = g.pending()!;
    const wrong = p.offense === 'human' ? 'BLITZ' : 'FEED';
    expect(() => g.apply({ kind: 'call', call: wrong, power: false })).toThrow(GameError);
  });

  it('rejects tap times faster than a human can react', () => {
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ human, opponent }, seed);
      for (let p = g.pending(); p; p = g.pending()) {
        if (p.kind === 'clutch') {
          expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', meter: 0.5, tapMs: 50 })).toThrow(GameError);
          return;
        }
        g.apply(defaultCall(p.offense));
      }
    }
    throw new Error('no clutch moment found in 200 seeds');
  });

  it('goes to overtime in some games', () => {
    const even = makeTeam('E', 70);
    let overtimes = 0;
    for (let seed = 0; seed < 2000; seed++) if (simulate(even, even, seed, []).overtime) overtimes++;
    expect(overtimes).toBeGreaterThan(0);
  });

  it('produces realistic scores between average teams', () => {
    const even = makeTeam('E', 70);
    let points = 0;
    for (let seed = 0; seed < 500; seed++) {
      const { result } = autoPlay(even, even, seed);
      points += result.score.human + result.score.opponent;
    }
    const perTeam = points / 1000;
    expect(perTeam).toBeGreaterThan(14);
    expect(perTeam).toBeLessThan(32);
  });

  it('throws when replay gets more inputs than the game needs', () => {
    const live = autoPlay(human, opponent, 77);
    const extra: Decision = { kind: 'call', call: 'FEED', power: false };
    expect(() => simulate(human, opponent, 77, [...live.inputs, extra])).toThrow(GameError);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/engine/__tests__/game.test.ts`
Expected: FAIL, cannot find module `../autoplay`.

- [ ] **Step 3: Implement the Game state machine**

`web/lib/engine/game.ts`:
```ts
import { aiDefCall, aiOffCall, aiUsesPower } from './ai';
import { DEF_CALLS, OFF_CALLS } from './calls';
import {
  BIG_MOMENT_CHANCE,
  CLUTCH_OPTIONS,
  CLUTCH_OUTCOMES,
  MAX_CLUTCH,
  MIN_TAP_MS,
  gradeMeter,
  isLateAndClose,
  makeZones,
} from './clutch';
import { resolveDrive, type DriveModifiers } from './drive';
import { POWER_SIDE, powerEffect } from './powers';
import { createRng, type Rng } from './rng';
import { edge } from './strength';
import {
  GameError,
  type ClutchOption,
  type DefCall,
  type Decision,
  type DriveLog,
  type GameResult,
  type MeterGrade,
  type OffCall,
  type Pending,
  type PlayableOutcome,
  type Scheme,
  type Side,
  type Team,
} from './types';

export const HALF_SECONDS = 1800;
export const GAME_SECONDS = 3600;
/** A half with less than this left ends without another possession. */
export const END_HALF_THRESHOLD = 30;
export const MAX_OT_POSSESSIONS = 12;

const POINTS: Record<PlayableOutcome, number> = { TD: 7, FG: 3, PUNT: 0, TURNOVER: 0 };
const other = (s: Side): Side => (s === 'human' ? 'opponent' : 'human');

export interface GameState {
  elapsed: number;
  quarter: number;
  score: Record<Side, number>;
  possession: number;
  offense: Side;
  clutchUsed: number;
  powerUsed: Record<Side, boolean>;
  overtime: boolean;
  done: boolean;
}

interface CurrentDrive {
  call: OffCall;
  defCall: DefCall;
  powerUser: Side | null;
}

/**
 * One game between the human's team and an opponent team.
 * Loop: read pending(), answer it with apply(), until pending() is null, then read result().
 * Every rng draw happens in a fixed order for a given seed and decision list, so games replay exactly.
 */
export class Game {
  private readonly rng: Rng;
  private readonly st: GameState;
  private readonly drives: DriveLog[] = [];
  private pendingDecision: Pending | null = null;
  private current: CurrentDrive | null = null;
  private readonly secondHalfReceiver: Side;
  private secondHalfStarted = false;
  private otPossessions = 0;
  private tiebreakWinner: Side | null = null;

  constructor(
    private readonly teams: Record<Side, Team>,
    seed: number,
  ) {
    this.rng = createRng(seed);
    const firstReceiver: Side = this.rng.chance(0.5) ? 'human' : 'opponent';
    this.secondHalfReceiver = other(firstReceiver);
    this.st = {
      elapsed: 0,
      quarter: 1,
      score: { human: 0, opponent: 0 },
      possession: 0,
      offense: firstReceiver,
      clutchUsed: 0,
      powerUsed: { human: false, opponent: false },
      overtime: false,
      done: false,
    };
    this.startPossession();
  }

  pending(): Pending | null {
    return this.pendingDecision;
  }

  state(): Readonly<GameState> {
    return this.st;
  }

  log(): readonly DriveLog[] {
    return this.drives;
  }

  result(): GameResult | null {
    if (!this.st.done) return null;
    const { human, opponent } = this.st.score;
    const winner: Side = human > opponent ? 'human' : opponent > human ? 'opponent' : this.tiebreakWinner!;
    return { score: { ...this.st.score }, winner, overtime: this.st.overtime, drives: [...this.drives] };
  }

  apply(d: Decision): void {
    const p = this.pendingDecision;
    if (!p) throw new GameError('The game is over');

    if (p.kind === 'call') {
      if (d.kind !== 'call') throw new GameError('Expected a call decision');
      if (!p.options.includes(d.call)) throw new GameError(`Call ${d.call} is not on offer`);
      if (d.power && !p.powerAvailable) throw new GameError('Coach power is not available');
      this.startDrive(p.offense, d.call, d.power);
      return;
    }

    if (d.kind !== 'clutch') throw new GameError('Expected a clutch decision');
    if (!p.options.includes(d.option)) throw new GameError(`Option ${d.option} is not on offer`);
    if ((d.meter === null) !== (d.tapMs === null)) throw new GameError('meter and tapMs must both be set or both be null');
    if (d.meter !== null && (d.meter < 0 || d.meter > 1)) throw new GameError('meter must be between 0 and 1');
    if (d.tapMs !== null && d.tapMs < MIN_TAP_MS) throw new GameError('Tap time is faster than a human can react');
    this.finishDrive({ option: d.option, grade: gradeMeter(p.zones[d.option], d.meter) });
  }

  private scheme(side: Side): Scheme | undefined {
    return this.teams[side].cards.COACH.scheme;
  }

  private powerAvailable(side: Side): boolean {
    if (this.st.powerUsed[side]) return false;
    const scheme = this.scheme(side);
    if (!scheme) return false;
    const onOffense = this.st.offense === side;
    return POWER_SIDE[scheme] === 'offense' ? onOffense : !onOffense;
  }

  private halfEnd(): number {
    return this.st.elapsed < HALF_SECONDS ? HALF_SECONDS : GAME_SECONDS;
  }

  private startPossession(): void {
    const offense = this.st.offense;
    this.pendingDecision = {
      kind: 'call',
      possession: this.st.possession,
      offense,
      options: offense === 'human' ? OFF_CALLS : DEF_CALLS,
      powerAvailable: this.powerAvailable('human'),
    };
  }

  private startDrive(offense: Side, humanCall: OffCall | DefCall, humanPower: boolean): void {
    const quarter = this.st.quarter;
    const aiLead = this.st.score.opponent - this.st.score.human;
    const call: OffCall = offense === 'human' ? (humanCall as OffCall) : aiOffCall(this.rng, aiLead, quarter);
    const defCall: DefCall = offense === 'human' ? aiDefCall(this.rng) : (humanCall as DefCall);

    let powerUser: Side | null = null;
    if (humanPower) powerUser = 'human';
    else if (this.powerAvailable('opponent') && aiUsesPower(this.rng, quarter)) powerUser = 'opponent';
    if (powerUser) this.st.powerUsed[powerUser] = true;

    this.current = { call, defCall, powerUser };

    if (this.shouldTriggerClutch()) {
      this.st.clutchUsed++;
      const meterBonus = powerUser === 'human' ? powerEffect(this.scheme('human')!).meterBonus : 0;
      this.pendingDecision = {
        kind: 'clutch',
        possession: this.st.possession,
        offense,
        options: CLUTCH_OPTIONS,
        zones: makeZones(this.rng, this.teams.human, offense === 'human' ? 'offense' : 'defense', meterBonus),
      };
      return;
    }
    this.finishDrive(null);
  }

  private shouldTriggerClutch(): boolean {
    if (this.st.clutchUsed >= MAX_CLUTCH) return false;
    const diff = this.st.score.human - this.st.score.opponent;
    if (isLateAndClose(this.st.elapsed, this.st.quarter, diff)) return true;
    return this.st.quarter >= 2 && this.rng.chance(BIG_MOMENT_CHANCE);
  }

  private finishDrive(clutch: { option: ClutchOption; grade: MeterGrade } | null): void {
    const cur = this.current!;
    const offense = this.st.offense;
    const defense = other(offense);
    const mods: DriveModifiers = cur.powerUser ? powerEffect(this.scheme(cur.powerUser)!).mods : {};

    // Always roll, even after a clutch moment, so the rng sequence stays the same shape.
    const rolled = resolveDrive(this.rng, edge(this.teams[offense], this.teams[defense]), cur.call, cur.defCall, mods);
    let outcome = rolled.outcome;
    if (clutch) {
      outcome = CLUTCH_OUTCOMES[offense === 'human' ? 'offense' : 'defense'][clutch.option][clutch.grade];
      if (mods.capAtFieldGoal && outcome === 'TD') outcome = 'FG';
    }

    const clockStart = this.st.elapsed;
    const duration = this.st.overtime ? 0 : Math.min(rolled.duration, this.halfEnd() - clockStart);
    const points = POINTS[outcome];
    this.st.score[offense] += points;
    this.drives.push({
      possession: this.st.possession,
      offense,
      quarter: this.st.quarter,
      clockStart,
      duration,
      call: cur.call,
      defCall: cur.defCall,
      powerUsed: cur.powerUser,
      clutch,
      outcome,
      points,
    });
    this.st.elapsed += duration;
    this.current = null;
    this.nextPossession(offense);
  }

  private nextPossession(prevOffense: Side): void {
    this.st.possession++;

    if (this.st.overtime) {
      this.otPossessions++;
      const tied = this.st.score.human === this.st.score.opponent;
      if (this.otPossessions >= 2 && !tied) return this.endGame();
      if (this.otPossessions >= MAX_OT_POSSESSIONS) {
        this.tiebreakWinner = this.rng.chance(0.5) ? 'human' : 'opponent';
        return this.endGame();
      }
      this.st.offense = other(prevOffense);
      return this.startPossession();
    }

    if (this.halfEnd() - this.st.elapsed < END_HALF_THRESHOLD) this.st.elapsed = this.halfEnd();
    if (this.st.elapsed >= GAME_SECONDS) return this.endRegulation();

    if (this.st.elapsed >= HALF_SECONDS && !this.secondHalfStarted) {
      this.secondHalfStarted = true;
      this.st.offense = this.secondHalfReceiver;
    } else {
      this.st.offense = other(prevOffense);
    }
    this.st.quarter = Math.min(4, Math.floor(this.st.elapsed / 900) + 1);
    this.startPossession();
  }

  private endRegulation(): void {
    this.st.elapsed = GAME_SECONDS;
    if (this.st.score.human !== this.st.score.opponent) return this.endGame();
    this.st.overtime = true;
    this.st.quarter = 5;
    this.otPossessions = 0;
    this.st.offense = this.rng.chance(0.5) ? 'human' : 'opponent';
    this.startPossession();
  }

  private endGame(): void {
    this.st.done = true;
    this.pendingDecision = null;
  }
}
```

- [ ] **Step 4: Implement replay and auto-play**

`web/lib/engine/simulate.ts`:
```ts
import { DEFAULT_DEF_CALL, DEFAULT_OFF_CALL } from './calls';
import { Game } from './game';
import { GameError, type Decision, type GameResult, type Pending, type Team } from './types';

/** What happens when the human's timer runs out. */
export function defaultDecision(p: Pending): Decision {
  if (p.kind === 'call') {
    return { kind: 'call', call: p.offense === 'human' ? DEFAULT_OFF_CALL : DEFAULT_DEF_CALL, power: false };
  }
  return { kind: 'clutch', option: 'CONSERVATIVE', meter: null, tapMs: null };
}

/**
 * Replays a game. Missing inputs at the end are filled with defaults; extra inputs or
 * invalid ones throw GameError (the server treats that as a failed verification).
 */
export function simulate(human: Team, opponent: Team, seed: number, inputs: readonly Decision[]): GameResult {
  const game = new Game({ human, opponent }, seed);
  let i = 0;
  for (let p = game.pending(); p; p = game.pending()) {
    game.apply(inputs[i] ?? defaultDecision(p));
    i++;
  }
  if (i < inputs.length) throw new GameError(`Got ${inputs.length} inputs but the game only needed ${i}`);
  return game.result()!;
}
```

`web/lib/engine/autoplay.ts`:
```ts
import { Game } from './game';
import { createRng, type Rng } from './rng';
import type { Decision, GameResult, Pending, Team } from './types';

export type Policy = (p: Pending, driver: Rng) => Decision;

/** Random calls, power 30% of the time when available, random clutch option and a random meter tap. */
export const randomPolicy: Policy = (p, driver) =>
  p.kind === 'call'
    ? { kind: 'call', call: driver.pick(p.options), power: p.powerAvailable && driver.chance(0.3) }
    : { kind: 'clutch', option: driver.pick(p.options), meter: driver.next(), tapMs: 300 };

/** Plays a whole game for the human side with a policy. The policy's rng is separate from the game's. */
export function autoPlay(
  human: Team,
  opponent: Team,
  seed: number,
  policy: Policy = randomPolicy,
  driverSeed = seed + 1,
): { inputs: Decision[]; result: GameResult } {
  const game = new Game({ human, opponent }, seed);
  const driver = createRng(driverSeed);
  const inputs: Decision[] = [];
  for (let p = game.pending(); p; p = game.pending()) {
    const d = policy(p, driver);
    inputs.push(d);
    game.apply(d);
  }
  return { inputs, result: game.result()! };
}
```

`web/lib/engine/index.ts`:
```ts
export * from './types';
export { createRng, weightedPick, type Rng } from './rng';
export { edge, effectiveRating, offenseStrength, defenseStrength } from './strength';
export { Game, type GameState } from './game';
export { simulate, defaultDecision } from './simulate';
export { autoPlay, randomPolicy, type Policy } from './autoplay';
export { POWER_SIDE } from './powers';
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/engine/__tests__/game.test.ts`
Expected: PASS (12 tests).

- [ ] **Step 6: Run the whole suite and lint**

Run: `npm test && npm run lint`
Expected: all engine tests pass, lint clean.

- [ ] **Step 7: Commit**

```bash
git add lib/engine
git commit -m "Add game state machine, replay and auto-play"
```

---

### Task 7: Balance tests and tuning script

**Files:**
- Create: `web/lib/engine/__tests__/balance.test.ts`, `web/scripts/balance.ts`

- [ ] **Step 1: Write the balance test**

`web/lib/engine/__tests__/balance.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { autoPlay } from '../autoplay';
import type { Team } from '../types';
import { makeTeam } from './fixtures';

function winRate(human: Team, opponent: Team, games = 1000): number {
  let wins = 0;
  for (let seed = 0; seed < games; seed++) if (autoPlay(human, opponent, seed).result.winner === 'human') wins++;
  return wins / games;
}

describe('balance (spec section 12)', () => {
  it('a tier-stronger team wins most but not all games', () => {
    const rate = winRate(makeTeam('S', 85), makeTeam('A', 70));
    expect(rate).toBeGreaterThan(0.6);
    expect(rate).toBeLessThan(0.85);
  });

  it('a tier-weaker team still wins sometimes', () => {
    const rate = winRate(makeTeam('A', 70), makeTeam('S', 85));
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.4);
  });

  it('equal teams split games roughly evenly', () => {
    const rate = winRate(makeTeam('A', 75), makeTeam('B', 75));
    expect(rate).toBeGreaterThan(0.35);
    expect(rate).toBeLessThan(0.62);
  });
});
```

- [ ] **Step 2: Run it**

Run: `npx vitest run lib/engine/__tests__/balance.test.ts`
Expected: PASS. If a range fails, tune constants, not the test: raise `EDGE_DIVISOR` in `strength.ts` (closer games) or lower it (more lopsided), and adjust `EDGE_EXP` in `calls.ts` in the same direction. Re-run the whole suite after each change.

- [ ] **Step 3: Write the tuning script**

`web/scripts/balance.ts`:
```ts
import { autoPlay, type Policy, randomPolicy } from '../lib/engine/autoplay';
import type { Scheme, Team } from '../lib/engine/types';
import { SLOTS } from '../lib/engine/types';

function team(id: string, rating: number, scheme: Scheme = 'BALANCED'): Team {
  const cards = Object.fromEntries(
    SLOTS.map((slot) => [slot, { id: `${id}-${slot}`, slot, name: `${id} ${slot}`, rating, ...(slot === 'COACH' ? { scheme } : {}) }]),
  ) as Team['cards'];
  return { id, cards };
}

function rate(h: Team, o: Team, policy: Policy = randomPolicy, games = 2000) {
  let wins = 0;
  let points = 0;
  for (let seed = 0; seed < games; seed++) {
    const { result } = autoPlay(h, o, seed, policy);
    if (result.winner === 'human') wins++;
    points += result.score.human;
  }
  return { win: (wins / games).toFixed(3), ppg: (points / games).toFixed(1) };
}

console.log('Rating gap (human vs 70):');
for (const r of [70, 75, 80, 85, 90, 95]) console.log(`  ${r} vs 70`, rate(team('H', r), team('O', 70)));

const always =
  (call: 'FEED' | 'AIR' | 'BLEED'): Policy =>
  (p, d) =>
    p.kind === 'call' && p.offense === 'human' ? { kind: 'call', call, power: false } : randomPolicy(p, d);

console.log('Offense strategy, equal teams (no strategy should be over 0.80):');
for (const call of ['FEED', 'AIR', 'BLEED'] as const) console.log(`  always ${call}`, rate(team('H', 75), team('O', 75), always(call)));

console.log('Schemes vs BALANCED, equal ratings:');
for (const s of ['AIR_RAID', 'GROUND_POUND', 'DEFENSIVE'] as Scheme[]) console.log(`  ${s}`, rate(team('H', 75, s), team('O', 75)));
```

- [ ] **Step 4: Run the script**

Run: `npm run balance`
Expected: three tables print. Check that no "always X" row is above 0.80 win rate; if one is, lower that call's `TD` multiplier in `OFF_CALL_MULT` (or raise its `TURNOVER` multiplier) and re-run tests.

- [ ] **Step 5: Commit**

```bash
git add lib/engine/__tests__/balance.test.ts scripts/balance.ts
git commit -m "Add balance tests and tuning script"
```

---

### Task 8: Spec touch-ups, push and pull request

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`

- [ ] **Step 1: Record decisions made while planning**

In section 7, under "Structure", after the "Defense strength" bullet, add:
```markdown
  - Coach rating adds (rating - 70) / 10 to both offense and defense strength, so a better coach-season is worth its price.
```
In section 3, after the table, add:
```markdown
Repository layout: `web/` holds the Next.js app (engine in `web/lib/engine`), `data/` holds the Python data build. Each is its own Railway service folder, as in the Beacon repo.
```

- [ ] **Step 2: Full check**

Run (in `web/`): `npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 3: Commit and push**

```bash
cd ..
git add docs
git commit -m "Spec: coach rating effect and repo layout"
git push -u origin plan-1-engine
```

- [ ] **Step 4: Open a pull request**

```bash
gh pr create --base main --title "Plan 1: project skeleton and game engine" --body "Implements docs/superpowers/plans/2026-11-29-plan-1-skeleton-and-engine.md: Next.js app in web/, Vitest + CI, deterministic interactive game engine with replay, auto-play and balance tests."
```
Expected: PR URL printed; CI runs lint, tests and build.

---

## Roadmap: later plans

Each is written after the previous one is merged, so it can use the real code.

| Plan | Builds | Produces |
|---|---|---|
| 2. Data build | `data/` Python: nflverse download, eligibility, era-adjusted ratings, tiers, base prices, coach schemes, neon colors, Postgres load | A populated `cards` table and a JSON fixture of ~200 cards for tests |
| 3. Draft and market | Postgres schema and migrations, anonymous player ID, draft API (deal, pick, reroll, affordability rule), draft screen with arcade cards, weekly market job, market page | A playable draft that saves a team |
| 4. Game screen and Gauntlet | Phaser scene (field, play text, call cards, timing meter, coach power, speed controls), React bridge, game submit + server replay, bot teams via `autoPlay`, matchmaking bands, leaderboards | A full Gauntlet run |
| 5. Recaps and launch | Recap page and preview image, share button, About page with data credits, rate limits and name filter, Playwright end-to-end test, Railway deploy | The first public version |
| 6. Season mode (after review) | 10-game schedule plus playoff bracket on the same engine | Season mode |

Plans 2 and 3 can run in parallel once Plan 1 is merged; Plan 3 can use the JSON fixture until Plan 2's data is loaded.
