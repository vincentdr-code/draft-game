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

Live: https://web-production-8b7b534f.up.railway.app (Railway project `playdynasty`).

The project has three services: `web` (the game), `market` (the Monday price update) and a Postgres database. Railway has deprecated `railway.json` config files and new services ignore them, so the build and deploy settings live on the services themselves. They are applied with the Railway API (see "Service settings" below).

### Deploy a new version

From the **repo root** (the image copies `data/out`, which lives outside `web/`):

```bash
railway up --service web --ci
railway up --service market --ci   # only when the market script or its dependencies change
```

Before each `web` deploy, Railway runs migrate and seed (both are safe to repeat).

### Variables

| Variable | Service | Value |
|---|---|---|
| `DATABASE_URL` | web, market | reference to the Postgres service, e.g. `${{Postgres-nFxU.DATABASE_URL}}` |
| `RATE_LIMIT_SALT` | web | long random string; never commit it |
| `NEXT_PUBLIC_SITE_URL` | web | the public address |
| `NEXT_PUBLIC_NPS_SRC` | web | `https://nps-production-3724.up.railway.app/widget.js` |
| `NEXT_PUBLIC_NPS_SURVEY` | web | `playdynasty` |
| `DB_POOL_MAX`, `SEED_DATA_DIR` | optional | defaults `5` and `../data/out` |

The `NEXT_PUBLIC_*` variables are baked into the client bundle at build time, so changing them needs a redeploy.

### Service settings

| Setting | `web` | `market` |
|---|---|---|
| Dockerfile path | `web/Dockerfile` | `web/Dockerfile` |
| Pre-deploy command | `sh -c "npm run db:migrate && npm run db:seed"` | none |
| Start command | image default (`npm start`) | `npm run market:update` |
| Cron schedule | none | `10 11 * * 1` (11:10 UTC Mondays, after 06:00 New York time) |
| Health check | `/`, 120 s | none |
| Restart policy | on failure, 5 retries | never |

The pre-deploy command must go through `sh -c`: Railway runs it without a shell, so a bare `&&` is passed to the first script as arguments and the seed never runs.

To set them on a new environment (`railway status` shows the environment id, `railway service list --json` the service ids):

```bash
railway api 'mutation($s: String!, $e: String!, $i: ServiceInstanceUpdateInput!) { serviceInstanceUpdate(serviceId: $s, environmentId: $e, input: $i) }'   --var s=<web service id> --var e=<environment id>   --variables '{"i":{"dockerfilePath":"web/Dockerfile","preDeployCommand":["sh -c \"npm run db:migrate && npm run db:seed\""],"healthcheckPath":"/","healthcheckTimeout":120,"restartPolicyType":"ON_FAILURE","restartPolicyMaxRetries":5}}'

railway api 'mutation($s: String!, $e: String!, $i: ServiceInstanceUpdateInput!) { serviceInstanceUpdate(serviceId: $s, environmentId: $e, input: $i) }'   --var s=<market service id> --var e=<environment id>   --variables '{"i":{"dockerfilePath":"web/Dockerfile","startCommand":"npm run market:update","cronSchedule":"10 11 * * 1","restartPolicyType":"NEVER"}}'
```

The API has no `DOCKERFILE` builder value; setting `dockerfilePath` is what makes Railway build the Dockerfile.

### NPS survey

The in-game survey is the `playdynasty` survey in the Beacon NPS service (repo `beacon-project`, folder `nps/`): Survey look = Arcade, allowed origin = the PlayDynasty address. Add the new address there if the domain changes.
