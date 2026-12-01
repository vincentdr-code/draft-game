# PlayDynasty NPS — Design

Date: 2026-11-30. Status: approved in chat.

## Goal

Ask players the Net Promoter Score question ("How likely are you to recommend PlayDynasty to a friend?") once a run ends, and collect the answers in the NPS service that already runs for Beacon (`vincentdr-code/beacon-project`, folder `nps/`). PlayDynasty does not store answers itself.

## How it works

- PlayDynasty loads the NPS service's `widget.js` in the root layout with `next/script`, with `data-survey` set and `data-auto="false"`, so it never shows on its own.
- Two public environment variables turn it on: `NEXT_PUBLIC_NPS_SRC` (the widget URL, for example `https://nps-production-3724.up.railway.app/widget.js`) and `NEXT_PUBLIC_NPS_SURVEY` (`playdynasty`). If either is missing, the script is not rendered, so local development and tests are unaffected. They are read at build time.
- When a run ends, the page calls `window.BeaconNPS.show({ intent, meta })`.
- The widget's own limits apply: a player who answered is not asked again for 30 days, and one who dismissed it is not asked for 7 days. The widget creates its own anonymous respondent id; PlayDynasty sends no display name or player id.

## When it asks

| Where | When | `ended` |
|---|---|---|
| Game screen | The final game of a run is shown and the run is no longer active: a loss, or `DYNASTY!` after the 8th Gauntlet win. Asked about 1.5 seconds after the end banner appears, so the result is seen first. | `loss` or `dynasty` |
| Play hub | The player presses END RUN and the server confirms it. | `quit` |

It never asks during a game, and asks at most once per page view.

## What each answer is tagged with

- `intent`: `champions_run_end` or `shuffle_run_end`, so the NPS dashboard can compare the two modes.
- `meta`: `{ mode, wins, ended }`, with `mode` = `champions` or `shuffle`, `wins` = the run's win count and `ended` = `loss`, `dynasty` or `quit`.

## Code

- `web/types/beacon-nps.d.ts`: the `window.BeaconNPS` type, copied from Beacon.
- `web/lib/nps/askNps.ts`: `askAfterRun({ mode, wins, ended })` builds the intent and meta and calls `window.BeaconNPS?.show(...)`. It does nothing when the widget is absent and never throws. A pure `npsRequest()` builds the arguments so it can be unit-tested.
- `web/app/layout.tsx`: renders the `<Script>` when both variables are set.
- `web/app/play/game/[id]/GameClient.tsx` and `web/app/play/page.tsx`: call `askAfterRun` at the moments above.

## Setup outside this repo

The user creates the `playdynasty` survey in the NPS service's `/admin`, with allowed origins `http://localhost:3011` now and the Railway URL when PlayDynasty is deployed (Plan 5). Seed and test data stay fictional.

## Testing

- Unit tests for `npsRequest` (intent per mode, meta fields) and `askAfterRun` (no-op and no throw without the widget; calls `show` once with it).
- Browser check against the live NPS service once the survey exists: finish or end a run and see the widget appear, then see the answer in the NPS admin with its intent.

## Later (Plan 5)

When PlayDynasty adds security headers, its Content-Security-Policy must allow the NPS host in `script-src` and `frame-src`.
