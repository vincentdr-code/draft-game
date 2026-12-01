# Plan 5a: Recaps and Sharing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a run ends, the player gets a shareable newspaper-style recap page at `/r/<id>` with a generated headline, the 7 cards, the run's results, a box score of the final game and the leaderboard rank, plus a link preview image and a share button. Also adds the About page and a retry screen for game errors (spec sections 9, 11, 13).

**Architecture:** Pure helpers (`lib/recap/text.ts`) build the headline, box score and share text and are unit-tested. `lib/recap/service.ts` loads an ended run with its team cards and games and computes its rank; it never needs the viewer's cookie, so a recap is public to anyone with the link (run ids are random UUIDs). The page is a server component inside Suspense (Cache Components), and `opengraph-image.tsx` draws the preview with `ImageResponse` from `next/og`.

**Tech Stack:** Next.js 16 (App Router, Cache Components), React 19, Drizzle + Postgres (PGlite in tests), Vitest, `next/og`, `@fontsource/press-start-2p`.

**Prerequisite:** Plan 4b and the NPS work merged into `main`. Work on branch `plan-5a-recaps` cut from `main`. All commands run from `web/`. Read `web/AGENTS.md` first. Do not run `npm run build` while a dev server is running. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Plan 5b (separate plan, after this):** rate limiting, security headers (CSP allowing the NPS host), production scripts, Railway deploy and the launch checklist from spec section 14.

## Decisions (recorded in the spec in Task 6)

- A recap exists only for an ended run (won, lost or abandoned). An active run's recap is a 404, so a link can't spoil a run in progress.
- Recaps are public to anyone with the link and show the player's display name (or ANONYMOUS), never their id.
- Record = games won - games lost, counting a forfeited game as a loss.
- Best performer: across the run's games, the human side's touchdown drives credit the QB for AIR calls and the RB for FEED and BLEED calls; the slot with more touchdowns wins, ties go to the QB, and no touchdowns means the QB.
- Rank = 1 + the number of other players whose best ended run in the same mode beats this run (more wins, then better point differential, then ended earlier). That matches the all-time leaderboard when this run is the player's best.

## Files

```
web/lib/recap/text.ts                 headline, box score, share text (pure)
web/lib/recap/types.ts                RecapView
web/lib/recap/service.ts              getRecap(db, runId)
web/lib/recap/__tests__/text.test.ts
web/lib/recap/__tests__/service.test.ts
web/app/r/[id]/page.tsx               Suspense shell + generateMetadata
web/app/r/[id]/Recap.tsx              newspaper layout (server component)
web/app/r/[id]/ShareButton.tsx        copy / native share (client)
web/app/r/[id]/opengraph-image.tsx    link preview image
web/app/r/[id]/recap.module.css
web/app/about/page.tsx                About + disclaimer
web/app/play/game/[id]/error.tsx      retry screen for game errors
web/app/layout.tsx                    metadataBase, ABOUT link in footer
web/app/page.tsx                      ABOUT link
web/app/play/game/[id]/GameClient.tsx RUN RECAP link when the run is over
web/app/play/page.tsx                 RUN RECAP link after END RUN
web/.env.example                      NEXT_PUBLIC_SITE_URL
```

---

### Task 1: Headline, box score and share text

**Files:**
- Create: `web/lib/recap/types.ts`, `web/lib/recap/text.ts`
- Test: `web/lib/recap/__tests__/text.test.ts`

- [ ] **Step 1: Types** `web/lib/recap/types.ts`:

```ts
import type { CardColors } from '../db/schema';
import type { Slot } from '../engine/types';
import type { Mode, RunGameSummary, RunStatus } from '../play/types';

export interface RecapCard {
  slot: Slot;
  name: string;
  season: number;
  cityLabel: string;
  tier: 'S' | 'A' | 'B' | 'C';
  statLine: string;
  colors: CardColors;
}

export interface BoxScore {
  opponent: string;
  subtitle: string;
  /** Points per period: four quarters, plus overtime when played. */
  human: number[];
  opponentPoints: number[];
  total: { human: number; opponent: number };
  overtime: boolean;
}

export interface RecapView {
  id: string;
  mode: Mode;
  status: Exclude<RunStatus, 'active'>;
  playerName: string;
  wins: number;
  losses: number;
  pointDiff: number;
  headline: string;
  cards: RecapCard[];
  games: RunGameSummary[];
  final: BoxScore | null;
  rank: number;
  endedAt: string;
}
```

- [ ] **Step 2: Write the failing test** `web/lib/recap/__tests__/text.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { DriveLog } from '../../engine/types';
import { bestPerformer, boxScore, headline, shareText, shortName } from '../text';

const drive = (over: Partial<DriveLog>): DriveLog => ({
  possession: 1,
  offense: 'human',
  quarter: 1,
  clockStart: 0,
  duration: 300,
  call: 'AIR',
  defCall: 'BASE',
  powerUsed: null,
  clutch: null,
  outcome: 'TD',
  points: 7,
  ...over,
});

describe('shortName', () => {
  it('uses the last name and a two-digit season', () => {
    expect(shortName('M. Faulk', 2000)).toBe("FAULK '00");
    expect(shortName('Tom Brady', 2007)).toBe("BRADY '07");
  });
});

describe('bestPerformer', () => {
  it('credits the RB for FEED and BLEED touchdowns', () => {
    const drives = [drive({ call: 'FEED' }), drive({ call: 'BLEED' }), drive({ call: 'AIR' })];
    expect(bestPerformer(drives)).toBe('RB');
  });

  it('ignores the opponent, non-touchdowns, and breaks ties toward the QB', () => {
    const drives = [
      drive({ call: 'AIR' }),
      drive({ call: 'FEED' }),
      drive({ call: 'FEED', offense: 'opponent' }),
      drive({ call: 'FEED', outcome: 'FG', points: 3 }),
    ];
    expect(bestPerformer(drives)).toBe('QB');
  });

  it('defaults to the QB with no touchdowns', () => {
    expect(bestPerformer([])).toBe('QB');
  });
});

describe('headline', () => {
  it('celebrates a dynasty', () => {
    expect(headline({ star: "FAULK '00", slot: 'RB', mode: 'champions', status: 'won', wins: 8, losses: 0 })).toBe(
      "FAULK '00 RUNS WILD AS DYNASTY GOES 8-0",
    );
  });

  it('ends a lost Gauntlet run', () => {
    expect(headline({ star: "BRADY '07", slot: 'QB', mode: 'champions', status: 'lost', wins: 3, losses: 1 })).toBe(
      "BRADY '07 AIRS IT OUT BUT TITLE RUN ENDS AT 3-1",
    );
  });

  it('ends a Shuffle streak and a quit run', () => {
    expect(headline({ star: "BRADY '07", slot: 'QB', mode: 'shuffle', status: 'lost', wins: 5, losses: 1 })).toBe(
      "BRADY '07 AIRS IT OUT BUT STREAK ENDS AT 5-1",
    );
    expect(headline({ star: "FAULK '00", slot: 'RB', mode: 'shuffle', status: 'abandoned', wins: 2, losses: 0 })).toBe(
      "FAULK '00 RUNS WILD BEFORE CALLING IT AT 2-0",
    );
  });
});

describe('boxScore', () => {
  it('adds points per quarter for each side', () => {
    const drives = [
      drive({ quarter: 1, points: 7 }),
      drive({ quarter: 1, offense: 'opponent', points: 3, outcome: 'FG' }),
      drive({ quarter: 4, points: 7 }),
    ];
    expect(boxScore(drives, false)).toEqual({ human: [7, 0, 0, 7], opponent: [3, 0, 0, 0] });
  });

  it('adds an overtime column when the game went to overtime', () => {
    expect(boxScore([drive({ quarter: 5, points: 3, outcome: 'FG' })], true)).toEqual({
      human: [0, 0, 0, 0, 3],
      opponent: [0, 0, 0, 0, 0],
    });
  });
});

describe('shareText', () => {
  it('is the headline, the record and the link', () => {
    expect(shareText("FAULK '00 RUNS WILD AS DYNASTY GOES 8-0", 'https://playdynasty.example/r/abc')).toBe(
      "PLAYDYNASTY: FAULK '00 RUNS WILD AS DYNASTY GOES 8-0 https://playdynasty.example/r/abc",
    );
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run lib/recap`
Expected: FAIL, cannot resolve `../text`.

- [ ] **Step 4: Implement** `web/lib/recap/text.ts`:

```ts
import type { DriveLog } from '../engine/types';
import type { Mode, RunStatus } from '../play/types';

/** "M. Faulk", 2000 -> "FAULK '00". */
export function shortName(name: string, season: number): string {
  const last = name.trim().split(/[\s.]+/).filter(Boolean).at(-1) ?? name;
  return `${last.toUpperCase()} '${String(season).slice(-2)}`;
}

/** The slot credited with the most touchdowns: QB for AIR, RB for FEED and BLEED. Ties and no touchdowns go to the QB. */
export function bestPerformer(drives: readonly DriveLog[]): 'QB' | 'RB' {
  let qb = 0;
  let rb = 0;
  for (const d of drives) {
    if (d.offense !== 'human' || d.outcome !== 'TD') continue;
    if (d.call === 'AIR') qb++;
    else rb++;
  }
  return rb > qb ? 'RB' : 'QB';
}

const VERB = { QB: 'AIRS IT OUT', RB: 'RUNS WILD' } as const;

export function headline(r: {
  star: string;
  slot: 'QB' | 'RB';
  mode: Mode;
  status: Exclude<RunStatus, 'active'>;
  wins: number;
  losses: number;
}): string {
  const record = `${r.wins}-${r.losses}`;
  const ending =
    r.status === 'won'
      ? `AS DYNASTY GOES ${record}`
      : r.status === 'abandoned'
        ? `BEFORE CALLING IT AT ${record}`
        : `BUT ${r.mode === 'champions' ? 'TITLE RUN' : 'STREAK'} ENDS AT ${record}`;
  return `${r.star} ${VERB[r.slot]} ${ending}`;
}

/** Points per period for each side: quarters 1-4, plus overtime (quarter 5) when played. */
export function boxScore(drives: readonly DriveLog[], overtime: boolean): { human: number[]; opponent: number[] } {
  const periods = overtime ? 5 : 4;
  const human = Array<number>(periods).fill(0);
  const opponent = Array<number>(periods).fill(0);
  for (const d of drives) {
    const i = Math.min(d.quarter, periods) - 1;
    (d.offense === 'human' ? human : opponent)[i] += d.points;
  }
  return { human, opponent };
}

export function shareText(headlineText: string, url: string): string {
  return `PLAYDYNASTY: ${headlineText} ${url}`;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/recap && npx tsc --noEmit && npm run lint`
Expected: all recap text tests pass; tsc and lint clean.

- [ ] **Step 6: Commit**

```bash
git add lib/recap
git commit -m "Add recap headline, box score and share text" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Recap service

**Files:**
- Create: `web/lib/recap/service.ts`
- Test: `web/lib/recap/__tests__/service.test.ts`

- [ ] **Step 1: Write the failing test** `web/lib/recap/__tests__/service.test.ts`. The setup mirrors `lib/play/__tests__/service.test.ts` (read it first): seed a test database, draft a team, start a run, end it.

```ts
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
```

Check the real signatures of `startDraft`, `pickCard`, `startRun` and `abandonRun` in `lib/draft/service.ts` and `lib/play/service.ts` and adapt the calls if they differ (for example the argument order of `startRun`); report any change.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run lib/recap/__tests__/service.test.ts`
Expected: FAIL, cannot resolve `../service`.

- [ ] **Step 3: Implement** `web/lib/recap/service.ts`:

```ts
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
    or (${runs.wins} = ${run.wins} and ${runs.pointDiff} = ${run.pointDiff} and ${runs.endedAt} < ${endedAt}))`;
  const [{ count }] = await db
    .select({ count: sql<number>`count(distinct ${runs.playerId})::int` })
    .from(runs)
    .where(and(eq(runs.mode, run.mode), ne(runs.status, 'active'), ne(runs.playerId, run.playerId), better));
  return count + 1;
}
```

Note: the run's `wins` column is used for ranking (it is what the leaderboard ranks by); the headline's record counts games, which also includes a forfeited game as a loss.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/recap && npx tsc --noEmit && npm run lint`
Expected: all recap tests pass; tsc and lint clean. If PGlite rejects the timestamp comparison in `better`, pass `endedAt.toISOString()` with a `::timestamptz` cast and report it.

- [ ] **Step 5: Commit**

```bash
git add lib/recap
git commit -m "Add recap service" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Recap page and share button

**Files:**
- Create: `web/app/r/[id]/page.tsx`, `web/app/r/[id]/Recap.tsx`, `web/app/r/[id]/ShareButton.tsx`, `web/app/r/[id]/recap.module.css`
- Modify: `web/app/play/game/[id]/GameClient.tsx`, `web/app/play/page.tsx`

- [ ] **Step 1:** `web/app/r/[id]/page.tsx`. Data access stays inside Suspense (Cache Components); `generateMetadata` reads the same recap and so defers to request time with the page (see `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md`, "With Cache Components").

```tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { isUuid } from '@/lib/http';
import { getRecap } from '@/lib/recap/service';
import type { RecapView } from '@/lib/recap/types';
import { Recap } from './Recap';

async function load(id: string): Promise<RecapView | null> {
  if (!isUuid(id)) return null;
  try {
    return await getRecap(getDb(), id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: PageProps<'/r/[id]'>): Promise<Metadata> {
  const recap = await load((await params).id);
  if (!recap) return { title: 'PlayDynasty' };
  const description = `${recap.playerName} went ${recap.wins}-${recap.losses} in ${recap.mode === 'champions' ? 'the Champions Gauntlet' : 'Shuffle'}.`;
  return {
    title: `${recap.headline} | PlayDynasty`,
    description,
    openGraph: { title: recap.headline, description, type: 'article' },
    twitter: { card: 'summary_large_image', title: recap.headline, description },
  };
}

async function Loader({ params }: { params: PageProps<'/r/[id]'>['params'] }) {
  const recap = await load((await params).id);
  if (!recap) notFound();
  return <Recap recap={recap} />;
}

export default function RecapPage({ params }: PageProps<'/r/[id]'>) {
  return (
    <Suspense fallback={<main><p>LOADING...</p></main>}>
      <Loader params={params} />
    </Suspense>
  );
}
```

If `PageProps<'/r/[id]'>` is not generated until `npm run build` runs (it is created alongside `RouteContext`), use `{ params: Promise<{ id: string }> }` instead and report it.

- [ ] **Step 2:** `web/app/r/[id]/ShareButton.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { shareText } from '@/lib/recap/text';
import styles from './recap.module.css';

/** Shares with the phone's share sheet when there is one, otherwise copies the text. */
export function ShareButton({ headline }: { headline: string }) {
  const [label, setLabel] = useState('SHARE');
  const share = async () => {
    const url = window.location.href;
    const text = shareText(headline, url);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'PlayDynasty', text: shareText(headline, '').trim(), url });
        return;
      }
      await navigator.clipboard.writeText(text);
      setLabel('COPIED!');
    } catch {
      setLabel('COPY FAILED');
    }
    setTimeout(() => setLabel('SHARE'), 2000);
  };
  return (
    <button type="button" className={styles.button} onClick={share} aria-live="polite">
      {label}
    </button>
  );
}
```

- [ ] **Step 3:** `web/app/r/[id]/Recap.tsx`:

```tsx
import Link from 'next/link';
import type { RecapView } from '@/lib/recap/types';
import { ShareButton } from './ShareButton';
import styles from './recap.module.css';

const MODE = { champions: 'CHAMPIONS GAUNTLET', shuffle: 'SHUFFLE' } as const;

export function Recap({ recap }: { recap: RecapView }) {
  const date = new Date(recap.endedAt).toISOString().slice(0, 10);
  const periods = recap.final ? recap.final.human.length : 0;
  return (
    <main className={styles.paper}>
      <header className={styles.masthead}>
        <p className={styles.flag}>THE PLAYDYNASTY TIMES</p>
        <p className={styles.dateline}>
          {date} - {MODE[recap.mode]} - ALL-TIME RANK #{recap.rank}
        </p>
      </header>

      <h1 className={styles.headline}>{recap.headline}</h1>
      <p className={styles.byline}>
        {recap.playerName}&apos;S RUN: {recap.wins}-{recap.losses}, {recap.pointDiff > 0 ? '+' : ''}
        {recap.pointDiff} POINT DIFFERENTIAL{recap.status === 'won' ? ' - DYNASTY!' : ''}
      </p>

      <section aria-label="Roster" className={styles.cards}>
        {recap.cards.map((c) => (
          <article key={c.slot} className={styles.card} style={{ borderColor: c.colors.primary }}>
            <span className={styles.slot}>{c.slot}</span>
            <span className={styles.tier} style={{ background: c.colors.primary }}>{c.tier}</span>
            <strong>{c.name.toUpperCase()}</strong>
            <span>{c.cityLabel.toUpperCase()} {c.season}</span>
            <span className={styles.stat}>{c.statLine}</span>
          </article>
        ))}
      </section>

      {recap.final && (
        <section aria-label="Final game box score">
          <h2 className={styles.section}>FINAL GAME: VS {recap.final.opponent}</h2>
          <p className={styles.small}>{recap.final.subtitle.toUpperCase()}</p>
          <table className={styles.box}>
            <thead>
              <tr>
                <th scope="col">TEAM</th>
                {Array.from({ length: periods }, (_, i) => (
                  <th key={i} scope="col">{i < 4 ? `Q${i + 1}` : 'OT'}</th>
                ))}
                <th scope="col">F</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{recap.playerName}</th>
                {recap.final.human.map((p, i) => <td key={i}>{p}</td>)}
                <td>{recap.final.total.human}</td>
              </tr>
              <tr>
                <th scope="row">{recap.final.opponent}</th>
                {recap.final.opponentPoints.map((p, i) => <td key={i}>{p}</td>)}
                <td>{recap.final.total.opponent}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {recap.games.length > 0 && (
        <section aria-label="Results">
          <h2 className={styles.section}>RESULTS</h2>
          <ol className={styles.results}>
            {recap.games.map((g) => (
              <li key={g.number}>
                GAME {g.number}: {g.won ? 'W' : 'L'} {g.you}-{g.them} VS {g.opponent}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className={styles.row}>
        <ShareButton headline={recap.headline} />
        <Link className={styles.button} href="/draft">DRAFT YOUR OWN</Link>
        <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
      </div>
    </main>
  );
}
```

- [ ] **Step 4:** `web/app/r/[id]/recap.module.css`:

```css
.paper { max-width: 900px; margin: 0 auto; padding: 24px 16px 48px; }
.masthead { border-top: 6px double var(--yellow); border-bottom: 6px double var(--yellow); padding: 10px 0; text-align: center; }
.flag { color: var(--pink); text-shadow: 0 0 10px var(--pink); font-size: clamp(14px, 4vw, 26px); margin: 0; }
.dateline { font-size: 8px; color: var(--blue); margin: 10px 0 0; line-height: 1.8; }
.headline { color: var(--yellow); text-shadow: 0 0 12px var(--yellow); font-size: clamp(14px, 3.4vw, 24px); line-height: 1.6; text-align: center; margin: 24px 0 8px; }
.byline { font-size: 9px; text-align: center; line-height: 1.8; margin: 0 0 20px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.card { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 3px solid var(--blue); background: #0f0f2a; font-size: 8px; line-height: 1.6; }
.slot { color: var(--blue); }
.tier { position: absolute; top: 8px; right: 8px; color: #0b0b1e; padding: 2px 5px; }
.stat { color: #aab; font-size: 7px; }
.section { color: var(--pink); font-size: 11px; margin: 28px 0 6px; }
.small { font-size: 8px; color: #aab; margin: 0 0 8px; }
.box { width: 100%; border-collapse: collapse; font-size: 9px; }
.box th, .box td { padding: 8px 6px; border-bottom: 2px solid #26264f; text-align: center; }
.box th[scope='row'] { text-align: left; }
.results { font-size: 9px; line-height: 2; padding-left: 20px; }
.row { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; margin: 28px 0 0; }
.button { font-family: inherit; font-size: 10px; line-height: 1.8; padding: 10px 14px; background: transparent; color: var(--yellow); border: 3px solid var(--yellow); cursor: pointer; text-decoration: none; }
.button:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
```

- [ ] **Step 5: Links to the recap.**
  - In `web/app/play/game/[id]/GameClient.tsx`, inside the end-of-game `<div className={styles.row}>`, add before the LEADERBOARD link: `{view.run.status !== 'active' && <Link className={styles.button} href={`/r/${view.runId}`}>RUN RECAP</Link>}`.
  - In `web/app/play/page.tsx`, add `const [lastRunId, setLastRunId] = useState<string | null>(null);`. In the END RUN action call `setLastRunId(run.id)` before `setRun(null)`. Below the mode buttons (inside the `me.team &&` branch), render `{lastRunId && <div className={styles.row}><Link className={styles.button} href={`/r/${lastRunId}`}>LAST RUN RECAP</Link></div>}`.

- [ ] **Step 6:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass.

- [ ] **Step 7: Commit**

```bash
git add "app/r" "app/play/game/[id]/GameClient.tsx" app/play/page.tsx
git commit -m "Add recap page and share button" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Link preview image

**Files:**
- Create: `web/app/r/[id]/opengraph-image.tsx`
- Modify: `web/app/layout.tsx`, `web/.env.example`, `web/package.json`

- [ ] **Step 1:** `npm install @fontsource/press-start-2p`. List `node_modules/@fontsource/press-start-2p/files/` and pick the latin 400 normal `.woff` file (`ImageResponse` accepts ttf, otf and woff, not woff2). Report the exact filename.

- [ ] **Step 2:** `web/app/r/[id]/opengraph-image.tsx` (read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/01-metadata/opengraph-image.md` first; replace the font filename with the one from Step 1):

```tsx
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getDb } from '@/lib/db/client';
import { isUuid } from '@/lib/http';
import { getRecap } from '@/lib/recap/service';

export const alt = 'PlayDynasty run recap';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const NAVY = '#0b0b1e';
const PINK = '#ff2e88';
const YELLOW = '#ffe23d';
const BLUE = '#39d0ff';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const font = await readFile(
    join(process.cwd(), 'node_modules/@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff'),
  );
  const recap = isUuid(id) ? await getRecap(getDb(), id).catch(() => null) : null;
  const headline = recap?.headline ?? 'DRAFT THE GREATEST TEAM EVER';
  const sub = recap ? `${recap.playerName} - ${recap.wins}-${recap.losses}${recap.status === 'won' ? ' - DYNASTY!' : ''}` : 'PLAYDYNASTY';
  const cards = recap?.cards ?? [];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: NAVY, color: '#e8f7ff', padding: 48, fontFamily: 'Pixel', border: `12px solid ${BLUE}` }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: PINK, fontSize: 40, borderBottom: `6px solid ${YELLOW}`, paddingBottom: 18 }}>
          THE PLAYDYNASTY TIMES
        </div>
        <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: YELLOW, fontSize: 40, lineHeight: 1.5, padding: '0 20px' }}>
          {headline}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 24 }}>
          {cards.map((c) => (
            <div key={c.slot} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 140, padding: 10, border: `4px solid ${c.colors.primary}`, fontSize: 14, gap: 8 }}>
              <span style={{ color: BLUE }}>{c.slot}</span>
              <span>{c.tier}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', fontSize: 22 }}>{sub}</div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Pixel', data: font, style: 'normal', weight: 400 }] },
  );
}
```

- [ ] **Step 3:** In `web/app/layout.tsx`, add to `metadata`: `metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3011'),`. Append to `web/.env.example`:

```
# Public site address, used for absolute links in link previews. Set it to the Railway URL in production.
# NEXT_PUBLIC_SITE_URL=https://playdynasty.example
```

- [ ] **Step 4:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add "app/r/[id]/opengraph-image.tsx" app/layout.tsx .env.example package.json package-lock.json
git commit -m "Add recap link preview image" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: About page and game retry screen

**Files:**
- Create: `web/app/about/page.tsx`, `web/app/play/game/[id]/error.tsx`
- Modify: `web/app/layout.tsx`, `web/app/page.tsx`

- [ ] **Step 1:** `web/app/about/page.tsx` (a static page; the disclaimer wording matches the footer and spec section 13):

```tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import styles from '../play/play.module.css';

export const metadata: Metadata = { title: 'About | PlayDynasty' };

export default function AboutPage() {
  return (
    <main className={styles.screen} style={{ textAlign: 'left' }}>
      <h1 className={styles.title}>ABOUT PLAYDYNASTY</h1>
      <p className={styles.text}>
        Draft an all-time football team under a $110 salary cap: a quarterback, running back, receiver, tight end, offensive
        line, defense and coach, each from one real season since 1999. Prices move every Monday with what players draft.
      </p>
      <p className={styles.text}>
        Then play. The Champions Gauntlet pits you against real title teams, one game at a time; win 8 for a DYNASTY.
        Shuffle sends you against other players&apos; teams. You call each drive and stop the clutch meter when it matters.
      </p>
      <p className={styles.text}>Season stats come from the open nflverse data project.</p>
      <h2 className={styles.title}>FINE PRINT</h2>
      <p className={styles.text}>
        Fan-made game. Not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL Players
        Association. NFL, Super Bowl, team names and player names are trademarks or property of their respective owners and
        are used only to identify real teams and seasons. No logos, uniforms or photos are used; team colors are
        approximations.
      </p>
      <div className={styles.row}>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
```

- [ ] **Step 2:** `web/app/play/game/[id]/error.tsx` (Next error boundary for the game screen, spec section 11; read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` for the Next 16 props and adapt if `reset` is named differently):

```tsx
'use client';

import Link from 'next/link';
import styles from '../../play.module.css';

export default function GameError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={styles.screen}>
      <p className={styles.banner}>TIMEOUT!</p>
      <p className={styles.text}>THE GAME SCREEN HIT A SNAG. YOUR GAME IS SAVED ON THE SERVER.</p>
      <div className={styles.row}>
        <button type="button" className={styles.button} onClick={reset}>RETRY</button>
        <Link className={styles.button} href="/play">PLAY SCREEN</Link>
      </div>
    </main>
  );
}
```

- [ ] **Step 3:** Links. In `web/app/page.tsx` add `<Link href="/about">ABOUT</Link>` as the last nav link. In `web/app/layout.tsx` add `import Link from 'next/link';` and, inside the `<footer>` after the disclaimer text, ` <Link href="/about">ABOUT</Link>`.

- [ ] **Step 4:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/about "app/play/game/[id]/error.tsx" app/layout.tsx app/page.tsx
git commit -m "Add About page and game retry screen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Browser check, spec, pull request

- [ ] **Step 1: Browser check** against the local database (`docker compose up -d db`; Docker Desktop may need starting first), `npx next dev -p 3011`:
  - End a run (END RUN, or lose a game) and open RUN RECAP / LAST RUN RECAP. Check the masthead, headline, 7 cards, results, box score and rank. Take a screenshot.
  - Open `/r/<id>/opengraph-image` directly and confirm a 1200x630 PNG with the headline in the pixel font. Take a screenshot.
  - View the page source and confirm `og:image`, `og:title` and `twitter:card` tags with absolute URLs.
  - Press SHARE on desktop: the button shows COPIED! and the clipboard holds `PLAYDYNASTY: <headline> <url>`.
  - Open `/r/<id>` for an active run and for a random UUID: both show the 404 page.
  - Open `/about` and follow the footer ABOUT link.
- [ ] **Step 2:** Stop the dev server. Run `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`.
- [ ] **Step 3: Spec.** In section 9 of `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`, record the five Decisions above. Commit `Spec: recap decisions`.
- [ ] **Step 4:** Push `plan-5a-recaps` and `gh pr create --base main --title "PlayDynasty Plan 5a: recaps and sharing"` with a summary and test plan.
