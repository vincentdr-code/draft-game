# PlayDynasty NPS Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask players the NPS question through the existing Beacon NPS widget when a Champions Gauntlet or Shuffle run ends.

**Architecture:** The root layout loads the NPS service's `widget.js` (auto-show off) only when two public env vars are set. A small helper, `askAfterRun`, builds the intent and meta and calls `window.BeaconNPS.show()`; the game screen calls it when a run ends there, and the play hub calls it after END RUN. Spec: `docs/superpowers/specs/2026-11-30-nps-widget-design.md`.

**Tech Stack:** Next.js 16 (`next/script`), React 19, TypeScript, Vitest (node environment, tests under `lib/**/*.test.ts`).

**Prerequisite:** branch `nps-widget` (already cut from `main`, holds the spec). All commands run from `web/`. Read `web/AGENTS.md` first. Do not run `npm run build` while a dev server runs. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Files

```
web/types/beacon-nps.d.ts          window.BeaconNPS type (global script file, no imports/exports)
web/lib/nps/askNps.ts              npsRequest() + askAfterRun()
web/lib/nps/__tests__/askNps.test.ts
web/app/layout.tsx                 <Script> when NEXT_PUBLIC_NPS_SRC and NEXT_PUBLIC_NPS_SURVEY are set
web/.env.example                   documents the two variables
web/app/play/game/[id]/GameClient.tsx   asks when the run ends on the game screen
web/app/play/page.tsx              asks after END RUN
```

---

### Task 1: Types and helper

**Files:**
- Create: `web/types/beacon-nps.d.ts`, `web/lib/nps/askNps.ts`
- Test: `web/lib/nps/__tests__/askNps.test.ts`

- [ ] **Step 1: Type file** `web/types/beacon-nps.d.ts` (same API as Beacon's loader; no `import`/`export`, so it augments the global `Window`):

```ts
// Global API exposed by the Beacon NPS widget loader (beacon-project nps/app/static/widget.js).
interface BeaconNPSApi {
  show(options?: { intent?: string; meta?: Record<string, unknown>; userId?: string; force?: boolean }): void;
  hide(): void;
  setContext(context: { intent?: string; meta?: Record<string, unknown> }): void;
}

interface Window {
  BeaconNPS?: BeaconNPSApi;
}
```

- [ ] **Step 2: Write the failing test** `web/lib/nps/__tests__/askNps.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { askAfterRun, npsRequest } from '../askNps';

describe('npsRequest', () => {
  it('tags a Gauntlet run with its mode, wins and how it ended', () => {
    expect(npsRequest({ mode: 'champions', wins: 8, ended: 'dynasty' })).toEqual({
      intent: 'champions_run_end',
      meta: { mode: 'champions', wins: 8, ended: 'dynasty' },
    });
  });

  it('uses a separate intent for Shuffle', () => {
    expect(npsRequest({ mode: 'shuffle', wins: 2, ended: 'quit' }).intent).toBe('shuffle_run_end');
  });
});

describe('askAfterRun', () => {
  const run = { mode: 'champions', wins: 3, ended: 'loss' } as const;

  it('does nothing when the widget is not loaded', () => {
    expect(() => askAfterRun(run, undefined)).not.toThrow();
    expect(() => askAfterRun(run, {})).not.toThrow();
  });

  it('shows the survey once with the request', () => {
    const show = vi.fn();
    askAfterRun(run, { BeaconNPS: { show, hide: vi.fn(), setContext: vi.fn() } });
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(npsRequest(run));
  });

  it('never throws when the widget does', () => {
    const show = vi.fn(() => {
      throw new Error('widget broke');
    });
    expect(() => askAfterRun(run, { BeaconNPS: { show, hide: vi.fn(), setContext: vi.fn() } })).not.toThrow();
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run lib/nps`
Expected: FAIL, cannot resolve `../askNps`.

- [ ] **Step 4: Implement** `web/lib/nps/askNps.ts`:

```ts
import type { Mode } from '@/lib/play/types';

export type RunEnding = 'loss' | 'dynasty' | 'quit';

export interface EndedRun {
  mode: Mode;
  wins: number;
  ended: RunEnding;
}

/** The intent and tags sent with an answer (spec: "What each answer is tagged with"). */
export function npsRequest(run: EndedRun) {
  return {
    intent: `${run.mode}_run_end`,
    meta: { mode: run.mode, wins: run.wins, ended: run.ended },
  };
}

type Host = { BeaconNPS?: BeaconNPSApi } | undefined;

/** Asks the NPS question if the widget is loaded. Never throws: a survey must not break the game. */
export function askAfterRun(run: EndedRun, host: Host = typeof window === 'undefined' ? undefined : window): void {
  try {
    host?.BeaconNPS?.show(npsRequest(run));
  } catch {
    // The widget failed; the game carries on.
  }
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/nps && npx tsc --noEmit && npm run lint`
Expected: 5 tests pass; tsc and lint clean.

- [ ] **Step 6: Commit**

```bash
git add types/beacon-nps.d.ts lib/nps
git commit -m "Add NPS helper" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Load the widget

**Files:**
- Modify: `web/app/layout.tsx`, `web/.env.example`

- [ ] **Step 1:** In `web/app/layout.tsx`, add `import Script from 'next/script';` with the other imports, and below the `pixel` font constant:

```tsx
// NPS widget from the Beacon NPS service. Both variables must be set at build time to enable it.
const npsSrc = process.env.NEXT_PUBLIC_NPS_SRC;
const npsSurvey = process.env.NEXT_PUBLIC_NPS_SURVEY;
```

Then inside `<body>`, after the `<footer>`:

```tsx
        {npsSrc && npsSurvey && (
          <Script src={npsSrc} data-survey={npsSurvey} data-auto="false" strategy="lazyOnload" />
        )}
```

- [ ] **Step 2:** Append to `web/.env.example`:

```
# Optional: NPS survey from the Beacon NPS service. Leave unset to turn it off.
# NEXT_PUBLIC_NPS_SRC=https://nps-production-3724.up.railway.app/widget.js
# NEXT_PUBLIC_NPS_SURVEY=playdynasty
```

- [ ] **Step 3:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass. If the build is checked later with the variables unset, the page HTML must contain no `widget.js` script.

- [ ] **Step 4: Commit**

```bash
git add app/layout.tsx .env.example
git commit -m "Load the NPS widget when configured" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Ask when a run ends

**Files:**
- Modify: `web/app/play/game/[id]/GameClient.tsx`, `web/app/play/page.tsx`

- [ ] **Step 1: Game screen.** In `GameClient.tsx` add `import { askAfterRun } from '@/lib/nps/askNps';` and `useRef` to the `react` import. Hooks must stay above the `if (!view) return ...` early return, so place this right after the existing `const animating = Boolean(drive);` line:

```tsx
  // NPS: ask once, about 1.5 s after the end banner of a run that ended on this screen.
  const asked = useRef(false);
  const runEnding = view && !animating && view.status === 'done' ? view.run.status : 'active';
  useEffect(() => {
    if (!view || asked.current || (runEnding !== 'won' && runEnding !== 'lost')) return;
    asked.current = true;
    const run = { mode: view.mode, wins: view.run.wins, ended: runEnding === 'won' ? 'dynasty' : 'loss' } as const;
    const id = setTimeout(() => askAfterRun(run), 1500);
    return () => clearTimeout(id);
  }, [runEnding, view]);
```

Note: if the effect's cleanup runs before the timeout fires (for example `view` changes), `asked.current` is already true, so the question is skipped rather than asked twice. That is acceptable: it is a survey, and the widget can ask on a later run.

- [ ] **Step 2: Play hub.** In `web/app/play/page.tsx` add `import { askAfterRun } from '@/lib/nps/askNps';` and change the END RUN action to:

```tsx
                  onClick={() => act(async () => {
                    await fetchJson<RunView>(`/api/runs/${run.id}/abandon`, json('POST'));
                    askAfterRun({ mode: run.mode, wins: run.wins, ended: 'quit' });
                    setRun(null);
                  })}
```

- [ ] **Step 3:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass. If the `react-hooks` lint rules object to the ref or the effect, fix it without changing behavior and report it.

- [ ] **Step 4: Commit**

```bash
git add "app/play/game/[id]/GameClient.tsx" app/play/page.tsx
git commit -m "Ask the NPS question when a run ends" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Browser check and pull request

- [ ] **Step 1: Without the variables:** start the dev server (`DATABASE_URL=... npx next dev -p 3011`), load `/play`, and confirm the page has no `widget.js` script and no console errors.
- [ ] **Step 2: With the variables** (only after the user has created the `playdynasty` survey in the NPS admin with allowed origin `http://localhost:3011`): restart the dev server with `NEXT_PUBLIC_NPS_SRC=https://nps-production-3724.up.railway.app/widget.js NEXT_PUBLIC_NPS_SURVEY=playdynasty`. Start a run, press END RUN, and confirm the survey appears. Submit a test answer and confirm in the NPS admin that it arrived with intent `champions_run_end` (or `shuffle_run_end`) and meta `ended: quit`. Lose or finish a run on the game screen and confirm the survey appears about 1.5 s after the banner (clear the widget's `bnps:*` localStorage keys between checks, since it remembers answers for 30 days). Take screenshots.
- [ ] **Step 3:** Stop the dev server. Run `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`.
- [ ] **Step 4:** Push `nps-widget` and `gh pr create --base main --title "PlayDynasty: NPS survey when a run ends"` with a summary, the setup steps for the NPS admin and Railway variables, and a test plan.
