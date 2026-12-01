# Plan 5b: Launch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make PlayDynasty safe and ready to run in public, then deploy it to Railway: rate limits on the routes that create things, security headers, production scripts, a Docker image, the Monday market job, and the deploy itself (spec sections 11 and 14).

**Architecture:** Rate limits are fixed one-hour windows counted in a Postgres table, keyed per player and per hashed IP, so they work across several app instances and never store a raw IP. Security headers come from one tested function used by `next.config.ts`. The app ships as one Docker image built from the repo root, so it can reach `data/out/` for seeding; Railway runs migrate + seed before each deploy, and a second service runs the market update on a Monday cron.

**Tech Stack:** Next.js 16, Drizzle + Postgres (PGlite in tests), Vitest, Docker, Railway (CLI `railway`).

**Prerequisite:** Plan 5a merged into `main`. Work on branch `plan-5b-launch` cut from `main`. All commands run from `web/` unless a step says otherwise. Read `web/AGENTS.md` first. Do not run `npm run build` while a dev server is running. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Tasks 1-4 are code and end in a pull request. Task 5 is the deploy; the controller does it with the user after the pull request merges, because it needs the user's `railway login` and their secrets.

## Decisions (recorded in the spec in Task 4)

- Limits per hour, counted separately per player cookie and per IP (both must stay under): new draft 20 / 40, draft pick or reroll 300 / 600, new run 20 / 40, new game 100 / 200, decision 2000 / 4000, name change 10 / 30. Over the limit returns HTTP 429 "Slow down! Try again in a few minutes."
- The client IP is `x-real-ip` (set by Railway's edge), else the last `x-forwarded-for` entry, else `local`. It is stored only as a salted SHA-256 hash (`RATE_LIMIT_SALT`).
- Old rate-limit rows (older than a day) are deleted by the Monday market job.
- Content-Security-Policy allows scripts and frames only from the site itself and the NPS host. `'unsafe-inline'` stays for scripts and styles because Next.js inlines its bootstrap scripts; `'unsafe-eval'` and `ws:` only in development.
- Migrate and seed run before every deploy; both are safe to repeat.
- The market job runs at 11:10 UTC on Mondays, after 06:00 New York time in both standard and daylight time.

## Files

```
web/lib/db/schema.ts                  rateLimits table
web/drizzle/0002_*.sql                generated migration
web/lib/rateLimit/limits.ts           LIMITS, clientIp, ipKey, enforceLimit, pruneLimits
web/lib/rateLimit/request.ts          limitRequest(db, action, playerId) for route handlers
web/lib/rateLimit/__tests__/limits.test.ts
web/app/api/**/route.ts               six routes call limitRequest
web/lib/security/headers.ts           contentSecurityPolicy, securityHeaders
web/lib/security/__tests__/headers.test.ts
web/next.config.ts                    headers()
web/lib/db/client.ts                  DB_POOL_MAX
web/scripts/seed.ts                   SEED_DATA_DIR
web/scripts/market-update.ts          prunes rate-limit rows
web/package.json                      tsx in dependencies
web/Dockerfile, .dockerignore         image built from the repo root
railway.json                          web service config
web/railway.market.json               market cron service config
web/.env.example, web/README.md       production variables and deploy steps
```

---

### Task 1: Rate limit store

**Files:**
- Modify: `web/lib/db/schema.ts`
- Create: `web/drizzle/0002_*.sql` (generated), `web/lib/rateLimit/limits.ts`
- Test: `web/lib/rateLimit/__tests__/limits.test.ts`

- [ ] **Step 1: Schema.** Append to `web/lib/db/schema.ts` (`bigint` comes from `drizzle-orm/pg-core`; add it to the existing import):

```ts
/** Fixed one-hour windows of request counts. `key` is "<action>:ip:<hash>" or "<action>:p:<player id>". */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    window: bigint('window', { mode: 'number' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.window] })],
);
```

- [ ] **Step 2:** `npm run db:generate`. Expected: a new `drizzle/0002_<name>.sql` creating `rate_limits`. Read it to confirm it only creates that table. Check that `lib/db/testing.ts` builds the test database from the `drizzle/` migrations (so tests get the table); if it builds from the schema instead, nothing more is needed either way.

- [ ] **Step 3: Write the failing test** `web/lib/rateLimit/__tests__/limits.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { rateLimits } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { ApiError } from '../../errors';
import { LIMITS, clientIp, enforceLimit, ipKey, pruneLimits } from '../limits';

const T0 = new Date('2026-12-01T15:00:00Z');
const P = '11111111-1111-4111-8111-111111111111';
const Q = '22222222-2222-4222-8222-222222222222';

describe('clientIp', () => {
  it('prefers x-real-ip, then the last x-forwarded-for entry', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4');
    expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 5.6.7.8' }))).toBe('5.6.7.8');
    expect(clientIp(new Headers())).toBe('local');
  });
});

describe('ipKey', () => {
  it('hashes the address with the salt and never returns it', () => {
    const key = ipKey('1.2.3.4', 'salt');
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain('1.2.3.4');
    expect(ipKey('1.2.3.4', 'other')).not.toBe(key);
  });
});

describe('enforceLimit', () => {
  it('allows up to the per-player limit, then refuses with 429', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.player; i++) await enforceLimit(db, 'draft', 'ip-a', P, T0);
    const err = await enforceLimit(db, 'draft', 'ip-a', P, T0).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
  });

  it('limits one IP across many players', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.ip; i++) {
      await enforceLimit(db, 'draft', 'ip-b', i % 2 ? P : Q, T0).catch(() => undefined);
    }
    await expect(enforceLimit(db, 'draft', 'ip-b', '33333333-3333-4333-8333-333333333333', T0)).rejects.toThrow(ApiError);
  });

  it('starts fresh in the next hour and counts actions separately', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.player; i++) await enforceLimit(db, 'draft', 'ip-c', P, T0);
    await expect(enforceLimit(db, 'run', 'ip-c', P, T0)).resolves.toBeUndefined();
    await expect(enforceLimit(db, 'draft', 'ip-c', P, new Date(T0.getTime() + 3_600_000))).resolves.toBeUndefined();
  });
});

describe('pruneLimits', () => {
  it('deletes windows older than a day', async () => {
    const db = await seededTestDb();
    await enforceLimit(db, 'draft', 'ip-d', P, new Date(T0.getTime() - 2 * 86_400_000));
    await enforceLimit(db, 'draft', 'ip-d', P, T0);
    await pruneLimits(db, T0);
    const rows = await db.select().from(rateLimits);
    expect(rows).toHaveLength(2); // the ip and player rows of the current window
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `npx vitest run lib/rateLimit`
Expected: FAIL, cannot resolve `../limits`.

- [ ] **Step 5: Implement** `web/lib/rateLimit/limits.ts`:

```ts
import { createHash } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { rateLimits } from '../db/schema';
import { ApiError } from '../errors';

/** Requests allowed per hour, per player cookie and per IP (spec section 11). */
export const LIMITS = {
  draft: { player: 20, ip: 40 },
  draftAction: { player: 300, ip: 600 },
  run: { player: 20, ip: 40 },
  game: { player: 100, ip: 200 },
  decision: { player: 2000, ip: 4000 },
  name: { player: 10, ip: 30 },
} as const;

export type LimitAction = keyof typeof LIMITS;

const WINDOW_MS = 3_600_000;
const KEEP_WINDOWS = 24;

/** The client address as Railway's edge reports it. */
export function clientIp(headers: Headers): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  const forwarded = headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? 'local';
}

/** A salted hash, so raw IP addresses are never stored. */
export function ipKey(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

const windowOf = (now: Date) => Math.floor(now.getTime() / WINDOW_MS);

async function bump(db: Db, key: string, window: number): Promise<number> {
  const [row] = await db
    .insert(rateLimits)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.window], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  return row.count;
}

/** Counts this request and refuses it with 429 once the player or the IP is over the hourly limit. */
export async function enforceLimit(db: Db, action: LimitAction, ipHash: string, playerId: string, now = new Date()): Promise<void> {
  const window = windowOf(now);
  const ipCount = await bump(db, `${action}:ip:${ipHash}`, window);
  const playerCount = await bump(db, `${action}:p:${playerId}`, window);
  if (ipCount > LIMITS[action].ip || playerCount > LIMITS[action].player) {
    throw new ApiError(429, 'Slow down! Try again in a few minutes.');
  }
}

/** Deletes windows older than a day. Run weekly by the market job. */
export async function pruneLimits(db: Db, now = new Date()): Promise<void> {
  await db.delete(rateLimits).where(lt(rateLimits.window, windowOf(now) - KEEP_WINDOWS));
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run lib/rateLimit && npx tsc --noEmit && npm run lint`
Expected: 6 tests pass; tsc and lint clean.

- [ ] **Step 7: Commit**

```bash
git add lib/db/schema.ts drizzle lib/rateLimit
git commit -m "Add rate limit store" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Limit the routes

**Files:**
- Create: `web/lib/rateLimit/request.ts`
- Modify: `web/app/api/drafts/route.ts`, `web/app/api/drafts/[id]/pick/route.ts`, `web/app/api/drafts/[id]/reroll/route.ts`, `web/app/api/runs/route.ts`, `web/app/api/runs/[id]/game/route.ts`, `web/app/api/games/[id]/decision/route.ts`, `web/app/api/player/route.ts`

- [ ] **Step 1:** `web/lib/rateLimit/request.ts`:

```ts
import { headers } from 'next/headers';
import type { Db } from '../db/client';
import { clientIp, enforceLimit, ipKey, type LimitAction } from './limits';

/** For route handlers: counts the request against the player's and the IP's hourly limits. */
export async function limitRequest(db: Db, action: LimitAction, playerId: string): Promise<void> {
  const salt = process.env.RATE_LIMIT_SALT ?? 'dev-salt';
  await enforceLimit(db, action, ipKey(clientIp(await headers()), salt), playerId);
}
```

- [ ] **Step 2:** In each route below, right after the player id is known and before the service call, add `await limitRequest(db, '<action>', playerId);` (import `limitRequest` from `@/lib/rateLimit/request`). Where a route passes `await currentPlayerId(db)` inline, first store it: `const playerId = await currentPlayerId(db);`. The errors already flow through `errorResponse`, which turns the `ApiError(429)` into a 429 response.

| Route | Method | Action |
|---|---|---|
| `app/api/drafts/route.ts` | POST | `draft` |
| `app/api/drafts/[id]/pick/route.ts` | POST | `draftAction` |
| `app/api/drafts/[id]/reroll/route.ts` | POST | `draftAction` |
| `app/api/runs/route.ts` | POST | `run` |
| `app/api/runs/[id]/game/route.ts` | POST | `game` |
| `app/api/games/[id]/decision/route.ts` | POST | `decision` |
| `app/api/player/route.ts` | PUT | `name` |

For example, `app/api/drafts/route.ts` becomes:

```ts
import { getDb } from '@/lib/db/client';
import { startDraft } from '@/lib/draft/service';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

export async function POST() {
  try {
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'draft', playerId);
    return Response.json(await startDraft(db, playerId));
  } catch (err) {
    return errorResponse(err);
  }
}
```

GET routes (leaderboard, market, me, reading a draft, run or game) are not limited.

- [ ] **Step 3:** Run `npx tsc --noEmit && npm run lint && npx vitest run`. Expected: clean, all tests pass.

- [ ] **Step 4: Commit**

```bash
git add lib/rateLimit/request.ts app/api
git commit -m "Rate limit drafts, runs, games and name changes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Security headers

**Files:**
- Create: `web/lib/security/headers.ts`
- Test: `web/lib/security/__tests__/headers.test.ts`
- Modify: `web/next.config.ts`

- [ ] **Step 1: Write the failing test** `web/lib/security/__tests__/headers.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from '../headers';

const NPS = 'https://nps.example.com/widget.js';

describe('contentSecurityPolicy', () => {
  it('allows scripts and frames from the NPS host only', () => {
    const csp = contentSecurityPolicy({ npsSrc: NPS, dev: false });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://nps.example.com");
    expect(csp).toContain('frame-src https://nps.example.com');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('blocks all frames without an NPS host, and relaxes for development', () => {
    expect(contentSecurityPolicy({ dev: false })).toContain("frame-src 'none'");
    const dev = contentSecurityPolicy({ dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain('ws:');
  });

  it('ignores an NPS value that is not a URL', () => {
    expect(contentSecurityPolicy({ npsSrc: 'not a url; script-src *', dev: false })).toContain("frame-src 'none'");
  });
});

describe('securityHeaders', () => {
  it('adds HSTS only in production', () => {
    const keys = (dev: boolean) => securityHeaders({ dev }).map((h) => h.key);
    expect(keys(false)).toContain('Strict-Transport-Security');
    expect(keys(true)).not.toContain('Strict-Transport-Security');
    expect(keys(false)).toEqual(expect.arrayContaining(['Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy']));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run lib/security`
Expected: FAIL, cannot resolve `../headers`.

- [ ] **Step 3: Implement** `web/lib/security/headers.ts`:

```ts
interface Options {
  /** NEXT_PUBLIC_NPS_SRC, the NPS widget script URL. */
  npsSrc?: string;
  dev: boolean;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const { origin, protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? origin : null;
  } catch {
    return null;
  }
}

/** Next.js inlines bootstrap scripts, so 'unsafe-inline' stays; everything else is limited to this site and the NPS host. */
export function contentSecurityPolicy({ npsSrc, dev }: Options): string {
  const nps = originOf(npsSrc);
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), ...(nps ? [nps] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...(dev ? ['ws:'] : [])],
    'worker-src': ["'self'", 'blob:'],
    'frame-src': nps ? [nps] : ["'none'"],
    'frame-ancestors': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'object-src': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

export function securityHeaders(options: Options): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(options) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ...(options.dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
  ];
}
```

- [ ] **Step 4:** `web/next.config.ts`:

```ts
import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security/headers';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({ npsSrc: process.env.NEXT_PUBLIC_NPS_SRC, dev: process.env.NODE_ENV !== 'production' }),
      },
    ];
  },
};

export default nextConfig;
```

- [ ] **Step 5:** Run `npx vitest run lib/security && npx tsc --noEmit && npm run lint && npx vitest run`. Expected: 4 new tests pass; everything clean.

- [ ] **Step 6: Commit**

```bash
git add lib/security next.config.ts
git commit -m "Add security headers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Production scripts, Docker image and Railway config

**Files:**
- Modify: `web/lib/db/client.ts`, `web/scripts/seed.ts`, `web/scripts/market-update.ts`, `web/package.json`, `web/.env.example`, `web/README.md`, `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`
- Create: `web/Dockerfile`, `.dockerignore` (repo root), `railway.json` (repo root), `web/railway.market.json`

- [ ] **Step 1: Pool size.** In `web/lib/db/client.ts` replace `postgres(url, { max: 5 })` with `postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 5) })`.

- [ ] **Step 2: Seed data folder.** In `web/scripts/seed.ts` replace `const outDir = path.join(process.cwd(), '..', 'data', 'out');` with:

```ts
  // The data build writes to the repo's data/out; the Docker image keeps the same layout.
  const outDir = process.env.SEED_DATA_DIR ?? path.join(process.cwd(), '..', 'data', 'out');
```

- [ ] **Step 3: Market job prunes rate limits.** In `web/scripts/market-update.ts` add `import { pruneLimits } from '../lib/rateLimit/limits';` and after `updateMarket` add `await pruneLimits(getDb());`.

- [ ] **Step 4: tsx at runtime.** Move `tsx` from `devDependencies` to `dependencies`: `npm uninstall -D tsx && npm install tsx@^4.23.15`. Confirm `package.json` lists it under `dependencies`.

- [ ] **Step 5:** `web/Dockerfile` (built with the repo root as context, so it can copy `data/out`):

```dockerfile
# Build context: repository root. docker build -f web/Dockerfile .
FROM node:22-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
COPY data/out/cards.json data/out/champions.json /app/data/out/

# Public variables are baked into the client bundle at build time.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_NPS_SRC
ARG NEXT_PUBLIC_NPS_SURVEY
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
```

`next start` listens on `$PORT` when it is set (Railway sets it).

- [ ] **Step 6:** `.dockerignore` at the repo root:

```
.git
**/node_modules
web/.next
web/tsconfig.tsbuildinfo
data/*
!data/out
docs
```

- [ ] **Step 7:** `railway.json` at the repo root (the web service; its root directory is the repo root):

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "web/Dockerfile" },
  "deploy": {
    "preDeployCommand": ["npm run db:migrate && npm run db:seed"],
    "healthcheckPath": "/",
    "restartPolicyType": "ON_FAILURE"
  }
}
```

and `web/railway.market.json` (the market cron service; same image, its config file path set to `web/railway.market.json`):

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "web/Dockerfile" },
  "deploy": {
    "startCommand": "npm run market:update",
    "cronSchedule": "10 11 * * 1",
    "restartPolicyType": "NEVER"
  }
}
```

- [ ] **Step 8:** Append to `web/.env.example`:

```
# Production
# RATE_LIMIT_SALT=<long random string>
# DB_POOL_MAX=5
# SEED_DATA_DIR=/app/data/out   (defaults to ../data/out)
```

and add a "Deploying to Railway" section to `web/README.md` listing: the Postgres plugin; the web service (root directory = repo root, config `railway.json`); the market service (same repo, config file path `web/railway.market.json`); the variables `DATABASE_URL` (reference to Postgres), `RATE_LIMIT_SALT`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_NPS_SRC`, `NEXT_PUBLIC_NPS_SURVEY`; and that migrate + seed run before each deploy.

- [ ] **Step 9: Check the image locally.** From the repo root (Docker Desktop must be running; the local database is on port 5433):

```bash
docker build -f web/Dockerfile -t playdynasty:local .
docker run --rm -e DATABASE_URL=postgres://playdynasty:playdynasty@host.docker.internal:5433/playdynasty playdynasty:local sh -c "npm run db:migrate && npm run db:seed"
docker run --rm -d --name pd-local -p 3012:3000 -e DATABASE_URL=postgres://playdynasty:playdynasty@host.docker.internal:5433/playdynasty playdynasty:local
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3012/
curl -s -D - -o /dev/null http://localhost:3012/ | grep -i content-security-policy
docker stop pd-local
```

Expected: migrations applied, cards loaded (about 6,400), `200`, and a Content-Security-Policy header without `unsafe-eval`.

- [ ] **Step 10: Spec.** In section 11, replace the "Rate limits ... deferred to Plan 5" bullet with the rate-limit Decisions above, and in section 14 mark the launch checklist items done, pointing to this plan. Commit.

- [ ] **Step 11:** Run `npx vitest run && npm run build && npx tsc --noEmit && npm run lint`, then commit:

```bash
git add lib/db/client.ts scripts package.json package-lock.json .env.example README.md Dockerfile railway.market.json ../.dockerignore ../railway.json ../docs
git commit -m "Production scripts, Docker image and Railway config" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 12: Browser check** with `npx next dev -p 3011` (and NPS variables pointing at a local NPS service if one is running): the play hub, a game (the Phaser field draws, no CSP errors in the console), a recap, and the NPS survey frame all load. Then push `plan-5b-launch` and `gh pr create --base main --title "PlayDynasty Plan 5b: launch readiness"`.

---

### Task 5: Deploy to Railway (controller with the user, after the PR merges)

Not for a subagent. Each step that creates something, sets a secret or changes a live service is confirmed with the user first.

- [ ] **Step 1:** The user runs `railway login`. Check with `railway whoami`.
- [ ] **Step 2: NPS service.** Find out whether the Beacon project still exists (`railway list`). If the NPS service is gone, recreate it from `C:\Users\danie\projects\beacon-project` (`railway up --service nps` from `nps/`, Postgres plugin, variables `ADMIN_PASSWORD`, `SESSION_SECRET`, `IP_HASH_SALT`, `COOKIE_SECURE=true`, `APP_ENV=production` entered by the user). Confirm `/healthz` answers and migration `0004` ran.
- [ ] **Step 3: PlayDynasty project.** `railway init` (name `playdynasty`), add the Postgres plugin, create the web service, generate its domain, and set `DATABASE_URL` (reference), `RATE_LIMIT_SALT` (random), `NEXT_PUBLIC_SITE_URL` (the domain), `NEXT_PUBLIC_NPS_SRC` (`<nps domain>/widget.js`), `NEXT_PUBLIC_NPS_SURVEY=playdynasty`. Deploy with `railway up` from the repo root.
- [ ] **Step 4: Market service.** Create the `market` service with config file path `web/railway.market.json`, the same `DATABASE_URL` and `RATE_LIMIT_SALT`.
- [ ] **Step 5: Survey.** In the NPS admin, the user creates (or Claude creates with the user watching) customer PlayDynasty and survey `playdynasty` with allowed origin = the PlayDynasty domain and Survey look = Arcade.
- [ ] **Step 6: Smoke test on the live site:** draft, play a game, end the run, open the recap and its preview image, see the NPS survey, check response headers, and try 21 drafts in an hour from one browser to see the 429.
- [ ] **Step 7:** Update memory and the spec with the live URLs.
