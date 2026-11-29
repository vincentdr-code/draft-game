# All-Time Draft Game: Design

Date: 2026-11-29
Status: approved in brainstorming, awaiting spec review
Working title: draft-game

## 1. Summary

A browser game where players draft an all-time football team of real player-seasons (1999 to 2025) under a salary cap whose prices move every week, then play interactive, arcade-style games against other players' saved teams in a Gauntlet. Each run produces a shareable retro newspaper recap.

The game is a general-manager game, not a play-calling game. That separates it from 2mindrills.com, which is a daily play-calling game with a draft side mode.

### Goals

- Fun in 3 to 8 minutes per run, with a reason to start another run.
- Growth through sharing: recap links with preview images, weekly leaderboards, a market that changes every week.
- Fair across eras: a 2004 season and a 2023 season are rated against their own years.

### Not in the first version

- Season mode (10 games plus playoffs). It is designed for (see section 8) and is built after review of the first version.
- Accounts and sign-in. Players get an anonymous ID stored in the browser and a display name.
- Friend leagues, live draft nights, blind draft mode, chemistry bonuses between same-team players.
- Ads, payments, or anything else that makes money (see section 11).
- Seasons before 1999.

## 2. Look and feel

- Arcade pixel style: pixel font (Press Start 2P or similar), CRT scanlines, neon on near-black.
- Each card uses its team's colors pushed into a neon palette (approximate, never exact team colors), with three CSS variables per card: primary, secondary, accent.
- A tier badge on every card: S (gold, blinking), A (pink), B (blue), C (green).
- Players and units are drawn as generic pixel silhouettes. No photos, logos, helmets or uniforms.
- Mockups from brainstorming: `.superpowers/brainstorm/` (local only, git-ignored).

## 3. Architecture

One Next.js app on Railway with one Postgres database.

| Piece | Built with | Responsibility |
|---|---|---|
| Menus and screens | Next.js (App Router), React | Home, draft, Gauntlet hub, leaderboard, market, recap pages, About |
| Game screen | Phaser 3, mounted inside one React page | Pixel field, ball movement, play-by-play text, call cards, timing meter, coach power button, scoreboard |
| Game engine | Plain TypeScript package (`lib/engine`), no browser or server dependencies | Seeded, deterministic simulation. Used by Phaser for display and by the server for replay checks |
| Server routes | Next.js route handlers | Start draft, make pick, reroll, save team, get next opponent, submit game, leaderboard, recap data |
| Weekly market job | Railway cron service running a Node script | Reprices all cards every Monday |
| Data build | Python script (`data/`), run offline | nflverse data to cards, ratings, tiers, prices, schemes, loaded into Postgres |

Repository layout: `web/` holds the Next.js app (engine in `web/lib/engine`), `data/` holds the Python data build. Each is its own Railway service folder, as in the Beacon repo.

Boundaries:

- React and Phaser talk only through a small bridge: React passes `{ teamA, teamB, seed }` into the Phaser scene and receives `{ inputs, result }` back by event. Phaser never calls the server.
- The engine knows nothing about modes. Its contract is `simulate(teamA, teamB, seed, inputs) -> GameResult`. Modes only choose opponents and order.
- If Phaser proves unnecessary, the game screen can be rewritten in React without touching the engine or the server.

## 4. Cards and ratings

### Card types

| Slot | Card is | Example |
|---|---|---|
| QB, RB, WR, TE | One player's regular season | T. Brady, New England 2007 |
| OL | One team's offensive line for a season | Dallas 2014 OL |
| D/ST | One team's defense and special teams for a season | Baltimore 2000 D/ST |
| Coach | One head coach's season, carrying a scheme | B. Billick, Baltimore 2000 |

Teams are always shown as city (or region) and year, never nickname or logo. Los Angeles and New York teams add their conference to tell them apart (for example "New York (NFC) 2007").

### Eligibility (regular season only)

- QB: 300 or more pass attempts.
- RB: 150 or more carries.
- WR and TE: 60 or more targets.
- OL, D/ST, Coach: every team-season (coach with the most games that season for that team).

### Rating

- Each card gets a 40 to 99 rating, computed against the same season's eligible pool at that position, so eras compare fairly.
- Players: a weighted z-score of the position's key measures within the season (QB: EPA per dropback, yards per attempt, TD rate, INT rate; RB: rushing EPA per carry, yards, total TDs; WR/TE: yards per target, receiving yards, receiving TDs, receiving EPA per target). Exact weights are set and tuned in the data build.
- OL: sack rate allowed, rushing EPA, pressure-related measures where available.
- D/ST: points allowed, EPA allowed per play, takeaways, plus a small special-teams component.
- Coach: win percentage and point differential relative to the season.
- The z-score maps to 40 to 99 with the same mapping for every position.

### Tiers and base prices

Tiers are fixed by rating percentile within the slot across all seasons.

| Tier | Percentile | Player and unit price | Coach price |
|---|---|---|---|
| S | top 3% | $28 to $35 | $20 to $25 |
| A | next 12% | $18 to $24 | $14 to $18 |
| B | next 35% | $11 to $16 | $9 to $12 |
| C | remaining 50% | $5 to $9 | $4 to $7 |

Base price is set linearly within the tier band by rating.

### Coach schemes and powers

Each coach-season gets one scheme from the team's tendencies that season (pass rate over expected, defensive rank).

| Scheme | Bonus | Power (once per game) |
|---|---|---|
| Air Raid | QB and WR +5 | Hail Mary: wider green zone on one throw |
| Ground & Pound | RB and OL +5 | Lockdown: opponent's next drive can score at most a field goal |
| Balanced | +2 to every slot | Timeout: one possession uses half its usual clock |
| Defensive | D/ST +5 | Takeaway: forced-turnover chance on one opponent drive |

## 5. The draft

- Cap: $110. Slots: QB, RB, WR, TE, OL, D/ST, Coach.
- Slots come up in a random order per draft. Remaining slots are always shown.
- Each round offers 4 cards for that slot, one from each tier, drawn at random from the eligible pool.
- Affordability rule: a card is disabled if, after buying it, the remaining cap would be less than the sum of the cheapest possible C-tier price for each remaining slot. The server deals options so that at least one option in every round is affordable.
- A card shows name, city and year, team colors, the season's stat line, tier and current price. The rating is hidden until the card is picked.
- One reroll per draft: replaces the current round's 4 options.
- Unspent cap is lost.
- Drafts are server-side state, so a refresh or dropped connection resumes the draft where it was.
- Prices used are the market prices at draft start, locked for the whole draft.

## 6. The salary market

- Runs every Monday at 06:00 US Eastern.
- For each card: offers and picks over the past week. Expected pick rate is 25% (one of 4 options).
- New price moves toward `base * (1 + k * (pickRate - 0.25))`, with k tuned in testing.
- Limits: at most $3 change per week, and never more than 20% away from base price. Cards with fewer than 20 offers in the week do not move.
- Tiers never change; only prices move.
- The market page shows the week's 10 biggest risers and fallers per slot.

## 7. Games

### Structure

- 4 quarters with a game clock. About 11 possessions per team, alternating. A game takes 2 to 3 minutes in real time.
- Each possession ends in one of: touchdown, field goal, punt, or turnover.
- Outcome odds come from offense strength against defense strength.
  - Offense strength: QB 35%, OL 20%, WR 20%, RB 15%, TE 10%, plus scheme bonus.
  - Defense strength: D/ST rating plus scheme bonus.
  - Coach rating adds (rating - 70) / 10 to both offense and defense strength, so a better coach-season is worth its price.
- A possession cut short by the end of a half still counts its result; there is no separate "end of half" outcome. A half with under 30 seconds left ends without another possession.
- Overtime: each team gets one possession, then the next score wins. If 12 overtime possessions pass with the score still level, a seeded coin flip decides the winner (the score stays level; recaps show it as won on a tiebreak).

### Player interaction

1. Every possession, a call with a 5-second timer (default call if the timer runs out):
   - Offense: Feed [RB name] (steady, fewer turnovers), Air it out (more TDs and more interceptions), Bleed clock (uses more clock, lower risk).
   - Defense: Blitz (more sacks and takeaways, gives up more big plays), Cover (fewer big plays), Base (balanced).
2. Each possession is shown as 3 to 6 short plays on the pixel field, with ball movement and play-by-play text using the drafted players' names. Plays are generated to fit the possession's result.
3. Clutch moments, at most 3 per game. Triggers: last 2:00 of the 4th quarter or overtime with the score within 8, 4th-and-short in the opponent's half, a goal-line stand. The player picks from 2 or 3 options, then taps a timing meter:
   - Green zone width scales with the rating of the player involved (offense: QB for the Aggressive option, RB for the Conservative option; defense: D/ST for both).
   - Needle speed rises with pressure (time left, score).
   - Green is the best outcome, yellow is neutral, miss or no tap is the worst.
   - In the engine, the "4th-and-short" and "goal-line stand" triggers are represented by a 12% "big moment" chance per possession from the 2nd quarter on, alongside the late-and-close trigger.
   - Option outcomes: on offense, Aggressive is green TD / yellow punt / miss turnover, and Conservative is green FG / yellow FG / miss punt. On defense, Aggressive is the gamble (green takeaway, otherwise touchdown allowed), and Conservative is green stop / yellow FG allowed / miss touchdown allowed.
4. Coach power: one button, usable once per game at the start of a possession on the side of the ball its scheme applies to. Only one power affects a given possession.
   - Hail Mary (Air Raid) also raises touchdown odds for that possession, and its wider green zone applies only to the throw (Aggressive) option.
   - A clutch moment's result replaces the possession's rolled result, so Takeaway's odds boost does not change it; Lockdown still caps a clutch touchdown at a field goal, and Timeout still shortens the possession's clock.
5. Speed controls: 1x, 2x, and skip-to-next-decision.

### Determinism and replay checking

- The engine uses a seeded pseudo-random generator. The same teams, seed and inputs always produce the same result.
- Inputs recorded per game: an ordered list of decisions, one per prompt the game issued. A call decision is `{ kind: 'call', call, power }` (power is a boolean, so coach power use rides on the call); a clutch decision is `{ kind: 'clutch', option, meter (0 to 1 or null), tapMs (or null) }`. A decision's position in the list identifies its possession or clutch moment.
- The opponent's calls come from a simple computer policy driven by the same seed.
- On submit, the server re-runs `simulate` with the stored teams, server-issued seed and submitted inputs. The game counts only if the replayed result matches. Meter values must be within 0 to 1 and tap times must be humanly plausible (at least 120 ms).

## 8. Gauntlet (first version) and Season (later)

- A finished draft becomes a saved team: 7 cards and the prices paid.
- Run: play one opponent at a time until the first loss. Score is the number of wins.
- Matchmaking: opponents are other players' saved teams from completed runs, grouped into strength bands by team rating. Each win moves the player up one band.
- Cold start: when a band has fewer than 20 saved teams, it is filled with bot teams drafted by the same draft code using a simple greedy-with-randomness policy. Bot teams are labeled as bots.
- A player's own teams are never chosen as their opponents.
- Leaderboards: weekly (resets Monday with the market) and all-time, ranked by wins, then by point differential.
- Unlimited drafts and runs.
- Season mode later: a schedule of 10 games against saved teams plus a playoff bracket, using the same engine, saved teams and replay checking. Nothing in this design blocks it.

## 9. Recaps and sharing

- After each run, a recap page at `/r/<id>` styled as a newspaper front page in the arcade look: pixel masthead, a generated headline from the run's best performer and record (for example "FAULK '00 RUNS WILD AS DYNASTY GOES 9-0"), the 7 cards, a short box score of the final game, and the leaderboard rank.
- A preview image generated with Next.js `ImageResponse` so the link shows a picture when pasted into messaging apps and social sites.
- A share button that copies a short text summary (record, best player, link).

## 10. Data

### Build (Python, offline)

1. Download nflverse player stats, schedules (for head coaches) and play-by-play for 1999 to 2025 into `data/raw/` (git-ignored).
2. Apply eligibility rules.
3. Compute ratings per season and position, then tiers and base prices.
4. Assign coach schemes.
5. Attach display data: city or region label, year, approximate neon team colors, stat line.
6. Load into Postgres (idempotent: re-running replaces the cards table contents for the given seasons).

Run once at launch and once a year after each season. nflverse and FTN data are credited on the About page as their licenses require.

### Database tables

| Table | Holds |
|---|---|
| `players` | anonymous ID, display name, created at |
| `cards` | id, slot, name, city label, season, rating, tier, base price, colors, stat line, scheme (coach only) |
| `market_prices` | card id, week, price |
| `card_stats` | card id, week, offers, picks |
| `drafts` | id, player, slot order, current round, options dealt, reroll used, status |
| `teams` | id, player (or bot), 7 card ids, prices paid, team rating |
| `runs` | id, team, wins, status, started at, ended at |
| `games` | id, run, opponent team, seed, inputs, result, verified |
| `recaps` | id, run, headline, payload for the page and image |

## 11. Error handling

- Replay mismatch: the game does not count; the player sees a short message and can start a new run.
- Connection drop during a game: inputs are kept in the browser's local storage and re-submitted when the connection returns.
- Connection drop during a draft: the draft resumes from server state.
- Phaser errors: a React error boundary around the game screen shows a retry screen.
- Display names: length limits and a profanity filter.
- Rate limits on draft and game submission routes per anonymous ID.

## 12. Testing

- Engine: unit tests for determinism (same seed and inputs give the same result) and edge cases (overtime, clock expiry, coach powers).
- Balance: a script runs thousands of simulated games. Target: a team one tier stronger on average wins 65 to 75% against an average team; no single strategy wins over 80%.
- Draft: property tests that every dealt draft can be finished under the cap, and that the affordability rule holds.
- Market: unit tests for the pricing formula and its limits.
- Data build: tests on a small fixture of known seasons check that ratings order sensibly (Brady 2007 well above a median QB season).
- End to end: a Playwright run of draft, game, recap.

## 13. Legal guardrails

- No logos, uniforms, helmets or photos. Teams shown as city or region and year.
- Neon colors are approximations, not exact team colors.
- Real player and coach names appear only with their factual season stats.
- Disclaimer in the footer and on the About page: not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL Players Association.
- "NFL" is not used in the game's name.
- No ads, payments or other monetization until a lawyer has reviewed player and coach name use, team references and colors.

## 14. Open items to settle during planning

- Anti-cheat protocol, before the game-screen and server plan. The Plan 1 engine review found two gaps that replay checking cannot catch: a client that knows the seed can try every call offline and pick the best one, and the meter value is reported by the client rather than derived from the tap time. Options: the server resolves each possession and reveals results as the game is played (client never holds the seed), per-possession seeds derived from a server secret and revealed after each decision, or accept a casual leaderboard.
- Whether schemes should feel more distinct: in balance runs every scheme wins 50–51% against Balanced at equal ratings.
- Final game name.
- Exact rating weights per position, tuned during the data build.
- Market constant `k`, tuned during balance testing.
