# Plan 4b: Game Screen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play the Champions Gauntlet and Shuffle in the browser: a play hub, an arcade game screen with a Phaser pixel field, call cards with a 5-second timer, a clutch timing meter, coach power, speed controls, end-of-game and run screens, and a leaderboard page.

**Architecture:** The server (Plan 4a) owns the game. The game page keeps one `GameView`, animates drives it has not shown yet, then shows the pending prompt and posts the player's decision. Phaser only draws the field and ball; scoreboard, play text, call cards and the meter are React DOM so they work with keyboard and screen readers. Pure presentation logic (`plays.ts`, `format.ts`) is unit-tested.

**Tech Stack:** Next.js 16, React 19, Phaser 4.2 (loaded only in the browser), Vitest.

**Prerequisite:** Plan 4a merged into `main`. Work on branch `plan-4b-screen` cut from `main`.

All commands run from `web/`. Read `web/AGENTS.md` first. Do not run `npm run build` while a dev server is running. Commit messages end with a blank line and the attribution line given by the controller.

## Decisions (recorded in the spec in Task 6)

- Call cards and the timing meter are React elements over the Phaser field, not drawn inside Phaser, for accessibility.
- A clutch moment is two steps: choose Aggressive or Conservative, then the needle starts and one TAP button stops it. The tap time is measured from when the needle starts.
- If the field cannot load, the game stays playable from the text.
- With reduced motion on, drives are shown as text without field animation. The needle still moves (it is the game).

## Files

```
web/lib/play/plays.ts              drive -> 3 to 6 short plays
web/lib/play/format.ts             clock, call and outcome labels
web/app/play/page.tsx              hub: name, team, mode, run progress
web/app/play/play.module.css
web/app/play/game/[id]/page.tsx    server shell with Suspense
web/app/play/game/[id]/GameClient.tsx
web/app/play/game/[id]/Field.tsx       React wrapper with error fallback
web/app/play/game/[id]/fieldScene.ts   Phaser scene
web/app/play/game/[id]/CallPanel.tsx
web/app/play/game/[id]/ClutchPanel.tsx
web/app/leaderboard/page.tsx
web/app/page.tsx, web/app/draft/page.tsx   links
```

---

### Task 1: Plays and labels

**Files:** Create `lib/play/plays.ts`, `lib/play/format.ts`; Test `lib/play/__tests__/plays.test.ts`

- [ ] **Step 1: Failing test:**
```ts
import { describe, expect, it } from 'vitest';
import { SLOTS, type DriveLog, type Slot } from '../../engine/types';
import { callLabel, clockLabel, clutchLabel } from '../format';
import { drivePlays } from '../plays';

const names = {
  human: Object.fromEntries(SLOTS.map((s) => [s, `H-${s}`])) as Record<Slot, string>,
  opponent: Object.fromEntries(SLOTS.map((s) => [s, `O-${s}`])) as Record<Slot, string>,
};
const drive = (over: Partial<DriveLog> = {}): DriveLog => ({
  possession: 3, offense: 'human', quarter: 2, clockStart: 1000, duration: 120, call: 'AIR', defCall: 'BASE',
  powerUsed: null, clutch: null, outcome: 'TD', points: 7, ...over,
});

describe('drivePlays', () => {
  it('makes 3 to 6 plays moving downfield, ending in the outcome', () => {
    for (let possession = 0; possession < 40; possession++) {
      for (const outcome of ['TD', 'FG', 'PUNT', 'TURNOVER'] as const) {
        const plays = drivePlays(drive({ possession, outcome }), names);
        expect(plays.length).toBeGreaterThanOrEqual(3);
        expect(plays.length).toBeLessThanOrEqual(6);
        const yards = plays.map((p) => p.yard);
        expect(yards).toEqual([...yards].sort((a, b) => a - b));
        for (const y of yards) expect(y >= 0 && y <= 100).toBe(true);
        if (outcome === 'TD') expect(yards.at(-1)).toBe(100);
        else expect(yards.at(-1)).toBeLessThan(100);
      }
    }
  });
  it('uses the offense team names', () => {
    const mine = drivePlays(drive(), names).map((p) => p.text).join(' ');
    expect(mine).toContain('H-QB');
    expect(mine).not.toContain('O-QB');
    const theirs = drivePlays(drive({ offense: 'opponent' }), names).map((p) => p.text).join(' ');
    expect(theirs).toContain('O-QB');
  });
  it('is the same every time', () => {
    expect(drivePlays(drive(), names)).toEqual(drivePlays(drive(), names));
  });
  it('names the ending', () => {
    expect(drivePlays(drive(), names).at(-1)!.text).toContain('TOUCHDOWN');
    expect(drivePlays(drive({ outcome: 'FG' }), names).at(-1)!.text).toContain('FIELD GOAL');
    expect(drivePlays(drive({ outcome: 'PUNT' }), names).at(-1)!.text).toContain('PUNT');
    expect(drivePlays(drive({ outcome: 'TURNOVER', call: 'AIR' }), names).at(-1)!.text).toContain('INTERCEPTED');
    expect(drivePlays(drive({ outcome: 'TURNOVER', call: 'FEED' }), names).at(-1)!.text).toContain('FUMBLE');
  });
});

describe('format', () => {
  it('shows quarter and time left', () => {
    expect(clockLabel(1, 0, false)).toBe('Q1 15:00');
    expect(clockLabel(4, 3591, false)).toBe('Q4 0:09');
    expect(clockLabel(5, 3600, true)).toBe('OT');
  });
  it('labels calls and clutch options', () => {
    expect(callLabel('FEED', 'M. Faulk')).toEqual({ title: 'FEED M. FAULK', hint: 'STEADY, FEWER TURNOVERS' });
    expect(callLabel('BLITZ', 'x').title).toBe('BLITZ');
    expect(clutchLabel('AGGRESSIVE', 'offense').title).toBe('GO FOR THE END ZONE');
    expect(clutchLabel('CONSERVATIVE', 'defense').title).toBe('PLAY IT SAFE');
  });
});
```
Run `npx vitest run lib/play/__tests__/plays.test.ts` — expect FAIL.

- [ ] **Step 2: Implement.** `lib/play/plays.ts`:
```ts
import { createRng } from '../engine/rng';
import type { DriveLog, Side, Slot } from '../engine/types';

export interface Play {
  /** Ball position, 0 (offense's own goal line) to 100 (touchdown). */
  yard: number;
  text: string;
}

export type TeamNames = Record<Side, Record<Slot, string>>;

const START = 25;
const END_RANGE = { TD: [100, 100], FG: [68, 85], PUNT: [32, 55], TURNOVER: [30, 70] } as const;

/** Cosmetic plays that fit a possession's result. Seeded from the drive, so they never change on reload. */
export function drivePlays(drive: DriveLog, names: TeamNames): Play[] {
  const rng = createRng((drive.possession * 7919 + drive.clockStart * 31 + drive.points) >>> 0);
  const team = names[drive.offense];
  const count = rng.int(3, 6);
  const [lo, hi] = END_RANGE[drive.outcome];
  const end = rng.int(lo, hi);
  const passShare = drive.call === 'AIR' ? 0.75 : drive.call === 'FEED' ? 0.25 : 0.35;

  const plays: Play[] = [];
  let yard = START;
  for (let i = 0; i < count - 1; i++) {
    const remaining = Math.min(99, end) - yard;
    const gain = Math.max(0, Math.round((remaining / (count - i)) * (0.6 + 0.8 * rng.next())));
    yard = Math.min(99, yard + gain);
    // The first play always involves the QB so every drive names him.
    const pass = i === 0 || rng.chance(passShare);
    const target = rng.chance(0.65) ? team.WR : team.TE;
    plays.push({ yard, text: pass ? `${team.QB} TO ${target} FOR ${gain}` : `${team.RB} RUNS FOR ${gain}` });
  }
  const scorer = drive.call === 'FEED' ? team.RB : rng.chance(0.65) ? team.WR : team.TE;
  const ending = {
    TD: `TOUCHDOWN ${scorer}!`,
    FG: 'FIELD GOAL IS GOOD',
    PUNT: 'DRIVE STALLS - PUNT',
    TURNOVER: drive.call === 'FEED' || drive.call === 'BLEED' ? `FUMBLE BY ${team.RB}!` : `${team.QB} IS INTERCEPTED!`,
  }[drive.outcome];
  plays.push({ yard: Math.max(yard, end), text: ending });
  return plays;
}
```
`lib/play/format.ts`:
```ts
import type { ClutchOption, DefCall, OffCall } from '../engine/types';

export function clockLabel(quarter: number, elapsed: number, overtime: boolean): string {
  if (overtime) return 'OT';
  const left = Math.max(0, quarter * 900 - elapsed);
  return `Q${quarter} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function callLabel(call: OffCall | DefCall, rbName: string): { title: string; hint: string } {
  switch (call) {
    case 'FEED':
      return { title: `FEED ${rbName.toUpperCase()}`, hint: 'STEADY, FEWER TURNOVERS' };
    case 'AIR':
      return { title: 'AIR IT OUT', hint: 'MORE TDS, MORE PICKS' };
    case 'BLEED':
      return { title: 'BLEED CLOCK', hint: 'USES TIME, LOWER RISK' };
    case 'BLITZ':
      return { title: 'BLITZ', hint: 'TAKEAWAYS, BUT BIG PLAYS' };
    case 'COVER':
      return { title: 'COVER', hint: 'FEWER BIG PLAYS' };
    case 'BASE':
      return { title: 'BASE', hint: 'BALANCED' };
  }
}

export function clutchLabel(option: ClutchOption, side: 'offense' | 'defense'): { title: string; hint: string } {
  if (side === 'offense') {
    return option === 'AGGRESSIVE'
      ? { title: 'GO FOR THE END ZONE', hint: 'GREEN TD - MISS TURNOVER' }
      : { title: 'TAKE THE POINTS', hint: 'GREEN OR YELLOW FG' };
  }
  return option === 'AGGRESSIVE'
    ? { title: 'GO FOR THE BALL', hint: 'GREEN TAKEAWAY - ELSE TD' }
    : { title: 'PLAY IT SAFE', hint: 'GREEN STOP - YELLOW FG' };
}
```
- [ ] **Step 3: Verify and commit.** `npx vitest run lib/play && npx tsc --noEmit && npm run lint`
`git add lib/play && git commit -m "Add play-by-play generator and labels"`

---

### Task 2: Play hub and links

**Files:** Create `app/play/page.tsx`, `app/play/play.module.css`; Modify `app/page.tsx`, `app/draft/page.tsx`

- [ ] **Step 1: Styles** `app/play/play.module.css`:
```css
.screen { max-width: 900px; margin: 0 auto; padding: 24px 16px 48px; text-align: center; }
.title { color: var(--pink); text-shadow: 0 0 10px var(--pink); font-size: 18px; }
.text { font-size: 10px; line-height: 2; }
.row { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; margin: 16px 0; }
.button { font-family: inherit; font-size: 10px; line-height: 1.8; padding: 10px 14px; background: transparent; color: var(--yellow); border: 3px solid var(--yellow); cursor: pointer; text-decoration: none; }
.button:disabled { opacity: 0.4; cursor: not-allowed; }
.button:focus-visible, .input:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
.input { font-family: inherit; font-size: 10px; padding: 10px; background: #15153a; color: var(--text); border: 3px solid var(--blue); }
.error { color: #ff5a5a; font-size: 10px; }
.table { width: 100%; border-collapse: collapse; font-size: 10px; margin-top: 12px; }
.table th, .table td { padding: 8px; border-bottom: 2px solid #26264f; text-align: left; }
.you { color: var(--yellow); }
.banner { color: var(--yellow); text-shadow: 0 0 14px var(--yellow); font-size: 24px; }

.scoreboard { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; background: #15153a; border: 3px solid var(--blue); padding: 10px; font-size: 10px; }
.score { font-size: 22px; color: var(--yellow); display: block; margin-top: 6px; }
.clock { color: #ff5a6a; font-size: 12px; }
.field { width: 100%; aspect-ratio: 5 / 2; margin: 10px 0; border: 3px solid #7dff8a; background: #0f5a2a; }
.ticker { min-height: 60px; color: #7dff8a; font-size: 10px; line-height: 2; }
.cards { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
.call { font-family: inherit; flex: 1 1 180px; font-size: 9px; line-height: 2; padding: 12px; background: #0b0b1e; color: var(--text); border: 3px solid var(--blue); cursor: pointer; }
.call:disabled { opacity: 0.5; }
.call:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
.hint { display: block; color: #aab; font-size: 7px; }
.power { border-color: #a24bff; }
.powerOn { background: #a24bff; color: #0b0b1e; }
.timer { height: 10px; margin: 10px 0; background: #222; }
.timerFill { height: 100%; background: var(--pink); }
.meter { position: relative; height: 34px; margin: 14px 0; background: #15153a; border: 3px solid var(--text); overflow: hidden; }
.yellowZone, .greenZone { position: absolute; top: 0; bottom: 0; }
.yellowZone { background: rgba(255, 226, 61, 0.4); }
.greenZone { background: #7dff8a; }
.needle { position: absolute; top: 0; bottom: 0; width: 4px; margin-left: -2px; background: var(--pink); box-shadow: 0 0 8px var(--pink); }
```

- [ ] **Step 2: Hub** `app/play/page.tsx`:
```tsx
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { Mode, RunView, GameView } from '@/lib/play/types';
import type { MeView } from '@/lib/player/service';
import styles from './play.module.css';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export default function PlayPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeView | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchJson<MeView>('/api/me')
      .then(async (m) => {
        const r = m.activeRunId ? await fetchJson<RunView>(`/api/runs/${m.activeRunId}`) : null;
        if (!alive) return;
        setMe(m);
        setName(m.displayName ?? '');
        setRun(r);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function act(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    action()
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }

  const kickoff = (runId: string) =>
    act(async () => {
      const game = await fetchJson<GameView>(`/api/runs/${runId}/game`, json('POST'));
      router.push(`/play/game/${game.id}`);
    });

  const start = (mode: Mode) =>
    act(async () => {
      const r = await fetchJson<RunView>('/api/runs', json('POST', { teamId: me!.team!.id, mode }));
      setRun(r);
      const game = await fetchJson<GameView>(`/api/runs/${r.id}/game`, json('POST'));
      router.push(`/play/game/${game.id}`);
    });

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>PLAY</h1>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!me && !error && <p className={styles.text}>LOADING...</p>}

      {me && (
        <>
          <form
            className={styles.row}
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => setMe(await fetchJson<MeView>('/api/player', json('PUT', { displayName: name }))));
            }}
          >
            <label className={styles.text} htmlFor="name">YOUR NAME</label>
            <input id="name" className={styles.input} value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
            <button className={styles.button} type="submit" disabled={busy}>SAVE</button>
          </form>
          {me.displayName && <p className={styles.text}>PLAYING AS {me.displayName.toUpperCase()}</p>}

          {!me.team && (
            <>
              <p className={styles.text}>DRAFT A TEAM FIRST.</p>
              <div className={styles.row}><Link className={styles.button} href="/draft">DRAFT</Link></div>
            </>
          )}

          {run && run.status === 'active' ? (
            <>
              <p className={styles.text}>
                {run.mode === 'champions' ? 'CHAMPIONS GAUNTLET' : 'SHUFFLE'} - {run.wins}
                {run.length ? ` OF ${run.length}` : ''} WINS
              </p>
              <ul className={styles.text}>
                {run.games.map((g) => (
                  <li key={g.number}>GAME {g.number}: {g.won ? 'WIN' : 'LOSS'} {g.you}-{g.them} VS {g.opponent}</li>
                ))}
              </ul>
              <div className={styles.row}>
                <button type="button" className={styles.button} disabled={busy} onClick={() => kickoff(run.id)}>
                  {run.activeGameId ? 'RESUME GAME' : 'NEXT GAME'}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  onClick={() => act(async () => {
                    await fetchJson<RunView>(`/api/runs/${run.id}/abandon`, json('POST'));
                    setRun(null);
                  })}
                >
                  END RUN
                </button>
              </div>
            </>
          ) : (
            me.team && (
              <>
                <p className={styles.text}>YOUR LATEST TEAM: {me.team.teamRating.toFixed(1)}</p>
                <div className={styles.row}>
                  <button type="button" className={styles.button} disabled={busy} onClick={() => start('champions')}>
                    CHAMPIONS GAUNTLET<br />BEAT 8 TITLE TEAMS
                  </button>
                  <button type="button" className={styles.button} disabled={busy} onClick={() => start('shuffle')}>
                    SHUFFLE<br />PLAY OTHER TEAMS
                  </button>
                </div>
              </>
            )
          )}
        </>
      )}

      <div className={styles.row}>
        <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
```
- [ ] **Step 3: Links.** In `app/page.tsx` add `<Link href="/play">PLAY</Link>` and `<Link href="/leaderboard">LEADERS</Link>` to the nav. In `app/draft/page.tsx` replace the disabled "CHAMPIONS GAUNTLET: COMING SOON" button with `<Link className={styles.button} href="/play">PLAY THIS TEAM</Link>`.
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint`, commit `Add play hub`.

---

### Task 3: Phaser field

**Files:** Create `app/play/game/[id]/fieldScene.ts`, `app/play/game/[id]/Field.tsx`

- [ ] **Step 1:** `npm install phaser@4.2.1`. Check how this version exports its namespace (`node_modules/phaser/package.json` `exports`/`types`); the code below uses `await import('phaser')`. If the namespace is on `.default`, adjust that one line and report it.

- [ ] **Step 2:** `fieldScene.ts`:
```ts
export const FIELD_WIDTH = 500;
export const FIELD_HEIGHT = 200;
const END_ZONE = 40;

export interface FieldController {
  /** Moves the ball to `yard` (0..100 from the offense's own goal). `rightward` is true for your drives. */
  moveBall(yard: number, rightward: boolean, durationMs: number): void;
  destroy(): void;
}

const toX = (yard: number, rightward: boolean) => {
  const x = END_ZONE + (yard / 100) * (FIELD_WIDTH - END_ZONE * 2);
  return rightward ? x : FIELD_WIDTH - x;
};

export async function createField(parent: HTMLElement, youColor: string, themColor: string): Promise<FieldController> {
  const Phaser = await import('phaser');
  const color = (hex: string) => Number.parseInt(hex.replace('#', ''), 16);

  let ball: { x: number } | undefined;
  let scene: InstanceType<typeof Phaser.Scene> | undefined;

  class FieldScene extends Phaser.Scene {
    create() {
      for (let i = 0; i < 10; i++) {
        const w = (FIELD_WIDTH - END_ZONE * 2) / 10;
        this.add.rectangle(END_ZONE + w * i + w / 2, FIELD_HEIGHT / 2, w, FIELD_HEIGHT, i % 2 ? 0x11672f : 0x0f5a2a);
        this.add.rectangle(END_ZONE + w * i, FIELD_HEIGHT / 2, 2, FIELD_HEIGHT, 0xe8f7ff, 0.5);
      }
      this.add.rectangle(END_ZONE / 2, FIELD_HEIGHT / 2, END_ZONE, FIELD_HEIGHT, color(themColor), 0.7);
      this.add.rectangle(FIELD_WIDTH - END_ZONE / 2, FIELD_HEIGHT / 2, END_ZONE, FIELD_HEIGHT, color(youColor), 0.7);
      ball = this.add.ellipse(toX(25, true), FIELD_HEIGHT / 2, 16, 10, 0xc98a4a).setStrokeStyle(2, 0xffffff);
      scene = this;
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: FIELD_WIDTH,
    height: FIELD_HEIGHT,
    pixelArt: true,
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: FieldScene,
  });

  return {
    moveBall(yard, rightward, durationMs) {
      if (!scene || !ball) return;
      scene.tweens.killTweensOf(ball);
      if (durationMs <= 0) ball.x = toX(yard, rightward);
      else scene.tweens.add({ targets: ball, x: toX(yard, rightward), duration: durationMs, ease: 'Sine.easeInOut' });
    },
    destroy() {
      game.destroy(true);
    },
  };
}
```
- [ ] **Step 3:** `Field.tsx`:
```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import styles from '../../play.module.css';
import { createField, type FieldController } from './fieldScene';

export interface FieldMove {
  yard: number;
  rightward: boolean;
  durationMs: number;
}

/** The pixel field. If Phaser fails to load, the game stays playable from the text below it. */
export function Field({ move, youColor, themColor }: { move: FieldMove; youColor: string; themColor: string }) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<FieldController | null>(null);
  const latest = useRef(move);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createField(host.current!, youColor, themColor)
      .then((c) => {
        if (cancelled) return c.destroy();
        controller.current = c;
        // The scene needs a frame before it can move the ball.
        requestAnimationFrame(() => c.moveBall(latest.current.yard, latest.current.rightward, 0));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      controller.current?.destroy();
      controller.current = null;
    };
  }, [youColor, themColor]);

  useEffect(() => {
    latest.current = move;
    controller.current?.moveBall(move.yard, move.rightward, move.durationMs);
  }, [move]);

  if (failed) return <p className={styles.text}>THE FIELD COULD NOT LOAD. FOLLOW THE PLAY TEXT.</p>;
  return <div ref={host} className={styles.field} aria-hidden="true" />;
}
```
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint`. Fix only Phaser 4 type differences, and report them. Commit `Add Phaser field`.

---

### Task 4: Call panel and clutch meter

**Files:** Create `app/play/game/[id]/CallPanel.tsx`, `app/play/game/[id]/ClutchPanel.tsx`

Both are mounted with `key={promptIndex}`, so their state resets on every prompt.

- [ ] **Step 1:** `CallPanel.tsx`:
```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import type { Decision, Pending } from '@/lib/engine/types';
import { callLabel } from '@/lib/play/format';
import styles from '../../play.module.css';

export const CALL_LIMIT_MS = 5000;

interface Props {
  pending: Extract<Pending, { kind: 'call' }>;
  rbName: string;
  powerName: string;
  busy: boolean;
  onDecide: (d: Decision) => void;
}

export function CallPanel({ pending, rbName, powerName, busy, onDecide }: Props) {
  const [power, setPower] = useState(false);
  const [left, setLeft] = useState(CALL_LIMIT_MS);
  const sent = useRef(false);
  const latest = useRef({ power, onDecide });
  useEffect(() => {
    latest.current = { power, onDecide };
  });

  useEffect(() => {
    const started = performance.now();
    const id = setInterval(() => {
      const remaining = CALL_LIMIT_MS - (performance.now() - started);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0 && !sent.current) {
        sent.current = true;
        clearInterval(id);
        const call = pending.offense === 'human' ? 'FEED' : 'BASE';
        latest.current.onDecide({ kind: 'call', call, power: false });
      }
    }, 100);
    return () => clearInterval(id);
  }, [pending.offense]);

  const choose = (call: (typeof pending.options)[number]) => {
    if (sent.current) return;
    sent.current = true;
    onDecide({ kind: 'call', call, power });
  };

  return (
    <section aria-label={pending.offense === 'human' ? 'Your offense' : 'Your defense'}>
      <p className={styles.text}>{pending.offense === 'human' ? 'YOUR BALL - HOW DO YOU ATTACK?' : 'THEIR BALL - HOW DO YOU DEFEND?'}</p>
      <div className={styles.timer} aria-hidden="true">
        <div className={styles.timerFill} style={{ width: `${(left / CALL_LIMIT_MS) * 100}%` }} />
      </div>
      <div className={styles.cards}>
        {pending.options.map((call, i) => {
          const label = callLabel(call, rbName);
          return (
            <button key={call} type="button" autoFocus={i === 0} className={styles.call} disabled={busy} onClick={() => choose(call)}>
              {label.title}
              <span className={styles.hint}>{label.hint}</span>
            </button>
          );
        })}
        {pending.powerAvailable && (
          <button
            type="button"
            className={`${styles.call} ${styles.power} ${power ? styles.powerOn : ''}`}
            aria-pressed={power}
            disabled={busy}
            onClick={() => setPower((v) => !v)}
          >
            COACH POWER: {powerName.toUpperCase()}
            <span className={styles.hint}>{power ? 'ON FOR THIS DRIVE' : 'TURN ON, THEN PICK A CALL'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
```
- [ ] **Step 2:** `ClutchPanel.tsx`:
```tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { MIN_TAP_MS } from '@/lib/engine/clutch';
import { CLUTCH_LIMIT_MS, needlePosition } from '@/lib/engine/needle';
import type { ClutchOption, Decision, Pending } from '@/lib/engine/types';
import { clutchLabel } from '@/lib/play/format';
import styles from '../../play.module.css';

interface Props {
  pending: Extract<Pending, { kind: 'clutch' }>;
  busy: boolean;
  onDecide: (d: Decision) => void;
}

const pct = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;

export function ClutchPanel({ pending, busy, onDecide }: Props) {
  const side = pending.offense === 'human' ? 'offense' : 'defense';
  const [option, setOption] = useState<ClutchOption | null>(null);
  const [position, setPosition] = useState(() => needlePosition(pending.needle, 0));
  const startedAt = useRef(0);
  const sent = useRef(false);
  const latest = useRef(onDecide);
  useEffect(() => {
    latest.current = onDecide;
  });

  useEffect(() => {
    if (!option) return;
    startedAt.current = performance.now();
    let frame = 0;
    const tick = () => {
      const ms = performance.now() - startedAt.current;
      if (ms >= CLUTCH_LIMIT_MS) {
        if (!sent.current) {
          sent.current = true;
          latest.current({ kind: 'clutch', option, tapMs: null });
        }
        return;
      }
      setPosition(needlePosition(pending.needle, ms));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [option, pending.needle]);

  const tap = () => {
    if (!option || sent.current) return;
    const tapMs = performance.now() - startedAt.current;
    if (tapMs < MIN_TAP_MS || tapMs > CLUTCH_LIMIT_MS) return;
    sent.current = true;
    setPosition(needlePosition(pending.needle, tapMs));
    onDecide({ kind: 'clutch', option, tapMs });
  };

  if (!option) {
    return (
      <section aria-label="Clutch moment">
        <p className={styles.banner}>CLUTCH MOMENT</p>
        <div className={styles.cards}>
          {pending.options.map((o, i) => {
            const label = clutchLabel(o, side);
            return (
              <button key={o} type="button" autoFocus={i === 0} className={styles.call} disabled={busy} onClick={() => setOption(o)}>
                {label.title}
                <span className={styles.hint}>{label.hint}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const zone = pending.zones[option];
  return (
    <section aria-label="Timing meter">
      <p className={styles.text}>TAP WHEN THE NEEDLE IS IN THE GREEN</p>
      <div className={styles.meter} aria-hidden="true">
        <div className={styles.yellowZone} style={{ left: pct(zone.center - zone.yellow), right: pct(1 - zone.center - zone.yellow) }} />
        <div className={styles.greenZone} style={{ left: pct(zone.center - zone.green), right: pct(1 - zone.center - zone.green) }} />
        <div className={styles.needle} style={{ left: pct(position) }} />
      </div>
      <div className={styles.cards}>
        <button type="button" autoFocus className={styles.call} disabled={busy} onPointerDown={tap} onClick={(e) => e.detail === 0 && tap()}>
          TAP!
          <span className={styles.hint}>CLICK, TOUCH, SPACE OR ENTER</span>
        </button>
      </div>
    </section>
  );
}
```
(`onPointerDown` times mouse and touch at the press; `onClick` with `detail === 0` covers keyboard activation.)

- [ ] **Step 3:** `npx tsc --noEmit && npm run lint`. If a React lint rule objects, fix it without changing timing behavior and report it. Commit `Add call cards and clutch meter`.

---

### Task 5: Game page and leaderboard

**Files:** Create `app/play/game/[id]/page.tsx`, `app/play/game/[id]/GameClient.tsx`, `app/leaderboard/page.tsx`

- [ ] **Step 1:** `page.tsx`:
```tsx
import { Suspense } from 'react';
import { GameClient } from './GameClient';

async function Loader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GameClient gameId={id} />;
}

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main><p>LOADING...</p></main>}>
      <Loader params={params} />
    </Suspense>
  );
}
```
- [ ] **Step 2:** `GameClient.tsx`:
```tsx
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { Decision } from '@/lib/engine/types';
import { clockLabel } from '@/lib/play/format';
import { drivePlays } from '@/lib/play/plays';
import type { GameView } from '@/lib/play/types';
import styles from '../../play.module.css';
import { CallPanel } from './CallPanel';
import { ClutchPanel } from './ClutchPanel';
import { Field, type FieldMove } from './Field';

const PLAY_MS = 700;

export function GameClient({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<GameView | null>(null);
  /** Drives already shown, and plays shown of the next one. */
  const [shown, setShown] = useState({ drive: 0, play: 0 });
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    return fetchJson<GameView>(`/api/games/${gameId}`)
      .then((v) => {
        setView(v);
        // A reload jumps to the present instead of replaying the whole game.
        setShown({ drive: v.drives.length, play: 0 });
      })
      .catch((e: Error) => setError(e.message));
  }, [gameId]);

  useEffect(() => {
    let alive = true;
    fetchJson<GameView>(`/api/games/${gameId}`)
      .then((v) => {
        if (!alive) return;
        setView(v);
        setShown({ drive: v.drives.length, play: 0 });
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [gameId]);

  const drive = view?.drives[shown.drive];
  const plays = useMemo(() => (view && drive ? drivePlays(drive, view.names) : []), [view, drive]);
  const animating = Boolean(drive);

  useEffect(() => {
    if (!drive) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(
      () => setShown((s) => (s.play + 1 < plays.length ? { ...s, play: s.play + 1 } : { drive: s.drive + 1, play: 0 })),
      (reduced ? PLAY_MS * 1.5 : PLAY_MS) / speed,
    );
    return () => clearTimeout(id);
  }, [drive, plays.length, shown.play, speed]);

  const current = plays[shown.play];
  const lastShown = view && shown.drive > 0 ? view.drives[shown.drive - 1] : undefined;
  const move = useMemo<FieldMove>(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return current && drive
      ? { yard: current.yard, rightward: drive.offense === 'human', durationMs: reduced ? 0 : PLAY_MS / speed - 100 }
      : { yard: 25, rightward: view?.pending?.offense !== 'opponent', durationMs: 0 };
  }, [current, drive, speed, view]);

  const decide = useCallback(
    (decision: Decision) => {
      if (!view) return;
      setBusy(true);
      setError(null);
      fetchJson<GameView>(`/api/games/${gameId}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ promptIndex: view.promptIndex, decision }),
      })
        .then(setView)
        .catch((e: Error) => setError(e.message))
        .finally(() => setBusy(false));
    },
    [gameId, view],
  );

  if (!view) {
    return (
      <main className={styles.screen}>
        <p className={styles.text}>{error ?? 'LOADING...'}</p>
        {error && <button type="button" className={styles.button} onClick={load}>RETRY</button>}
      </main>
    );
  }

  // The scoreboard counts only drives already shown, so it never spoils the animation.
  const score = view.drives.slice(0, shown.drive).reduce(
    (s, d) => ({ ...s, [d.offense]: s[d.offense] + d.points }),
    { human: 0, opponent: 0 },
  );
  const quarter = drive?.quarter ?? view.state.quarter;
  const clock = drive?.clockStart ?? view.state.elapsed;
  const finished = !animating && view.status === 'done';

  const next = () => {
    setBusy(true);
    fetchJson<GameView>(`/api/runs/${view.runId}/game`, { method: 'POST' })
      .then((g) => router.push(`/play/game/${g.id}`))
      .catch((e: Error) => {
        setError(e.message);
        setBusy(false);
      });
  };

  return (
    <main className={styles.screen}>
      <p className={styles.text}>
        {view.mode === 'champions' ? `CHAMPIONS GAUNTLET - GAME ${view.number} OF ${GAUNTLET_LENGTH}` : `SHUFFLE - GAME ${view.number}`}
        <br />
        {view.opponent.name} - {view.opponent.subtitle.toUpperCase()}
      </p>
      <div className={styles.scoreboard}>
        <div>YOU<span className={styles.score}>{score.human}</span></div>
        <div className={styles.clock}>{clockLabel(quarter, clock, quarter >= 5)}</div>
        <div>{view.opponent.name}<span className={styles.score}>{score.opponent}</span></div>
      </div>
      <Field move={move} youColor={view.youColors.primary} themColor={view.opponent.colors.primary} />
      <div className={styles.ticker} aria-live="polite">
        {current?.text ?? (lastShown ? drivePlays(lastShown, view.names).at(-1)!.text : 'KICKOFF')}
      </div>

      {animating && (
        <div className={styles.row}>
          <button type="button" className={styles.button} aria-pressed={speed === 2} onClick={() => setSpeed(speed === 1 ? 2 : 1)}>
            SPEED {speed}X
          </button>
          <button type="button" className={styles.button} onClick={() => setShown({ drive: view.drives.length, play: 0 })}>
            SKIP TO NEXT DECISION
          </button>
        </div>
      )}

      {!animating && view.pending?.kind === 'call' && (
        <CallPanel key={view.promptIndex} pending={view.pending} rbName={view.names.human.RB} powerName={view.powerName} busy={busy} onDecide={decide} />
      )}
      {!animating && view.pending?.kind === 'clutch' && (
        <ClutchPanel key={view.promptIndex} pending={view.pending} busy={busy} onDecide={decide} />
      )}

      {finished && view.result && (
        <section aria-live="polite">
          <p className={styles.banner}>
            {view.run.status === 'won' ? 'DYNASTY!' : view.result.winner === 'human' ? 'YOU WIN' : 'YOU LOSE'}
          </p>
          <p className={styles.text}>
            FINAL {view.result.score.human}-{view.result.score.opponent}
            {view.result.overtime ? ' (OT)' : ''} - RUN WINS: {view.run.wins}
          </p>
          <div className={styles.row}>
            {view.run.status === 'active' && (
              <button type="button" className={styles.button} disabled={busy} onClick={next}>NEXT GAME</button>
            )}
            <Link className={styles.button} href="/play">{view.run.status === 'active' ? 'RUN PROGRESS' : 'PLAY AGAIN'}</Link>
            <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
          </div>
        </section>
      )}
      {!finished && !animating && !view.pending && (
        <div className={styles.row}><Link className={styles.button} href="/play">THIS RUN IS OVER - BACK</Link></div>
      )}

      {error && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <button type="button" className={styles.button} onClick={load}>RELOAD GAME</button>
        </>
      )}
    </main>
  );
}
```
Import `GAUNTLET_LENGTH` from `@/lib/play/schedule` (a pure module, safe in the browser). Next to RELOAD GAME, also show `<Link className={styles.button} href="/play">PLAY SCREEN</Link>`: a 409 "can't continue after an update" error repeats on reload, and the play screen is where the player ends the run.

After a failed decision the prompt panel keeps its "already sent" state; RELOAD GAME fetches the current prompt. If reloading returns the same `promptIndex`, the panel must reset: add a `const [attempt, setAttempt] = useState(0)` counter, increment it in `load`, and use `key={`${view.promptIndex}-${attempt}`}` on both panels.

- [ ] **Step 3:** `app/leaderboard/page.tsx`:
```tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { LeaderRow, Scope } from '@/lib/leaderboard/service';
import type { Mode } from '@/lib/play/types';
import styles from '../play/play.module.css';

export default function LeaderboardPage() {
  const [mode, setMode] = useState<Mode>('champions');
  const [scope, setScope] = useState<Scope>('week');
  const [data, setData] = useState<{ key: string; rows: LeaderRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${mode}-${scope}`;
  const rows = data?.key === key ? data.rows : null;

  useEffect(() => {
    let alive = true;
    fetchJson<LeaderRow[]>(`/api/leaderboard?mode=${mode}&scope=${scope}`)
      .then((r) => {
        if (!alive) return;
        setData({ key: `${mode}-${scope}`, rows: r });
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [mode, scope]);

  const toggle = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button type="button" className={styles.button} aria-pressed={value === current} onClick={() => set(value)}>
      {value === current ? `> ${label}` : label}
    </button>
  );

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>LEADERBOARD</h1>
      <div className={styles.row}>
        {toggle<Mode>('champions', mode, setMode, 'CHAMPIONS')}
        {toggle<Mode>('shuffle', mode, setMode, 'SHUFFLE')}
      </div>
      <div className={styles.row}>
        {toggle<Scope>('week', scope, setScope, 'THIS WEEK')}
        {toggle<Scope>('all', scope, setScope, 'ALL TIME')}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!rows && !error && <p className={styles.text}>LOADING...</p>}
      {rows?.length === 0 && <p className={styles.text}>NO RUNS YET. BE THE FIRST.</p>}
      {rows && rows.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr><th>#</th><th>NAME</th><th>WINS</th><th>+/-</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rank} className={r.you ? styles.you : undefined}>
                <td>{r.rank}</td>
                <td>{r.name}{r.dynasty ? ' - DYNASTY' : ''}{r.you ? ' (YOU)' : ''}</td>
                <td>{r.wins}</td>
                <td>{r.pointDiff > 0 ? `+${r.pointDiff}` : r.pointDiff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={styles.row}>
        <Link className={styles.button} href="/play">PLAY</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
```
- [ ] **Step 4:** (no dev server) `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`. Commit `Add game screen and leaderboard`.

---

### Task 6: Play it, spec, pull request

- [ ] **Step 1: Browser check** against the local database (`docker compose up -d db`, migrate, seed, `npx next dev -p 3011`): draft a team; save a name (and try a blocked one); start a Champions Gauntlet; confirm the field animates, calls time out to the default, coach power toggles, a clutch moment works with mouse and keyboard, the score only changes as drives finish, 2X and SKIP work, reload resumes at the current prompt, the end screen offers the next game, and the leaderboard lists the run after it ends. Play one Shuffle game. Check a narrow (390 px) window. Take screenshots of the hub, a drive, the meter, a final screen and the leaderboard. Fix bugs found, each in its own commit.
- [ ] **Step 2:** Spec: in section 7 record the four Decisions above; commit `Spec: game screen decisions`.
- [ ] **Step 3:** Push `plan-4b-screen` and `gh pr create --base main --title "PlayDynasty Plan 4b: game screen"` with a summary and test plan.
