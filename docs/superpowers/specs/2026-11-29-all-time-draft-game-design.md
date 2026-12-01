# PlayDynasty: Design

Date: 2026-11-29 (updated after Plan 1)
Status: approved; Plan 1 (skeleton and engine) built
Name: PlayDynasty (repository: draft-game)

## 1. Summary

A browser game where players draft an all-time football team of real player-seasons (1999 to 2025) under a salary cap whose prices move every week, then play interactive, arcade-style games against real Super Bowl champion teams in the Champions Gauntlet, or against other players' drafted teams in Shuffle mode. Each run produces a shareable retro newspaper recap.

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
| Menus and screens | Next.js (App Router), React | Home, draft, mode select (Champions Gauntlet, Shuffle), leaderboards, market, recap pages, About |
| Game screen | Phaser 3, mounted inside one React page | Pixel field, ball movement, play-by-play text, call cards, timing meter, coach power button, scoreboard |
| Game engine | Plain TypeScript package (`lib/engine`), no browser or server dependencies | Seeded, deterministic simulation. Runs on the server, which resolves each possession; the browser only animates results and never holds the seed. Stored seeds and decisions let any game be replayed for audits and recaps |
| Server routes | Next.js route handlers | Start draft, make pick, reroll, save team, get next opponent, submit game, leaderboard, recap data |
| Weekly market job | Railway cron service running a Node script | Reprices all cards every Monday |
| Data build | Python script (`data/`), run offline | nflverse data to cards, ratings, tiers, prices, schemes, loaded into Postgres |

Repository layout: `web/` holds the Next.js app (engine in `web/lib/engine`), `data/` holds the Python data build. Each is its own Railway service folder, as in the Beacon repo.

Boundaries:

- React and Phaser talk only through a small bridge: React sends each decision to the server, receives that possession's result and the next prompt, and passes them to the Phaser scene to animate. Phaser never calls the server directly.
- The engine knows nothing about modes. Its contract is `simulate(teamA, teamB, seed, inputs) -> GameResult`. Modes only choose opponents and order.
- If Phaser proves unnecessary, the game screen can be rewritten in React without touching the engine or the server.

## 4. Cards and ratings

### Card types

| Slot | Card is | Example |
|---|---|---|
| QB, RB, WR, TE | One player's regular season | T. Brady, New England 2007 |
| OL | One team's offensive line for a season | Dallas '14 OL |
| D/ST | One team's defense and special teams for a season | Baltimore '00 D/ST |
| Coach | One head coach's season, carrying a scheme | B. Billick, Baltimore 2000 |

Teams are always shown as city (or region) and year, never nickname or logo. Los Angeles and New York teams add their conference to tell them apart (for example "New York (NFC) 2007").

### Eligibility (regular season only)

- QB: 300 or more pass attempts.
- RB: 150 or more carries.
- WR and TE: 40 or more receptions. (nflverse targets are missing for most receivers in 2003–2008, so receiver cards never use targets.)
- OL, D/ST, Coach: every team-season (coach with the most games that season for that team).

### Rating

- Each card gets a 40 to 99 rating, computed against the same season's eligible pool at that position, so eras compare fairly.
- Players: a weighted z-score of the position's key measures within the season (QB: EPA per dropback, yards per attempt, TD rate, INT rate; RB: rushing EPA per carry, yards, total TDs; WR/TE: receiving yards, receiving TDs, receptions, yards per reception). Weights live in `data/playdynasty_data/players.py`.
- OL: sack rate allowed (lower is better), rushing EPA per carry, yards per carry.
- D/ST: points allowed per game (lower is better), EPA allowed per play (lower is better), takeaways per game, sacks per game, special-teams touchdowns per game.
- Coach: win percentage and point differential per game, counted only from the games that coach coached (the coach-season belongs to whoever coached the most games). The coach's stat line shows that same record. Coach cards are draftable only when the coach coached 9 or more games that season.
- The combined score is standardized per season and mapped to 70 + 9 × z, clamped to 40–99. Stats are nflverse play-by-play totals and can differ slightly from official stats.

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

Each coach-season gets one scheme from the team's tendencies that season. Within each season: points allowed per game in the top 6 and points scored per game outside the top 10 is Defensive; otherwise a pass rate at least 0.75 standard deviations above the season mean is Air Raid, at least 0.75 below is Ground & Pound, and anything else is Balanced. (1999–2025: 431 Balanced, 184 Air Raid, 157 Ground & Pound, 89 Defensive.)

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
- Prices are those of the market week the draft started in. Each option's price is locked when it is dealt.
- How it is implemented:
  - Each draft stores a random seed. The slot order and every deal come from it, so a draft can be reproduced.
  - Each dealt option's price is stored with the draft when it is dealt.
  - The cheapest draftable price of every slot is captured when the draft starts. Each round's budget (the most the pick may cost) is the cap left minus those cheapest prices for the remaining slots, so a draft can always be finished even if the market moves mid-draft.
  - The C-tier option is drawn from C cards within the budget. If none qualifies (only possible after a mid-draft price rise), the cheapest C card is offered at the budget.
  - A tier with no draftable cards for the slot is skipped.
  - A player has at most one active draft (enforced by the database). Starting a draft resumes it.

## 6. The salary market

- A market week starts Monday 06:00 America/New_York and is keyed by that Monday's date. The job (`npm run market:update`) runs each Monday after 06:00.
- For each card: offers and picks over the past week. An offer counts only when the player could afford the card. Expected pick rate is 25% (one of 4 options).
- New price moves toward `base × (1 + 2 × (pickRate − 0.25))`.
- Limits: at most $3 change per week, never outside `[ceil(0.8 × base), floor(1.2 × base)]`, never below $1. Cards with fewer than 20 offers in the week do not move.
- The job writes a price row only when a price changes. A card's current price is its latest row at or before the week, otherwise its base price. Rerunning the job in the same week gives the same result. If a week is skipped, prices carry forward.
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

1. Every possession, a call with a 5-second timer (default call if the timer runs out). The browser enforces the 5-second timer; the server applies the default decision to a prompt left unanswered for 120 seconds (for disconnects):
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

### Game screen (built in Plan 4b)

- Call cards and the timing meter are React elements over the Phaser field, not drawn inside Phaser, so they work with keyboard and screen readers. Phaser only draws the field and the ball.
- A clutch moment is two steps: choose the option (for example Go for the ball or Play it safe), then the needle starts and one TAP button stops it. The tap time is measured from when the needle starts.
- If the field cannot load, the game stays playable from the play text.
- With reduced motion on, drives are shown as text without field animation. The needle still moves, because it is the game.

### Determinism and server-resolved play

- The engine uses a seeded random generator. The same teams, seed and inputs always produce the same result. Server games use ChaCha20 (a cryptographic generator) keyed by a fresh 256-bit random seed per game, so nothing a player sees can be used to recover the seed. Simulations and balance runs use a fast numeric-seed generator.
- Inputs recorded per game: an ordered list of decisions, one per prompt the game issued. A call decision is `{ kind: 'call', call, power }` (power is a boolean, so coach power use rides on the call); a clutch decision is `{ kind: 'clutch', option, tapMs (120 to 5000, or null for no tap) }`. A decision's position in the list identifies its possession or clutch moment. The server checks that each decision answers the current prompt.
- The opponent's calls come from a simple computer policy driven by the same seed.
- The server holds the seed and the live `Game`. The browser sends one decision at a time; the server applies it and returns that possession's result plus the next prompt. Because the browser never knows the seed, it cannot try calls offline to find the best one.
- For clutch moments the browser reports only the tap time. The needle sweeps up and down once every 1.6 seconds, or 1.1 seconds when late and close, starting at a phase drawn from the seed (rounded to 1/1000; zone centers likewise). The server works out where the needle was from the tap time, so a client cannot report a needle position directly. The server rejects a tap more than 500 ms longer than the time since it issued the prompt.
- Known limit: the browser has to know the needle's speed, phase and zones to draw it, so a script can compute a perfect tap and wait that long. Accepted for a casual leaderboard; if the leaderboard ever carries stakes, add server-side checks such as tap-timing statistics.
- Each game stores its seed, both team snapshots, the decision list, the engine version and the result. Finished games are shown from the stored result. Any game can be replayed exactly with `simulate` (which accepts the stored hex seed) for audits and disputes. An unfinished game made by an older engine version cannot be continued; the player can end the run.

## 8. Game modes

A finished draft becomes a saved team: 7 cards and the prices paid. The player then picks a mode. Opponents are always shown by name on the scoreboard and in the play-by-play (for example "BALTIMORE '00"), never as a generic "rival".

### Champions Gauntlet (main mode, first version)

- Opponents are the real Super Bowl champion teams from the 1999 to 2025 seasons (27 teams), each built from its own season: the QB with the most starts including the playoffs (so the 2000 Ravens get Trent Dilfer), the RB with the most carries, and the WR and TE with the most receptions, plus that season's OL unit, D/ST unit and head coach. Champion roster cards are exempt from the draft eligibility minimums and are rated the same way as all other cards.
- A run is 8 games in rising difficulty: 7 champions drawn at random for the run and ordered from weakest to strongest by team rating, then the strongest champion of all as the final game.
- The run ends at the first loss. Score is the number of wins. Winning all 8 earns the DYNASTY title on the recap and leaderboard.
- Works from day one with no other players, so it needs no bot teams.
- Leaderboards: weekly (resets Monday with the market) and all-time, ranked by wins, then by point differential.

### Shuffle (second mode, first version)

- Opponents are other players' saved teams, shown by the drafter's display name (for example "MIKE'S DYNASTY").
- Run: play one opponent at a time until the first loss. Score is the number of wins.
- Matchmaking: saved teams from completed runs are grouped into strength bands by team rating. Each win moves the player up one band. A player's own teams are never chosen.
- Cold start: when a band has fewer than 20 saved teams, it is filled with bot teams drafted by the same draft code. Bot teams are labeled as bots.
- Separate weekly and all-time leaderboards.
- Bands by wins so far: 0 wins plays teams rated below 65; n wins (1 to 7) plays `[62 + 3n, 65 + 3n)`; 8 or more plays 86 and up. A band with k saved teams (k under 20) uses a saved team with probability k / 20, otherwise a bot. Bots are drafted on demand under the same $110 cap, as close to the band's middle as possible, and are not stored. The opponent for each game is derived from the run's seed and fixed when the game is created.

### Runs in every mode

- A player has at most one active run (enforced by the database). Starting a run while one is active returns the active run.
- A champions run's 8 opponents are fixed when it starts.
- Ending a run keeps its wins. If a game is in progress, it counts as a forfeit: a loss with the current score, and the run's point differential drops by the current margin or 21 points, whichever is worse.
- Leaderboards show each player's best ended run: most wins, then point differential, then earliest. The weekly board uses the market week in which the run ended.
- Display names: 2 to 16 letters, numbers, spaces, dots, dashes or underscores, with a profanity and slur filter that still allows real names like Dick Butkus, Dickerson and Cassel.

### Season (later)

- A schedule of 10 games plus a playoff bracket against champions or saved teams, using the same engine and saved teams. Nothing in this design blocks it.

Unlimited drafts and runs in every mode.

## 9. Recaps and sharing

- After each run, a recap page at `/r/<id>` styled as a newspaper front page in the arcade look: pixel masthead, a generated headline from the run's best performer and record (for example "FAULK '00 RUNS WILD AS DYNASTY GOES 9-0"), the 7 cards, a short box score of the final game, and the leaderboard rank.
- A preview image generated with Next.js `ImageResponse` so the link shows a picture when pasted into messaging apps and social sites.
- A share button that copies a short text summary (record, best player, link).

Built in Plan 5a:

- A recap exists only for an ended run (won, lost or abandoned). An active or unknown run shows the 404 page (served with status 200 and `noindex`, because the page is streamed).
- Recaps are public to anyone with the link and show the player's display name (or ANONYMOUS), never their id. They are rendered per request, not prerendered.
- Record = games won - games lost, counting a forfeited game as a loss.
- Best performer: the human side's touchdown drives credit the QB for AIR calls and the RB for FEED and BLEED calls; more touchdowns wins, ties and no touchdowns go to the QB.
- Rank = 1 + the number of other players whose best ended run in the same mode beats this run (more wins, then better point differential, then ended earlier), matching the all-time leaderboard when this run is the player's best.
- SHARE opens the device's share sheet where there is one (phones, and desktop Chrome on Windows), and otherwise copies the text.

## 10. Data

### Build (Python, offline)

1. Download four nflverse tables for 1999 to 2025 (season player stats, season team stats, weekly team stats, schedules) into `data/raw/` as parquet. The snapshot used is committed so the output can be rebuilt exactly; `data/README.md` says how to refresh it.
2. Apply eligibility rules.
3. Compute ratings per season and position, then tiers and base prices.
4. Assign coach schemes.
5. Build the 27 champion rosters (see section 8) and label each with its title, for example "Super Bowl XXXV champions".
6. Attach display data: city or region label, year, approximate neon team colors, stat line.
7. Write `data/out/cards.json` (about 6,400 cards, 2.4 MB) and `data/out/champions.json`, both committed to the repo, plus `cards.fixture.json` and `champions.fixture.json` (about 200 cards from 2000 and 2007 with those seasons' champions) for tests. Plan 3 loads the JSON into Postgres. The build fails loudly on a missing team unit, a missing champion card or a duplicate id.

Run once at launch and once a year after each season. nflverse data is credited on the About page as its license requires.

### Database tables

| Table | Holds |
|---|---|
| `players` | anonymous ID, display name, created at |
| `cards` | id, slot, name, full name, season, team code (internal key only, never displayed: it is today's franchise code even for old seasons), city label, rating, tier, base price, colors, stat line, draftable (false for champion-roster cards below the eligibility minimums), scheme (coach only). Display names can repeat, so always key on id and show the city label |
| `market_prices` | card id, week, price |
| `card_stats` | card id, week, offers, picks |
| `drafts` | id, player, market week, seed, slot order, round, cap left, budget, cheapest price per slot at start, reroll used, dealt options with locked prices, picks, status (one active per player) |
| `champions` | id, season, team code, city label, name, title label, 7 card ids, team rating (the average of offense and defense strength computed exactly as the engine does, including scheme bonuses and the coach adjustment) |
| `teams` | id, player (or bot), draft, 7 card ids, prices paid, team rating (engine strength, same scale as champions) |
| `runs` | id, player, team, mode (champions or shuffle), seed, champion schedule, wins, point differential, status (active, won, lost, abandoned), market week ended, started at, ended at |
| `games` | id, run, number, opponent snapshot, your team snapshot, seed (server only, 256-bit hex), decisions, engine version, status, result, time the current prompt was issued |
| `recaps` | id, run, headline, payload for the page and image |

## 11. Error handling

- Invalid decision: the server rejects it with a short message and the game stays at the current prompt.
- Connection drop during a game: the server keeps the live game; the browser reconnects and resumes at the current prompt. A prompt left unanswered past its timer takes the default call.
- Connection drop during a draft: the draft resumes from server state.
- Phaser errors: a React error boundary around the game screen shows a retry screen.
- Display names: length limits and a profanity filter.
- Rate limits (built in Plan 5b): counted per hour, separately per player cookie and per IP, and both must stay under. Per cookie / per IP: new draft 20 / 40, draft pick or reroll 300 / 600, new run 20 / 40, new game 100 / 200, decision 2000 / 4000, name change 10 / 30. Over the limit a route returns HTTP 429 "Slow down! Try again in a few minutes." The client IP is `x-real-ip` (set by Railway's edge), else the last `x-forwarded-for` entry, else `local`, and it is stored only as a salted SHA-256 hash (`RATE_LIMIT_SALT`). Rate-limit rows older than a day are deleted by the Monday market job.
- Security headers (Plan 5b): the Content-Security-Policy allows scripts and frames only from the site itself and the NPS host. `'unsafe-inline'` stays for scripts and styles because Next.js inlines its bootstrap scripts; `'unsafe-eval'` and `ws:` are allowed only in development.
- Deploy (Plan 5b): migrate and seed run before every deploy and are safe to repeat. The market job runs at 11:10 UTC on Mondays, after 06:00 New York time in both standard and daylight time. Live since 2026-11-30 at https://web-production-8b7b534f.up.railway.app (Railway project `playdynasty`: `web`, `market`, Postgres). Railway deprecated `railway.json`, and new services ignore it, so the service settings are applied through the Railway API; `web/README.md` lists them.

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
- "NFL" and "Super Bowl" are not used in the game's name (PlayDynasty), logo or mode names.
- "Super Bowl" appears only as a factual description of a real team's season (for example "Baltimore '00, Super Bowl XXXV champions"), the same way 2mindrills.com uses it in its drive histories. The footer notice names it: "NFL, Super Bowl, team names and player names are trademarks or property of their respective owners and are used only to identify real teams and seasons."
- No ads, payments or other monetization until a lawyer has reviewed player and coach name use, team references, colors and "Super Bowl" references.

## 14. Open items to settle during planning

- Whether schemes should feel more distinct: in balance runs every scheme wins 50–51% against Balanced at equal ratings.
- Champions Gauntlet run length (proposed: 8 games) and whether the final game is always the strongest champion.
- Domain and social handles for PlayDynasty.
- Launch checklist for Plan 5, from the Plan 3 review (all done in Plan 5b, see `docs/superpowers/plans/2026-11-30-plan-5b-launch.md`):
  - [x] Migrate, seed and market scripts must run in production: move `tsx` to dependencies or compile the scripts.
  - [x] Seed from a job that can see `data/out/` (it lives outside `web/`).
  - [x] Schedule the market job at or after 11:05 UTC on Mondays, so it always runs after 06:00 New York time.
  - [x] Make the database pool size an environment variable.
  - [x] Add rate limiting so scripts can't flood drafts and skew market stats.
- Exact rating weights per position, tuned during the data build.
- Market constant `k`, tuned during balance testing.
