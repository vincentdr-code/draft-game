# PlayDynasty (web)

An all-time football draft browser game. Draft a team of legends under a moving salary cap, then play interactive games against real champion teams (Champions Gauntlet) or other players' teams (Shuffle). Fan-made; not affiliated with the NFL.

## Engine

The game logic lives in `lib/engine` and has no UI dependencies. Import everything from `lib/engine` (its `index.ts`).

- Loop: create a `Game`, then repeat `pending()` (what the game needs next: a call or a clutch moment), `apply(decision)`, until `pending()` returns nothing, then read `result()`.
- `simulate` replays a game from a seed plus an ordered list of decisions.
- `autoPlay` plays a whole game with a policy (bots, balance testing).

## Commands

- `npm run dev` - start the dev server
- `npm test` - run the test suite
- `npm run lint` - lint
- `npm run balance` - run the balance simulation
- `npm run build` - production build

## Deploying to Railway

1. Create a Railway project and add the Postgres plugin.
2. Web service: the same repo, root directory = repo root, config file `railway.json`. It builds `web/Dockerfile` (the repo root is the build context so the image can copy `data/out`).
3. Market service (weekly price update): the same repo, config file path `web/railway.market.json`. It runs `npm run market:update` on a Monday cron.
4. Variables, on both services unless noted:
   - `DATABASE_URL` (a reference to the Postgres plugin)
   - `RATE_LIMIT_SALT` (a long random string)
   - `NEXT_PUBLIC_SITE_URL` (the public address, web service)
   - `NEXT_PUBLIC_NPS_SRC` (the NPS widget script URL, web service)
   - `NEXT_PUBLIC_NPS_SURVEY` (`playdynasty`, web service)
   - Optional: `DB_POOL_MAX` (default 5), `SEED_DATA_DIR` (default `../data/out`)
5. Migrate and seed run before each deploy (`preDeployCommand`).

The `NEXT_PUBLIC_*` variables are baked into the client bundle at build time, so changing them needs a redeploy.
