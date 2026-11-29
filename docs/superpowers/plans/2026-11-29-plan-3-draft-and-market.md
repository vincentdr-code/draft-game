# Plan 3: Draft and Market — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable PlayDynasty draft: Postgres holds the card pool from Plan 2, an anonymous player starts a draft, gets 4 tiered cards per slot in a random slot order, picks under a $110 cap with one reroll, sees each rating revealed after picking, and ends with a saved team and its team rating. A weekly job reprices cards from pick rates, and a market page shows risers and fallers.

**Architecture:** Drizzle ORM on Postgres (postgres.js in the app, PGlite in tests, so tests need no database server). Game rules live in pure modules (`lib/draft/rules.ts`, `lib/market/pricing.ts`, `lib/market/week.ts`) and database work in services (`lib/draft/service.ts`, `lib/market/service.ts`, `lib/cards/load.ts`) that take a `Db` argument. Next.js route handlers are thin: read the player cookie, call a service, return JSON. The draft and market screens are client components that call those routes. Team ratings reuse the Plan 1 engine so champion and player teams share one scale.

**Tech Stack:** Next.js 16 (App Router; `cookies()` and route `params` are async), drizzle-orm 0.45, drizzle-kit 0.31, postgres 4 (postgres.js), @electric-sql/pglite 0.6, zod 4, Vitest. Docker Compose for an optional local Postgres.

**Spec:** `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md` sections 5 (the draft), 6 (the salary market), 10 (tables), 11 (error handling).

**Read first:** `web/AGENTS.md` says this Next.js version has breaking changes. Before writing a route handler or page, read `web/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` and `.../04-functions/cookies.md`. `next.config.ts` has Cache Components enabled, so pages that need request data are written as client components here.

---

## Decisions this plan makes (record them in the spec in Task 12)

- **Prices are locked per draft** by storing each dealt option's price with the draft, plus the round's `budget` (the most this round's pick may cost so that the remaining slots can still be filled with their cheapest cards).
- **Deals are seeded.** Each draft has a random seed; slot order comes from `createRng(seed)`, and round `r` deals from `createRng(dealSeed(seed, r, rerolled))`. Deals can be reproduced.
- **One option per tier.** A tier with no draftable cards for that slot is skipped (only happens on tiny test data). The C-tier option is always drawn from C cards the player can afford, so every round has at least one affordable option.
- **Market week** = the Monday 06:00 America/New_York boundary, keyed by that Monday's date (`'2026-11-30'`). The update job, run each Monday after 06:00, reprices from the previous week's offers and picks and writes rows only for cards whose price changes. A card's current price is its latest market row at or before the week, otherwise its base price.
- **Pricing formula:** cards with 20+ offers last week move toward `base × (1 + 2 × (pickRate − 0.25))`, at most $3 per week, never outside `[ceil(0.8 × base), floor(1.2 × base)]` and never below $1.
- **Anonymous player:** an httpOnly cookie `pd_player` holds a random UUID; the `players` row is created on first API call. A player has at most one active draft; starting a draft returns the active one if it exists.
- **Ratings stay hidden** in every API response for options; they appear only on picked cards.

## Files

```
web/
  docker-compose.yml                 optional local Postgres on port 5433
  .env.example                       DATABASE_URL example
  drizzle.config.ts                  drizzle-kit config
  drizzle/                           generated SQL migrations (committed)
  lib/db/schema.ts                   tables
  lib/db/client.ts                   Db type, getDb()
  lib/db/testing.ts                  createTestDb() (PGlite + migrations), seedFixture()
  lib/cards/catalog.ts               JSON types for cards.json / champions.json
  lib/cards/load.ts                  upsert cards and champions
  lib/market/week.ts                 weekKey(), previousWeek()
  lib/market/pricing.ts              nextPrice(), priceBounds()
  lib/market/service.ts              latestPrices(), loadPools(), updateMarket(), marketMovers()
  lib/draft/types.ts                 Tier, PoolCard, DealtOption, DraftPick
  lib/draft/view.ts                  JSON shapes returned to the browser
  lib/draft/rules.ts                 CAP, shuffledSlots(), dealOptions(), dealSeed(), cheapestBySlot(), minRestCost()
  lib/draft/teamRating.ts            teamStrength(), teamRating(), teamFromCards()
  lib/draft/service.ts               startDraft(), getDraft(), pickCard(), rerollOptions(), DraftError
  lib/player.ts                      currentPlayerId() (cookie)
  lib/http.ts                        errorResponse()
  app/api/drafts/route.ts            POST start-or-resume
  app/api/drafts/[id]/route.ts       GET
  app/api/drafts/[id]/pick/route.ts  POST { cardId }
  app/api/drafts/[id]/reroll/route.ts POST
  app/api/market/route.ts            GET ?slot=QB
  app/draft/page.tsx                 draft screen (client)
  app/draft/ArcadeCard.tsx           neon pixel card
  app/draft/draft.module.css
  app/market/page.tsx                market page (client)
  app/page.tsx                       links to DRAFT and MARKET
  scripts/migrate.ts  scripts/seed.ts  scripts/market-update.ts
```

All commands run from `web/` unless stated. Lib code imports with **relative paths** (Vitest and tsx scripts don't resolve `@/`); app code may use `@/`. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Database schema, client and test database

**Files:**
- Create: `web/docker-compose.yml`, `web/.env.example`, `web/drizzle.config.ts`, `web/lib/db/schema.ts`, `web/lib/db/client.ts`, `web/lib/db/testing.ts`, `web/scripts/migrate.ts`, `web/drizzle/*` (generated)
- Modify: `web/package.json`
- Test: `web/lib/db/__tests__/schema.test.ts`

- [ ] **Step 1: Install**

```bash
npm install drizzle-orm@0.45.4 postgres@4.1.1 zod@4.6.7
npm install -D drizzle-kit@0.31.11 @electric-sql/pglite@0.6.1
```
Add scripts to `web/package.json`:
```json
"db:generate": "drizzle-kit generate",
"db:migrate": "tsx scripts/migrate.ts",
"db:seed": "tsx scripts/seed.ts",
"market:update": "tsx scripts/market-update.ts"
```

- [ ] **Step 2: Local Postgres and config files**

`web/docker-compose.yml`:
```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: playdynasty
      POSTGRES_PASSWORD: playdynasty
      POSTGRES_DB: playdynasty
    ports:
      - '5433:5432'
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

`web/.env.example`:
```
DATABASE_URL=postgres://playdynasty:playdynasty@localhost:5433/playdynasty
```

`web/drizzle.config.ts`:
```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
```

- [ ] **Step 3: Schema**

`web/lib/draft/types.ts` (needed by the schema):
```ts
import type { Slot } from '../engine/types';

export type Tier = 'S' | 'A' | 'B' | 'C';

/** A draftable card with its current market price. */
export interface PoolCard {
  id: string;
  tier: Tier;
  price: number;
}

/** A card offered in the current round, at the price locked when it was dealt. */
export interface DealtOption {
  cardId: string;
  price: number;
}

export interface DraftPick {
  slot: Slot;
  cardId: string;
  price: number;
}
```

`web/lib/db/schema.ts`:
```ts
import { boolean, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { Slot } from '../engine/types';
import type { DealtOption, DraftPick } from '../draft/types';

export interface CardColors {
  primary: string;
  secondary: string;
  accent: string;
}

export const cards = pgTable(
  'cards',
  {
    id: text('id').primaryKey(),
    slot: text('slot').$type<Slot>().notNull(),
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    season: integer('season').notNull(),
    team: text('team').notNull(),
    cityLabel: text('city_label').notNull(),
    rating: integer('rating').notNull(),
    tier: text('tier').$type<'S' | 'A' | 'B' | 'C'>().notNull(),
    basePrice: integer('base_price').notNull(),
    statLine: text('stat_line').notNull(),
    colors: jsonb('colors').$type<CardColors>().notNull(),
    draftable: boolean('draftable').notNull(),
    scheme: text('scheme'),
  },
  (t) => [index('cards_pool_idx').on(t.slot, t.draftable, t.tier)],
);

export const champions = pgTable('champions', {
  id: text('id').primaryKey(),
  season: integer('season').notNull(),
  team: text('team').notNull(),
  cityLabel: text('city_label').notNull(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  cards: jsonb('cards').$type<Record<Slot, string>>().notNull(),
  teamRating: real('team_rating').notNull(),
});

export const players = pgTable('players', {
  id: uuid('id').primaryKey(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const marketPrices = pgTable(
  'market_prices',
  {
    cardId: text('card_id').notNull().references(() => cards.id),
    week: text('week').notNull(),
    price: integer('price').notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.week] })],
);

export const cardStats = pgTable(
  'card_stats',
  {
    cardId: text('card_id').notNull().references(() => cards.id),
    week: text('week').notNull(),
    offers: integer('offers').notNull().default(0),
    picks: integer('picks').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.week] })],
);

export const drafts = pgTable(
  'drafts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id').notNull().references(() => players.id),
    week: text('week').notNull(),
    seed: integer('seed').notNull(),
    slotOrder: jsonb('slot_order').$type<Slot[]>().notNull(),
    round: integer('round').notNull().default(0),
    capLeft: integer('cap_left').notNull(),
    budget: integer('budget').notNull(),
    rerollUsed: boolean('reroll_used').notNull().default(false),
    options: jsonb('options').$type<DealtOption[]>().notNull(),
    picks: jsonb('picks').$type<DraftPick[]>().notNull(),
    status: text('status').$type<'active' | 'complete'>().notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [index('drafts_player_status_idx').on(t.playerId, t.status)],
);

export const teams = pgTable('teams', {
  id: uuid('id').primaryKey().defaultRandom(),
  playerId: uuid('player_id').notNull().references(() => players.id),
  draftId: uuid('draft_id').notNull().unique().references(() => drafts.id),
  cards: jsonb('cards').$type<Record<Slot, string>>().notNull(),
  prices: jsonb('prices').$type<Record<Slot, number>>().notNull(),
  teamRating: real('team_rating').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 4: Client and test helper**

`web/lib/db/client.ts`:
```ts
import { drizzle } from 'drizzle-orm/postgres-js';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema';

/** Works for both postgres.js (app) and PGlite (tests). Transactions are also Db. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let instance: Db | undefined;

export function getDb(): Db {
  if (!instance) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    instance = drizzle(postgres(url, { max: 5 }), { schema }) as unknown as Db;
  }
  return instance;
}
```

`web/lib/db/testing.ts`:
```ts
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from './client';
import * as schema from './schema';

/** A fresh in-memory Postgres with all migrations applied. */
export async function createTestDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  return db as unknown as Db;
}
```

`web/scripts/migrate.ts`:
```ts
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = postgres(url, { max: 1 });
  await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
  await client.end();
  console.log('Migrations applied');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 5: Generate the first migration**

Run: `npm run db:generate`
Expected: a new `drizzle/0000_*.sql` plus `drizzle/meta/`. Open the SQL and check it creates the 7 tables and 2 indexes.

- [ ] **Step 6: Write the test**

`web/lib/db/__tests__/schema.test.ts`:
```ts
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../testing';

describe('schema', () => {
  it('creates every table', async () => {
    const db = await createTestDb();
    const result = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    );
    const names = (result as unknown as { rows: { table_name: string }[] }).rows.map((r) => r.table_name);
    expect(names).toEqual(
      expect.arrayContaining(['card_stats', 'cards', 'champions', 'drafts', 'market_prices', 'players', 'teams']),
    );
  });
});
```

- [ ] **Step 7: Run tests, lint, typecheck**

Run: `npx vitest run lib/db && npm run lint && npx tsc --noEmit`
Expected: 1 test passes; lint and tsc clean. If `db.execute` returns rows in a different shape under PGlite, adjust only the test's row extraction.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json docker-compose.yml .env.example drizzle.config.ts drizzle lib/db lib/draft/types.ts scripts/migrate.ts
git commit -m "Add Postgres schema, migrations and PGlite test database"
```

---

### Task 2: Load the card catalog

**Files:**
- Create: `web/lib/cards/catalog.ts`, `web/lib/cards/load.ts`, `web/scripts/seed.ts`
- Modify: `web/lib/db/testing.ts` (add `seedFixture`)
- Test: `web/lib/cards/__tests__/load.test.ts`

- [ ] **Step 1: Catalog types**

`web/lib/cards/catalog.ts`:
```ts
import type { Scheme, Slot } from '../engine/types';
import type { CardColors } from '../db/schema';
import type { Tier } from '../draft/types';

/** One entry of data/out/cards.json (built by the Python data build). */
export interface CardJson {
  id: string;
  slot: Slot;
  name: string;
  fullName: string;
  season: number;
  team: string;
  cityLabel: string;
  rating: number;
  tier: Tier;
  basePrice: number;
  statLine: string;
  colors: CardColors;
  draftable: boolean;
  scheme?: Scheme;
}

/** One entry of data/out/champions.json. */
export interface ChampionJson {
  id: string;
  season: number;
  team: string;
  cityLabel: string;
  name: string;
  title: string;
  cards: Record<Slot, string>;
  teamRating: number;
}
```

- [ ] **Step 2: Write the failing test**

`web/lib/cards/__tests__/load.test.ts`:
```ts
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cards, champions } from '../../db/schema';
import { createTestDb, fixtureCatalog } from '../../db/testing';
import { loadCatalog } from '../load';

describe('loadCatalog', () => {
  it('loads every card and champion', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cards);
    expect(n).toBe(cardList.length);
    const champs = await db.select().from(champions);
    expect(champs.map((c) => c.id).sort()).toEqual(championList.map((c) => c.id).sort());
  });

  it('is idempotent and updates changed rows', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const changed = cardList.map((c, i) => (i === 0 ? { ...c, statLine: 'CHANGED' } : c));
    await loadCatalog(db, changed, championList);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cards);
    expect(n).toBe(cardList.length);
    const [row] = await db.select().from(cards).where(eq(cards.id, cardList[0].id));
    expect(row.statLine).toBe('CHANGED');
  });

  it('stores scheme only for coaches', async () => {
    const db = await createTestDb();
    const { cardList, championList } = fixtureCatalog();
    await loadCatalog(db, cardList, championList);
    const rows = await db.select().from(cards);
    for (const r of rows) {
      if (r.slot === 'COACH') expect(r.scheme).not.toBeNull();
      else expect(r.scheme).toBeNull();
    }
  });
});
```

Add to `web/lib/db/testing.ts`:
```ts
import { readFileSync } from 'node:fs';
import type { CardJson, ChampionJson } from '../cards/catalog';
import { loadCatalog } from '../cards/load';

const OUT_DIR = path.join(process.cwd(), '..', 'data', 'out');

/** The ~200-card fixture from Plan 2 (seasons 2000 and 2007 with their champions). */
export function fixtureCatalog(): { cardList: CardJson[]; championList: ChampionJson[] } {
  return {
    cardList: JSON.parse(readFileSync(path.join(OUT_DIR, 'cards.fixture.json'), 'utf8')),
    championList: JSON.parse(readFileSync(path.join(OUT_DIR, 'champions.fixture.json'), 'utf8')),
  };
}

/** A test database with the fixture catalog loaded. */
export async function seededTestDb(): Promise<Db> {
  const db = await createTestDb();
  const { cardList, championList } = fixtureCatalog();
  await loadCatalog(db, cardList, championList);
  return db;
}
```
(Put the new imports at the top of the file.)

- [ ] **Step 3: Run it to make sure it fails**

Run: `npx vitest run lib/cards`
Expected: FAIL, cannot find module `../load`.

- [ ] **Step 4: Implement**

`web/lib/cards/load.ts`:
```ts
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, champions } from '../db/schema';
import type { CardJson, ChampionJson } from './catalog';

const CHUNK = 500;
const excluded = (column: string) => sql.raw(`excluded.${column}`);

/** Upserts the whole catalog. Safe to run again after a rebuild. */
export async function loadCatalog(db: Db, cardList: CardJson[], championList: ChampionJson[]): Promise<void> {
  for (let i = 0; i < cardList.length; i += CHUNK) {
    const rows = cardList.slice(i, i + CHUNK).map((c) => ({
      id: c.id,
      slot: c.slot,
      name: c.name,
      fullName: c.fullName,
      season: c.season,
      team: c.team,
      cityLabel: c.cityLabel,
      rating: c.rating,
      tier: c.tier,
      basePrice: c.basePrice,
      statLine: c.statLine,
      colors: c.colors,
      draftable: c.draftable,
      scheme: c.scheme ?? null,
    }));
    await db
      .insert(cards)
      .values(rows)
      .onConflictDoUpdate({
        target: cards.id,
        set: {
          slot: excluded('slot'),
          name: excluded('name'),
          fullName: excluded('full_name'),
          season: excluded('season'),
          team: excluded('team'),
          cityLabel: excluded('city_label'),
          rating: excluded('rating'),
          tier: excluded('tier'),
          basePrice: excluded('base_price'),
          statLine: excluded('stat_line'),
          colors: excluded('colors'),
          draftable: excluded('draftable'),
          scheme: excluded('scheme'),
        },
      });
  }
  if (championList.length) {
    await db
      .insert(champions)
      .values(championList)
      .onConflictDoUpdate({
        target: champions.id,
        set: {
          season: excluded('season'),
          team: excluded('team'),
          cityLabel: excluded('city_label'),
          name: excluded('name'),
          title: excluded('title'),
          cards: excluded('cards'),
          teamRating: excluded('team_rating'),
        },
      });
  }
}
```

`web/scripts/seed.ts`:
```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CardJson, ChampionJson } from '../lib/cards/catalog';
import { loadCatalog } from '../lib/cards/load';
import { getDb } from '../lib/db/client';

async function main() {
  const outDir = path.join(process.cwd(), '..', 'data', 'out');
  const cardList: CardJson[] = JSON.parse(readFileSync(path.join(outDir, 'cards.json'), 'utf8'));
  const championList: ChampionJson[] = JSON.parse(readFileSync(path.join(outDir, 'champions.json'), 'utf8'));
  await loadCatalog(getDb(), cardList, championList);
  console.log(`Loaded ${cardList.length} cards and ${championList.length} champions`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run lib/cards && npx tsc --noEmit`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/cards lib/db/testing.ts scripts/seed.ts
git commit -m "Load the card catalog into Postgres"
```

---

### Task 3: Market weeks and pricing rules

**Files:**
- Create: `web/lib/market/week.ts`, `web/lib/market/pricing.ts`
- Test: `web/lib/market/__tests__/week.test.ts`, `web/lib/market/__tests__/pricing.test.ts`

- [ ] **Step 1: Write the failing tests**

`web/lib/market/__tests__/week.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { previousWeek, weekKey } from '../week';

describe('weekKey', () => {
  it('rolls over at Monday 06:00 New York time (winter)', () => {
    expect(weekKey(new Date('2026-11-30T11:00:00Z'))).toBe('2026-11-30'); // Mon 06:00 EST
    expect(weekKey(new Date('2026-11-30T10:59:00Z'))).toBe('2026-11-23'); // Mon 05:59 EST
    expect(weekKey(new Date('2026-12-03T15:00:00Z'))).toBe('2026-11-30'); // Thursday
  });

  it('rolls over at Monday 06:00 New York time (summer)', () => {
    expect(weekKey(new Date('2026-07-06T10:00:00Z'))).toBe('2026-07-06'); // Mon 06:00 EDT
    expect(weekKey(new Date('2026-07-06T09:59:00Z'))).toBe('2026-06-29');
  });

  it('steps back one week', () => {
    expect(previousWeek('2026-11-30')).toBe('2026-11-23');
    expect(previousWeek('2027-01-04')).toBe('2026-12-28');
  });
});
```

`web/lib/market/__tests__/pricing.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { nextPrice, priceBounds } from '../pricing';

describe('priceBounds', () => {
  it('allows 20% either way and never below $1', () => {
    expect(priceBounds(30)).toEqual([24, 36]);
    expect(priceBounds(5)).toEqual([4, 6]);
    expect(priceBounds(1)).toEqual([1, 1]);
  });
});

describe('nextPrice', () => {
  it('holds when picked at the expected 25% rate', () => {
    expect(nextPrice(30, 30, 100, 25)).toBe(30);
  });
  it('rises at most $3 a week when popular', () => {
    expect(nextPrice(30, 30, 100, 50)).toBe(33);
    expect(nextPrice(30, 33, 100, 50)).toBe(36);
    expect(nextPrice(30, 36, 100, 50)).toBe(36);
  });
  it('falls at most $3 a week when ignored', () => {
    expect(nextPrice(30, 30, 100, 0)).toBe(27);
  });
  it('stays inside the 20% band', () => {
    expect(nextPrice(5, 5, 100, 100)).toBe(6);
    expect(nextPrice(5, 5, 100, 0)).toBe(4);
  });
  it('ignores cards with fewer than 20 offers', () => {
    expect(nextPrice(30, 31, 19, 19)).toBe(31);
  });
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run lib/market`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement**

`web/lib/market/week.ts`:
```ts
const TIME_ZONE = 'America/New_York';
const ROLLOVER_HOUR = 6;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The market week containing `date`: the Monday (YYYY-MM-DD) whose 06:00 New York time starts it. */
export function weekKey(date: Date): string {
  const shifted = new Date(date.getTime() - ROLLOVER_HOUR * 3_600_000);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    })
      .formatToParts(shifted)
      .map((p) => [p.type, p.value]),
  );
  const daysSinceMonday = WEEKDAYS.indexOf(parts.weekday);
  const localMidnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  return new Date(localMidnight - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export function previousWeek(week: string): string {
  return new Date(Date.parse(`${week}T00:00:00Z`) - 7 * DAY_MS).toISOString().slice(0, 10);
}
```

`web/lib/market/pricing.ts`:
```ts
export const MIN_OFFERS = 20;
export const EXPECTED_PICK_RATE = 0.25; // one of four options
export const PRICE_SENSITIVITY = 2;
export const MAX_WEEKLY_MOVE = 3;
export const MAX_DRIFT = 0.2;

export function priceBounds(base: number): [number, number] {
  return [Math.max(1, Math.ceil(base * (1 - MAX_DRIFT))), Math.max(1, Math.floor(base * (1 + MAX_DRIFT)))];
}

/** Next week's price from last week's offers and picks (spec section 6). */
export function nextPrice(base: number, current: number, offers: number, picks: number): number {
  if (offers < MIN_OFFERS) return current;
  const target = base * (1 + PRICE_SENSITIVITY * (picks / offers - EXPECTED_PICK_RATE));
  const step = Math.max(-MAX_WEEKLY_MOVE, Math.min(MAX_WEEKLY_MOVE, target - current));
  const [lo, hi] = priceBounds(base);
  return Math.max(lo, Math.min(hi, Math.round(current + step)));
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/market`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/market
git commit -m "Add market weeks and pricing rules"
```

---

### Task 4: Market service

**Files:**
- Create: `web/lib/market/service.ts`, `web/scripts/market-update.ts`
- Test: `web/lib/market/__tests__/service.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/market/__tests__/service.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cards, cardStats, marketPrices } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { latestPrices, loadPools, marketMovers, updateMarket } from '../service';

const NOW = new Date('2026-12-01T15:00:00Z'); // week 2026-11-30; previous week 2026-11-23

async function someQb(db: Awaited<ReturnType<typeof seededTestDb>>) {
  const [card] = await db.select().from(cards).where(and(eq(cards.slot, 'QB'), eq(cards.draftable, true))).limit(1);
  return card;
}

describe('market service', () => {
  it('uses the latest market price at or before the week, else base', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(marketPrices).values([
      { cardId: qb.id, week: '2026-11-16', price: qb.basePrice + 1 },
      { cardId: qb.id, week: '2026-12-07', price: qb.basePrice + 2 },
    ]);
    const prices = await latestPrices(db, '2026-11-30');
    expect(prices.get(qb.id)).toBe(qb.basePrice + 1);
    const pools = await loadPools(db, '2026-11-30');
    expect(pools.QB.find((c) => c.id === qb.id)?.price).toBe(qb.basePrice + 1);
    expect(pools.QB.every((c) => c.price > 0)).toBe(true);
  });

  it('pools contain only draftable cards for every slot', async () => {
    const db = await seededTestDb();
    const pools = await loadPools(db, '2026-11-30');
    const undraftable = await db.select().from(cards).where(eq(cards.draftable, false));
    const ids = new Set(Object.values(pools).flat().map((c) => c.id));
    for (const c of undraftable) expect(ids.has(c.id)).toBe(false);
    for (const slot of ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const) expect(pools[slot].length).toBeGreaterThan(0);
  });

  it('reprices popular cards from last week and is idempotent', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(cardStats).values({ cardId: qb.id, week: '2026-11-23', offers: 40, picks: 30 });
    expect(await updateMarket(db, NOW)).toBe(1);
    expect(await updateMarket(db, NOW)).toBe(1);
    const rows = await db.select().from(marketPrices).where(eq(marketPrices.cardId, qb.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].week).toBe('2026-11-30');
    expect(rows[0].price).toBeGreaterThan(qb.basePrice);
    const movers = await marketMovers(db, 'QB', NOW);
    expect(movers.risers[0].id).toBe(qb.id);
    expect(movers.risers[0].change).toBe(rows[0].price - qb.basePrice);
  });

  it('leaves cards with too few offers alone', async () => {
    const db = await seededTestDb();
    const qb = await someQb(db);
    await db.insert(cardStats).values({ cardId: qb.id, week: '2026-11-23', offers: 5, picks: 5 });
    expect(await updateMarket(db, NOW)).toBe(0);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/market/__tests__/service.test.ts`
Expected: FAIL, cannot find module `../service`.

- [ ] **Step 3: Implement**

`web/lib/market/service.ts`:
```ts
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, cardStats, marketPrices } from '../db/schema';
import { SLOTS, type Slot } from '../engine/types';
import type { PoolCard } from '../draft/types';
import type { CardFace } from '../draft/view';
import { MIN_OFFERS, nextPrice } from './pricing';
import { previousWeek, weekKey } from './week';

/** cardId -> latest market price at or before `week` (cards with no row are absent: use base price). */
export async function latestPrices(db: Db, week: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ cardId: marketPrices.cardId, price: marketPrices.price })
    .from(marketPrices)
    .where(lte(marketPrices.week, week))
    .orderBy(marketPrices.cardId, desc(marketPrices.week));
  const latest = new Map<string, number>();
  for (const r of rows) if (!latest.has(r.cardId)) latest.set(r.cardId, r.price);
  return latest;
}

/** Every draftable card, by slot, at its price for `week`. */
export async function loadPools(db: Db, week: string): Promise<Record<Slot, PoolCard[]>> {
  const [rows, prices] = await Promise.all([
    db.select({ id: cards.id, slot: cards.slot, tier: cards.tier, basePrice: cards.basePrice }).from(cards).where(eq(cards.draftable, true)),
    latestPrices(db, week),
  ]);
  const pools = Object.fromEntries(SLOTS.map((s) => [s, [] as PoolCard[]])) as Record<Slot, PoolCard[]>;
  for (const r of rows) pools[r.slot].push({ id: r.id, tier: r.tier, price: prices.get(r.id) ?? r.basePrice });
  return pools;
}

/**
 * Weekly job (spec section 6). Reprices from the previous week's offers and picks and writes a row for
 * the current week for each card whose price changes. Returns how many cards changed. Safe to rerun.
 */
export async function updateMarket(db: Db, now = new Date()): Promise<number> {
  const week = weekKey(now);
  const prev = previousWeek(week);
  const stats = await db.select().from(cardStats).where(and(eq(cardStats.week, prev), gte(cardStats.offers, MIN_OFFERS)));
  if (stats.length === 0) return 0;
  const bases = new Map(
    (
      await db
        .select({ id: cards.id, basePrice: cards.basePrice })
        .from(cards)
        .where(inArray(cards.id, stats.map((s) => s.cardId)))
    ).map((r) => [r.id, r.basePrice]),
  );
  const prevPrices = await latestPrices(db, prev);
  let changed = 0;
  for (const s of stats) {
    const base = bases.get(s.cardId);
    if (base === undefined) continue;
    const current = prevPrices.get(s.cardId) ?? base;
    const price = nextPrice(base, current, s.offers, s.picks);
    if (price === current) continue;
    await db
      .insert(marketPrices)
      .values({ cardId: s.cardId, week, price })
      .onConflictDoUpdate({ target: [marketPrices.cardId, marketPrices.week], set: { price } });
    changed++;
  }
  return changed;
}

export interface Mover extends CardFace {
  price: number;
  previousPrice: number;
  change: number;
}

/** This week's biggest risers and fallers for a slot, against last week. */
export async function marketMovers(
  db: Db,
  slot: Slot,
  now = new Date(),
  limit = 10,
): Promise<{ week: string; risers: Mover[]; fallers: Mover[] }> {
  const week = weekKey(now);
  const [rows, current, previous] = await Promise.all([
    db.select().from(cards).where(and(eq(cards.slot, slot), eq(cards.draftable, true))),
    latestPrices(db, week),
    latestPrices(db, previousWeek(week)),
  ]);
  const movers: Mover[] = rows.map((c) => {
    const price = current.get(c.id) ?? c.basePrice;
    const previousPrice = previous.get(c.id) ?? c.basePrice;
    return {
      id: c.id,
      slot: c.slot,
      name: c.name,
      cityLabel: c.cityLabel,
      season: c.season,
      tier: c.tier,
      statLine: c.statLine,
      colors: c.colors,
      scheme: c.scheme,
      price,
      previousPrice,
      change: price - previousPrice,
    };
  });
  const byId = (a: Mover, b: Mover) => (a.id < b.id ? -1 : 1);
  return {
    week,
    risers: movers.filter((m) => m.change > 0).sort((a, b) => b.change - a.change || byId(a, b)).slice(0, limit),
    fallers: movers.filter((m) => m.change < 0).sort((a, b) => a.change - b.change || byId(a, b)).slice(0, limit),
  };
}
```

`web/lib/draft/view.ts` (shared JSON shapes; imported by the service above):
```ts
import type { CardColors } from '../db/schema';
import type { Slot } from '../engine/types';
import type { Tier } from './types';

/** What a card shows face up. Never includes the rating. */
export interface CardFace {
  id: string;
  slot: Slot;
  name: string;
  cityLabel: string;
  season: number;
  tier: Tier;
  statLine: string;
  colors: CardColors;
  scheme: string | null;
}

export interface OptionView extends CardFace {
  price: number;
  affordable: boolean;
}

export interface PickView extends CardFace {
  price: number;
  rating: number;
}

export interface DraftView {
  id: string;
  status: 'active' | 'complete';
  slotOrder: Slot[];
  round: number;
  currentSlot: Slot | null;
  cap: number;
  capLeft: number;
  rerollAvailable: boolean;
  options: OptionView[];
  picks: PickView[];
  teamId: string | null;
  teamRating: number | null;
}
```

`web/scripts/market-update.ts`:
```ts
import { getDb } from '../lib/db/client';
import { updateMarket } from '../lib/market/service';
import { weekKey } from '../lib/market/week';

async function main() {
  const changed = await updateMarket(getDb());
  console.log(`Market week ${weekKey(new Date())}: ${changed} prices changed`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/market && npx tsc --noEmit`
Expected: PASS (13 tests in lib/market).

- [ ] **Step 5: Commit**

```bash
git add lib/market lib/draft/view.ts scripts/market-update.ts
git commit -m "Add market prices, weekly repricing and movers"
```

---

### Task 5: Draft rules

**Files:**
- Create: `web/lib/draft/rules.ts`
- Test: `web/lib/draft/__tests__/rules.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/draft/__tests__/rules.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { SLOTS, type Slot } from '../../engine/types';
import { CAP, cheapestBySlot, dealOptions, dealSeed, minRestCost, shuffledSlots } from '../rules';
import type { PoolCard } from '../types';

const pool: PoolCard[] = [
  { id: 's1', tier: 'S', price: 33 },
  { id: 's2', tier: 'S', price: 30 },
  { id: 'a1', tier: 'A', price: 20 },
  { id: 'b1', tier: 'B', price: 13 },
  { id: 'c1', tier: 'C', price: 9 },
  { id: 'c2', tier: 'C', price: 5 },
];

describe('draft rules', () => {
  it('cap is $110', () => {
    expect(CAP).toBe(110);
  });

  it('shuffles all seven slots deterministically', () => {
    const a = shuffledSlots(createRng(42));
    expect([...a].sort()).toEqual([...SLOTS].sort());
    expect(shuffledSlots(createRng(42))).toEqual(a);
    const orders = new Set(Array.from({ length: 20 }, (_, i) => shuffledSlots(createRng(i)).join()));
    expect(orders.size).toBeGreaterThan(10);
  });

  it('deals one card per tier in S, A, B, C order', () => {
    const options = dealOptions(createRng(1), pool, 50);
    expect(options.map((o) => o.cardId[0])).toEqual(['s', 'a', 'b', 'c']);
    for (const o of options) expect(o.price).toBe(pool.find((c) => c.id === o.cardId)!.price);
  });

  it('always deals an affordable C card when one exists', () => {
    for (let seed = 0; seed < 50; seed++) {
      const options = dealOptions(createRng(seed), pool, 6);
      expect(options[3].cardId).toBe('c2');
    }
  });

  it('falls back to the cheapest C card if none is affordable', () => {
    expect(dealOptions(createRng(1), pool, 1)[3].cardId).toBe('c2');
  });

  it('skips tiers with no cards', () => {
    const options = dealOptions(createRng(1), pool.filter((c) => c.tier !== 'A'), 50);
    expect(options.map((o) => o.cardId[0])).toEqual(['s', 'b', 'c']);
  });

  it('is deterministic regardless of pool order', () => {
    const shuffled = [...pool].reverse();
    expect(dealOptions(createRng(9), shuffled, 50)).toEqual(dealOptions(createRng(9), pool, 50));
  });

  it('sums the cheapest price of each remaining slot', () => {
    const pools = Object.fromEntries(SLOTS.map((s) => [s, pool])) as Record<Slot, PoolCard[]>;
    const cheapest = cheapestBySlot(pools);
    expect(cheapest.QB).toBe(5);
    expect(minRestCost(['QB', 'RB', 'COACH'], cheapest)).toBe(15);
    expect(minRestCost([], cheapest)).toBe(0);
  });

  it('throws if a slot has no draftable cards', () => {
    const pools = Object.fromEntries(SLOTS.map((s) => [s, s === 'TE' ? [] : pool])) as Record<Slot, PoolCard[]>;
    expect(() => cheapestBySlot(pools)).toThrow(/TE/);
  });

  it('derives different seeds per round and for rerolls', () => {
    const seeds = new Set([dealSeed(7, 0, false), dealSeed(7, 1, false), dealSeed(7, 0, true)]);
    expect(seeds.size).toBe(3);
    expect(dealSeed(7, 3, false)).toBe(dealSeed(7, 3, false));
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/draft/__tests__/rules.test.ts`
Expected: FAIL, cannot find module `../rules`.

- [ ] **Step 3: Implement**

`web/lib/draft/rules.ts`:
```ts
import type { Rng } from '../engine/rng';
import { SLOTS, type Slot } from '../engine/types';
import type { DealtOption, PoolCard, Tier } from './types';

export const CAP = 110;
export const TIERS: readonly Tier[] = ['S', 'A', 'B', 'C'];

/** Fisher-Yates shuffle of the seven slots. */
export function shuffledSlots(rng: Rng): Slot[] {
  const order = [...SLOTS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function cheapestBySlot(pools: Record<Slot, PoolCard[]>): Record<Slot, number> {
  const out = {} as Record<Slot, number>;
  for (const slot of SLOTS) {
    if (pools[slot].length === 0) throw new Error(`No draftable cards for slot ${slot}`);
    out[slot] = Math.min(...pools[slot].map((c) => c.price));
  }
  return out;
}

export function minRestCost(rest: readonly Slot[], cheapest: Record<Slot, number>): number {
  return rest.reduce((sum, slot) => sum + cheapest[slot], 0);
}

const byId = (a: PoolCard, b: PoolCard) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * One card per tier (S, A, B, C), each drawn at random from that tier. The C card is drawn only from
 * cards costing at most `budget`, so the round always has an affordable option.
 */
export function dealOptions(rng: Rng, pool: readonly PoolCard[], budget: number): DealtOption[] {
  const options: DealtOption[] = [];
  for (const tier of TIERS) {
    const inTier = pool.filter((c) => c.tier === tier).sort(byId);
    if (inTier.length === 0) continue;
    let candidates = inTier;
    if (tier === 'C') {
      const affordable = inTier.filter((c) => c.price <= budget);
      candidates = affordable.length ? affordable : [inTier.reduce((min, c) => (c.price < min.price ? c : min))];
    }
    const card = rng.pick(candidates);
    options.push({ cardId: card.id, price: card.price });
  }
  return options;
}

/** Seed for a round's deal; a reroll gets a different stream. */
export function dealSeed(seed: number, round: number, reroll: boolean): number {
  return (seed ^ Math.imul(round + 1, 0x9e3779b1) ^ (reroll ? 0x5bd1e995 : 0)) >>> 0;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/draft/__tests__/rules.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/draft/rules.ts lib/draft/__tests__/rules.test.ts
git commit -m "Add draft rules: slot order, deals and affordability"
```

---

### Task 6: Team rating from the engine

**Files:**
- Create: `web/lib/draft/teamRating.ts`
- Test: `web/lib/draft/__tests__/teamRating.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/draft/__tests__/teamRating.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { fixtureCatalog } from '../../db/testing';
import { teamFromCards, teamRating, teamStrength } from '../teamRating';

describe('team rating', () => {
  it('matches the champion ratings computed by the Python data build', () => {
    const { cardList, championList } = fixtureCatalog();
    const byId = new Map(cardList.map((c) => [c.id, c]));
    expect(championList.length).toBeGreaterThan(0);
    for (const champ of championList) {
      const team = teamFromCards(
        champ.id,
        Object.values(champ.cards).map((id) => {
          const c = byId.get(id)!;
          return { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: c.scheme };
        }),
      );
      // Python rounds half-to-even and JS half-up, so compare the unrounded value.
      expect(Math.abs(teamStrength(team) - champ.teamRating)).toBeLessThanOrEqual(0.051);
      expect(teamRating(team)).toBe(Math.round(teamStrength(team) * 10) / 10);
    }
  });

  it('requires all seven slots', () => {
    expect(() => teamFromCards('x', [{ id: 'q', slot: 'QB', name: 'Q', rating: 80 }])).toThrow(/missing/i);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/draft/__tests__/teamRating.test.ts`
Expected: FAIL, cannot find module `../teamRating`.

- [ ] **Step 3: Implement**

`web/lib/draft/teamRating.ts`:
```ts
import { defenseStrength, offenseStrength } from '../engine/strength';
import { SLOTS, type EngineCard, type Slot, type Team } from '../engine/types';

export function teamFromCards(id: string, list: EngineCard[]): Team {
  const cards = {} as Record<Slot, EngineCard>;
  for (const c of list) cards[c.slot] = c;
  const missing = SLOTS.filter((s) => !cards[s]);
  if (missing.length) throw new Error(`Team ${id} is missing ${missing.join(', ')}`);
  return { id, cards };
}

/** Average of offense and defense strength, exactly as the engine computes them. */
export function teamStrength(team: Team): number {
  return (offenseStrength(team) + defenseStrength(team)) / 2;
}

export function teamRating(team: Team): number {
  return Math.round(teamStrength(team) * 10) / 10;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/draft/__tests__/teamRating.test.ts`
Expected: PASS (2 tests). If the first test fails, compare the formula with `data/playdynasty_data/strength.py` and report the difference instead of loosening the tolerance.

- [ ] **Step 5: Commit**

```bash
git add lib/draft/teamRating.ts lib/draft/__tests__/teamRating.test.ts
git commit -m "Compute team ratings with the engine"
```

---

### Task 7: Draft service

**Files:**
- Create: `web/lib/draft/service.ts`
- Test: `web/lib/draft/__tests__/service.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/draft/__tests__/service.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cardStats, players, teams } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { SLOTS } from '../../engine/types';
import { CAP } from '../rules';
import { DraftError, getDraft, pickCard, rerollOptions, startDraft } from '../service';
import type { DraftView } from '../view';

const NOW = new Date('2026-12-01T15:00:00Z');
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = await seededTestDb();
  await db.insert(players).values([{ id: P1 }, { id: P2 }]);
  return db;
}

function cheapestAffordable(view: DraftView) {
  return [...view.options].filter((o) => o.affordable).sort((a, b) => a.price - b.price)[0];
}

describe('draft service', () => {
  it('starts a draft with a full slot order and an affordable deal', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 1234);
    expect(view.status).toBe('active');
    expect([...view.slotOrder].sort()).toEqual([...SLOTS].sort());
    expect(view.currentSlot).toBe(view.slotOrder[0]);
    expect(view.capLeft).toBe(CAP);
    expect(view.options.length).toBeGreaterThan(0);
    expect(view.options.length).toBeLessThanOrEqual(4);
    expect(view.options.some((o) => o.affordable)).toBe(true);
    for (const o of view.options) {
      expect(o.slot).toBe(view.currentSlot);
      expect(o).not.toHaveProperty('rating');
    }
  });

  it('resumes the active draft instead of starting another', async () => {
    const db = await setup();
    const a = await startDraft(db, P1, NOW, 1);
    const b = await startDraft(db, P1, NOW, 2);
    expect(b.id).toBe(a.id);
  });

  it('is deterministic for a seed', async () => {
    const db1 = await setup();
    const db2 = await setup();
    const a = await startDraft(db1, P1, NOW, 77);
    const b = await startDraft(db2, P1, NOW, 77);
    expect(b.slotOrder).toEqual(a.slotOrder);
    expect(b.options.map((o) => o.id)).toEqual(a.options.map((o) => o.id));
  });

  it('records offers and picks for the market', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 5);
    const choice = cheapestAffordable(view);
    await pickCard(db, P1, view.id, choice.id);
    const [row] = await db
      .select()
      .from(cardStats)
      .where(and(eq(cardStats.cardId, choice.id), eq(cardStats.week, '2026-11-30')));
    expect(row.offers).toBeGreaterThanOrEqual(1);
    expect(row.picks).toBe(1);
  });

  it('reveals the rating after a pick and moves to the next slot', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 9);
    const choice = cheapestAffordable(view);
    const next = await pickCard(db, P1, view.id, choice.id);
    expect(next.round).toBe(1);
    expect(next.capLeft).toBe(CAP - choice.price);
    expect(next.picks[0].id).toBe(choice.id);
    expect(next.picks[0].rating).toBeGreaterThanOrEqual(40);
    expect(next.currentSlot).toBe(view.slotOrder[1]);
  });

  it('rejects cards that are not on offer', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 3);
    await expect(pickCard(db, P1, view.id, 'QB-1900-NOPE')).rejects.toMatchObject({ status: 400 });
  });

  it('allows one reroll per draft', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 11);
    const rerolled = await rerollOptions(db, P1, view.id);
    expect(rerolled.rerollAvailable).toBe(false);
    expect(rerolled.currentSlot).toBe(view.currentSlot);
    await expect(rerollOptions(db, P1, view.id)).rejects.toMatchObject({ status: 409 });
  });

  it('completes after seven picks and saves the team', async () => {
    const db = await setup();
    let view = await startDraft(db, P1, NOW, 21);
    for (let i = 0; i < SLOTS.length; i++) view = await pickCard(db, P1, view.id, cheapestAffordable(view).id);
    expect(view.status).toBe('complete');
    expect(view.currentSlot).toBeNull();
    expect(view.options).toEqual([]);
    expect(view.capLeft).toBeGreaterThanOrEqual(0);
    expect(new Set(view.picks.map((p) => p.slot)).size).toBe(7);
    expect(view.teamRating).toBeGreaterThan(30);
    const [team] = await db.select().from(teams).where(eq(teams.draftId, view.id));
    expect(team.teamRating).toBe(view.teamRating);
    await expect(pickCard(db, P1, view.id, 'anything')).rejects.toMatchObject({ status: 409 });
    const fresh = await startDraft(db, P1, NOW, 22);
    expect(fresh.id).not.toBe(view.id);
  });

  it('hides other players drafts', async () => {
    const db = await setup();
    const view = await startDraft(db, P1, NOW, 8);
    await expect(getDraft(db, P2, view.id)).rejects.toBeInstanceOf(DraftError);
    await expect(getDraft(db, P2, view.id)).rejects.toMatchObject({ status: 404 });
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/draft/__tests__/service.test.ts`
Expected: FAIL, cannot find module `../service`.

- [ ] **Step 3: Implement**

`web/lib/draft/service.ts`:
```ts
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, cardStats, drafts, teams } from '../db/schema';
import { createRng } from '../engine/rng';
import { SLOTS, type Scheme, type Slot } from '../engine/types';
import { loadPools } from '../market/service';
import { weekKey } from '../market/week';
import { CAP, cheapestBySlot, dealOptions, dealSeed, minRestCost, shuffledSlots } from './rules';
import { teamFromCards, teamRating } from './teamRating';
import type { DealtOption, DraftPick } from './types';
import type { CardFace, DraftView } from './view';

export class DraftError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DraftError';
  }
}

type DraftRow = typeof drafts.$inferSelect;
type CardRow = typeof cards.$inferSelect;
type DealState = Pick<DraftRow, 'seed' | 'week' | 'slotOrder' | 'round' | 'capLeft'>;

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; // fits a Postgres integer
}

async function bumpStats(db: Db, week: string, cardIds: string[], field: 'offers' | 'picks'): Promise<void> {
  if (cardIds.length === 0) return;
  const column = field === 'offers' ? cardStats.offers : cardStats.picks;
  await db
    .insert(cardStats)
    .values(cardIds.map((cardId) => ({ cardId, week, offers: field === 'offers' ? 1 : 0, picks: field === 'picks' ? 1 : 0 })))
    .onConflictDoUpdate({ target: [cardStats.cardId, cardStats.week], set: { [field]: sql`${column} + 1` } });
}

/** Deals the current round and records the offers. */
async function deal(db: Db, state: DealState, reroll: boolean): Promise<{ options: DealtOption[]; budget: number }> {
  const pools = await loadPools(db, state.week);
  const slot = state.slotOrder[state.round];
  const budget = state.capLeft - minRestCost(state.slotOrder.slice(state.round + 1), cheapestBySlot(pools));
  const options = dealOptions(createRng(dealSeed(state.seed, state.round, reroll)), pools[slot], budget);
  await bumpStats(db, state.week, options.map((o) => o.cardId), 'offers');
  return { options, budget };
}

function face(c: CardRow): CardFace {
  return {
    id: c.id,
    slot: c.slot,
    name: c.name,
    cityLabel: c.cityLabel,
    season: c.season,
    tier: c.tier,
    statLine: c.statLine,
    colors: c.colors,
    scheme: c.scheme,
  };
}

async function buildView(db: Db, row: DraftRow): Promise<DraftView> {
  const ids = [...row.options.map((o) => o.cardId), ...row.picks.map((p) => p.cardId)];
  const rows = ids.length ? await db.select().from(cards).where(inArray(cards.id, ids)) : [];
  const byId = new Map(rows.map((c) => [c.id, c]));
  let teamId: string | null = null;
  let rating: number | null = null;
  if (row.status === 'complete') {
    const [team] = await db.select().from(teams).where(eq(teams.draftId, row.id));
    teamId = team?.id ?? null;
    rating = team?.teamRating ?? null;
  }
  return {
    id: row.id,
    status: row.status,
    slotOrder: row.slotOrder,
    round: row.round,
    currentSlot: row.status === 'active' ? row.slotOrder[row.round] : null,
    cap: CAP,
    capLeft: row.capLeft,
    rerollAvailable: row.status === 'active' && !row.rerollUsed,
    options: row.options.map((o) => ({ ...face(byId.get(o.cardId)!), price: o.price, affordable: o.price <= row.budget })),
    picks: row.picks.map((p) => ({ ...face(byId.get(p.cardId)!), price: p.price, rating: byId.get(p.cardId)!.rating })),
    teamId,
    teamRating: rating,
  };
}

async function findDraft(db: Db, playerId: string, draftId: string, lock: boolean): Promise<DraftRow> {
  const query = db.select().from(drafts).where(and(eq(drafts.id, draftId), eq(drafts.playerId, playerId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw new DraftError(404, 'Draft not found');
  return row;
}

async function lockActiveDraft(db: Db, playerId: string, draftId: string): Promise<DraftRow> {
  const row = await findDraft(db, playerId, draftId, true);
  if (row.status !== 'active') throw new DraftError(409, 'This draft is already complete');
  return row;
}

/** Returns the player's active draft, or starts a new one. */
export async function startDraft(db: Db, playerId: string, now = new Date(), seed = randomSeed()): Promise<DraftView> {
  const [active] = await db
    .select()
    .from(drafts)
    .where(and(eq(drafts.playerId, playerId), eq(drafts.status, 'active')))
    .limit(1);
  if (active) return buildView(db, active);
  const state: DealState = { seed, week: weekKey(now), slotOrder: shuffledSlots(createRng(seed)), round: 0, capLeft: CAP };
  const { options, budget } = await deal(db, state, false);
  const [row] = await db
    .insert(drafts)
    .values({ ...state, playerId, budget, options, picks: [], rerollUsed: false, status: 'active' })
    .returning();
  return buildView(db, row);
}

export async function getDraft(db: Db, playerId: string, draftId: string): Promise<DraftView> {
  return buildView(db, await findDraft(db, playerId, draftId, false));
}

export async function pickCard(db: Db, playerId: string, draftId: string, cardId: string): Promise<DraftView> {
  return db.transaction(async (tx) => {
    const draft = await lockActiveDraft(tx, playerId, draftId);
    const option = draft.options.find((o) => o.cardId === cardId);
    if (!option) throw new DraftError(400, 'That card is not on offer');
    if (option.price > draft.budget) throw new DraftError(400, 'Not enough cap left for that card');

    const slot: Slot = draft.slotOrder[draft.round];
    const picks: DraftPick[] = [...draft.picks, { slot, cardId, price: option.price }];
    const capLeft = draft.capLeft - option.price;
    const round = draft.round + 1;
    await bumpStats(tx, draft.week, [cardId], 'picks');

    if (round === SLOTS.length) {
      const picked = await tx.select().from(cards).where(inArray(cards.id, picks.map((p) => p.cardId)));
      const team = teamFromCards(
        draft.id,
        picked.map((c) => ({ id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined })),
      );
      await tx.insert(teams).values({
        playerId,
        draftId: draft.id,
        cards: Object.fromEntries(picks.map((p) => [p.slot, p.cardId])) as Record<Slot, string>,
        prices: Object.fromEntries(picks.map((p) => [p.slot, p.price])) as Record<Slot, number>,
        teamRating: teamRating(team),
      });
      await tx
        .update(drafts)
        .set({ picks, capLeft, round, options: [], budget: 0, status: 'complete', completedAt: new Date() })
        .where(eq(drafts.id, draft.id));
    } else {
      const { options, budget } = await deal(tx, { ...draft, round, capLeft }, false);
      await tx.update(drafts).set({ picks, capLeft, round, options, budget }).where(eq(drafts.id, draft.id));
    }
    return buildView(tx, await findDraft(tx, playerId, draft.id, false));
  });
}

export async function rerollOptions(db: Db, playerId: string, draftId: string): Promise<DraftView> {
  return db.transaction(async (tx) => {
    const draft = await lockActiveDraft(tx, playerId, draftId);
    if (draft.rerollUsed) throw new DraftError(409, 'You already used your reroll');
    const { options, budget } = await deal(tx, draft, true);
    await tx.update(drafts).set({ options, budget, rerollUsed: true }).where(eq(drafts.id, draft.id));
    return buildView(tx, await findDraft(tx, playerId, draft.id, false));
  });
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/draft && npx tsc --noEmit && npm run lint`
Expected: PASS (all lib/draft tests). If `tx` is not assignable to `Db`, cast once at the call (`tx as unknown as Db`) inside the transaction callback and note it in your report; do not change the `Db` type.

- [ ] **Step 5: Commit**

```bash
git add lib/draft/service.ts lib/draft/__tests__/service.test.ts
git commit -m "Add draft service: start, pick, reroll and finish"
```

---

### Task 8: Player cookie and API routes

**Files:**
- Create: `web/lib/player.ts`, `web/lib/http.ts`, `web/app/api/drafts/route.ts`, `web/app/api/drafts/[id]/route.ts`, `web/app/api/drafts/[id]/pick/route.ts`, `web/app/api/drafts/[id]/reroll/route.ts`, `web/app/api/market/route.ts`
- Test: `web/lib/__tests__/http.test.ts`

- [ ] **Step 1: Write the failing test**

`web/lib/__tests__/http.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { DraftError } from '../draft/service';
import { errorResponse, isUuid } from '../http';

describe('http helpers', () => {
  it('maps DraftError to its status', async () => {
    const res = errorResponse(new DraftError(409, 'done'));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'done' });
  });

  it('hides unexpected errors behind a 500', async () => {
    const res = errorResponse(new Error('secret details'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong' });
  });

  it('recognises UUIDs', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run lib/__tests__/http.test.ts`
Expected: FAIL, cannot find module `../http`.

- [ ] **Step 3: Implement the helpers**

`web/lib/http.ts`:
```ts
import { DraftError } from './draft/service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function errorResponse(err: unknown): Response {
  if (err instanceof DraftError) return Response.json({ error: err.message }, { status: err.status });
  console.error(err);
  return Response.json({ error: 'Something went wrong' }, { status: 500 });
}
```

`web/lib/player.ts`:
```ts
import { cookies } from 'next/headers';
import type { Db } from './db/client';
import { players } from './db/schema';
import { isUuid } from './http';

export const PLAYER_COOKIE = 'pd_player';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** The anonymous player for this browser; creates the cookie and row on first use. Route handlers only. */
export async function currentPlayerId(db: Db): Promise<string> {
  const store = await cookies();
  let id = store.get(PLAYER_COOKIE)?.value;
  if (!id || !isUuid(id)) {
    id = crypto.randomUUID();
    store.set(PLAYER_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: ONE_YEAR,
      path: '/',
    });
  }
  await db.insert(players).values({ id }).onConflictDoNothing();
  return id;
}
```

- [ ] **Step 4: Route handlers**

`web/app/api/drafts/route.ts`:
```ts
import { getDb } from '@/lib/db/client';
import { startDraft } from '@/lib/draft/service';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

export async function POST() {
  try {
    const db = getDb();
    return Response.json(await startDraft(db, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
```

`web/app/api/drafts/[id]/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError, getDraft } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/drafts/[id]'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const db = getDb();
    return Response.json(await getDraft(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```

`web/app/api/drafts/[id]/pick/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { DraftError, pickCard } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

const Body = z.object({ cardId: z.string().min(1).max(80) });

export async function POST(req: NextRequest, ctx: RouteContext<'/api/drafts/[id]/pick'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new DraftError(400, 'Send { cardId }');
    const db = getDb();
    return Response.json(await pickCard(db, await currentPlayerId(db), id, parsed.data.cardId));
  } catch (err) {
    return errorResponse(err);
  }
}
```

`web/app/api/drafts/[id]/reroll/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError, rerollOptions } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/drafts/[id]/reroll'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const db = getDb();
    return Response.json(await rerollOptions(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
```

`web/app/api/market/route.ts`:
```ts
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError } from '@/lib/draft/service';
import { SLOTS, type Slot } from '@/lib/engine/types';
import { errorResponse } from '@/lib/http';
import { marketMovers } from '@/lib/market/service';

export async function GET(req: NextRequest) {
  try {
    const slot = (req.nextUrl.searchParams.get('slot') ?? 'QB').toUpperCase();
    if (!(SLOTS as readonly string[]).includes(slot)) throw new DraftError(400, 'Unknown slot');
    return Response.json(await marketMovers(getDb(), slot as Slot));
  } catch (err) {
    return errorResponse(err);
  }
}
```

- [ ] **Step 5: Run tests, lint, typecheck and build**

Run: `npx vitest run lib/__tests__/http.test.ts && npm run build && npx tsc --noEmit && npm run lint`
Expected: tests pass; build succeeds without `DATABASE_URL` (routes only touch the database at request time). `RouteContext` is a global type that Next.js generates during `next build`/`next dev`, so run the build before `tsc`. If it is still not recognized, check `route.md` in the Next.js docs for the correct way to type it in this version and follow it.

- [ ] **Step 6: Commit**

```bash
git add lib/player.ts lib/http.ts lib/__tests__/http.test.ts app/api
git commit -m "Add player cookie and draft and market API routes"
```

---

### Task 9: Arcade card and draft screen

**Files:**
- Create: `web/app/draft/ArcadeCard.tsx`, `web/app/draft/draft.module.css`, `web/app/draft/page.tsx`

The look was approved during design: arcade pixel style, each card in its team's colors pushed to neon (`colors.primary`, `.secondary`, `.accent` from the card), a tier badge (S gold and blinking, A pink, B blue, C green), price top right, stat line, and the rating shown as `??` until the card is picked.

- [ ] **Step 1: Styles**

`web/app/draft/draft.module.css`:
```css
.screen { max-width: 1100px; margin: 0 auto; padding: 24px 16px 48px; }
.title { color: var(--pink); text-shadow: 0 0 10px var(--pink); font-size: 18px; margin: 0 0 16px; }
.hud { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; margin-bottom: 20px; font-size: 10px; }
.cap { color: var(--yellow); }
.capBar { width: 220px; height: 10px; border: 2px solid var(--yellow); margin-top: 6px; }
.capFill { height: 100%; background: var(--yellow); box-shadow: 0 0 8px var(--yellow); }
.slots { display: flex; gap: 6px; flex-wrap: wrap; }
.slot { border: 2px solid #3a3a6a; padding: 6px 8px; font-size: 8px; color: #9aa; }
.slotCurrent { border-color: var(--pink); color: var(--pink); box-shadow: 0 0 8px var(--pink); }
.slotDone { border-color: var(--blue); color: var(--blue); }
.prompt { font-size: 12px; margin: 8px 0 16px; color: var(--text); }
.row { display: flex; flex-wrap: wrap; gap: 16px; justify-content: center; }
.actions { display: flex; gap: 12px; justify-content: center; margin-top: 20px; }
.button { font-family: inherit; font-size: 10px; padding: 10px 14px; background: transparent; color: var(--yellow); border: 3px solid var(--yellow); cursor: pointer; }
.button:disabled { opacity: 0.4; cursor: not-allowed; }
.error { color: #ff5a5a; font-size: 10px; text-align: center; margin-top: 12px; }
.summary { text-align: center; }
.summary h2 { color: var(--yellow); font-size: 16px; text-shadow: 0 0 10px var(--yellow); }
.rating { font-size: 28px; color: var(--pink); text-shadow: 0 0 12px var(--pink); margin: 12px 0 20px; }

.card {
  width: 190px; min-height: 270px; position: relative; box-sizing: border-box; padding: 0; text-align: left;
  font-family: inherit; color: var(--text); background: #0b0b1e; border: 4px solid var(--card-a);
  background-image: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 3px);
  box-shadow: 0 0 14px var(--card-a) inset, 0 0 10px var(--card-a);
}
button.card { cursor: pointer; }
button.card:hover:not(:disabled) { transform: translateY(-3px); }
button.card:disabled { opacity: 0.35; cursor: not-allowed; }
.cardTop { display: flex; justify-content: space-between; padding: 9px; font-size: 9px; color: var(--card-c); }
.photo { margin: 0 9px; height: 92px; background: #15153a; display: flex; align-items: flex-end; justify-content: center; border: 3px solid var(--card-b); }
.silhouette { width: 36px; height: 72px; background: var(--card-b); box-shadow: 6px 0 0 var(--card-b), -6px 0 0 var(--card-b); }
.name { padding: 10px 9px 4px; font-size: 10px; color: var(--card-a); line-height: 1.4; }
.team { padding: 0 9px; font-size: 7px; color: #9aa; }
.stats { padding: 9px; font-size: 7px; line-height: 1.8; color: var(--card-c); }
.scheme { padding: 0 9px; font-size: 7px; color: var(--card-b); }
.bottom { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 8px; }
.ratingTag { color: var(--yellow); }
.tier { padding: 4px 5px; color: #0b0b1e; }
.tierS { background: #ffe23d; box-shadow: 0 0 8px #ffe23d; animation: blink 1.2s steps(2) infinite; }
.tierA { background: #ff2e88; }
.tierB { background: #39d0ff; }
.tierC { background: #7dff8a; }
@keyframes blink { 50% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) { .tierS { animation: none; } }
```

- [ ] **Step 2: Card component**

`web/app/draft/ArcadeCard.tsx`:
```tsx
import type { CSSProperties } from 'react';
import type { CardFace } from '@/lib/draft/view';
import styles from './draft.module.css';

const SLOT_LABEL: Record<string, string> = { DST: 'D/ST', COACH: 'COACH' };
const SCHEME_LABEL: Record<string, string> = {
  AIR_RAID: 'AIR RAID', GROUND_POUND: 'GROUND & POUND', BALANCED: 'BALANCED', DEFENSIVE: 'DEFENSIVE',
};
const TIER_CLASS = { S: styles.tierS, A: styles.tierA, B: styles.tierB, C: styles.tierC };

interface Props {
  card: CardFace;
  price: number;
  rating?: number | null;
  disabled?: boolean;
  onPick?: () => void;
}

export function ArcadeCard({ card, price, rating = null, disabled = false, onPick }: Props) {
  const style = {
    '--card-a': card.colors.primary,
    '--card-b': card.colors.secondary,
    '--card-c': card.colors.accent,
  } as CSSProperties;
  const label = `${card.name}, ${card.cityLabel} ${card.season}, tier ${card.tier}, $${price}`;
  const body = (
    <>
      <div className={styles.cardTop}>
        <span>{SLOT_LABEL[card.slot] ?? card.slot}</span>
        <span>${price}</span>
      </div>
      <div className={styles.photo} aria-hidden="true">
        <div className={styles.silhouette} />
      </div>
      <div className={styles.name}>{card.name.toUpperCase()}</div>
      <div className={styles.team}>
        {card.cityLabel.toUpperCase()} &apos;{String(card.season % 100).padStart(2, '0')}
      </div>
      <div className={styles.stats}>{card.statLine}</div>
      {card.scheme && <div className={styles.scheme}>{SCHEME_LABEL[card.scheme] ?? card.scheme}</div>}
      <div className={styles.bottom}>
        <span className={styles.ratingTag}>{rating === null ? 'OVR ??' : `OVR ${rating}`}</span>
        <span className={`${styles.tier} ${TIER_CLASS[card.tier]}`}>{card.tier}</span>
      </div>
    </>
  );
  if (!onPick) {
    return (
      <div className={styles.card} style={style} aria-label={label}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" className={styles.card} style={style} disabled={disabled} onClick={onPick} aria-label={`Pick ${label}`}>
      {body}
    </button>
  );
}
```

- [ ] **Step 3: Draft page**

`web/app/draft/page.tsx`:
```tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DraftView } from '@/lib/draft/view';
import { ArcadeCard } from './ArcadeCard';
import styles from './draft.module.css';

const SLOT_LABEL: Record<string, string> = { DST: 'D/ST' };

async function send(url: string, body?: unknown): Promise<DraftView> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong');
  return data;
}

export default function DraftPage() {
  const [view, setView] = useState<DraftView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    send('/api/drafts')
      .then((v) => alive && setView(v))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function run(action: () => Promise<DraftView>) {
    setBusy(true);
    setError(null);
    action()
      .then(setView)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }

  if (!view) {
    return (
      <main className={styles.screen}>
        <h1 className={styles.title}>DRAFT</h1>
        <p className={styles.prompt}>{error ?? 'LOADING...'}</p>
      </main>
    );
  }

  const spent = view.cap - view.capLeft;
  const pickedSlots = new Set(view.picks.map((p) => p.slot));

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>DRAFT</h1>
      <div className={styles.hud}>
        <div className={styles.cap}>
          CAP LEFT ${view.capLeft} / ${view.cap}
          <div className={styles.capBar}>
            <div className={styles.capFill} style={{ width: `${(view.capLeft / view.cap) * 100}%` }} />
          </div>
        </div>
        <div className={styles.slots} aria-label="Draft order">
          {view.slotOrder.map((slot) => (
            <span
              key={slot}
              className={`${styles.slot} ${slot === view.currentSlot ? styles.slotCurrent : ''} ${pickedSlots.has(slot) ? styles.slotDone : ''}`}
            >
              {SLOT_LABEL[slot] ?? slot}
            </span>
          ))}
        </div>
      </div>

      {view.status === 'active' && view.currentSlot && (
        <>
          <p className={styles.prompt}>PICK YOUR {SLOT_LABEL[view.currentSlot] ?? view.currentSlot}</p>
          <div className={styles.row}>
            {view.options.map((o) => (
              <ArcadeCard
                key={o.id}
                card={o}
                price={o.price}
                disabled={busy || !o.affordable}
                onPick={() => run(() => send(`/api/drafts/${view.id}/pick`, { cardId: o.id }))}
              />
            ))}
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              disabled={busy || !view.rerollAvailable}
              onClick={() => run(() => send(`/api/drafts/${view.id}/reroll`))}
            >
              {view.rerollAvailable ? 'REROLL (1 LEFT)' : 'REROLL USED'}
            </button>
          </div>
        </>
      )}

      {view.status === 'complete' && (
        <div className={styles.summary}>
          <h2>TEAM COMPLETE</h2>
          <div className={styles.rating}>TEAM {view.teamRating?.toFixed(1)}</div>
          <p className={styles.prompt}>SPENT ${spent} OF ${view.cap}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled>
              CHAMPIONS GAUNTLET: COMING SOON
            </button>
            <button type="button" className={styles.button} disabled={busy} onClick={() => run(() => send('/api/drafts'))}>
              DRAFT AGAIN
            </button>
          </div>
        </div>
      )}

      {view.picks.length > 0 && (
        <>
          <p className={styles.prompt}>YOUR TEAM</p>
          <div className={styles.row}>
            {view.picks.map((p) => (
              <ArcadeCard key={p.id} card={p} price={p.price} rating={p.rating} />
            ))}
          </div>
        </>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <Link className={styles.button} href="/market">MARKET</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
```

- [ ] **Step 4: Lint, typecheck and build**

Run: `npx tsc --noEmit && npm run lint && npm run build`
Expected: clean. If the React lint rules flag the effect, keep the pattern of setting state only inside the promise callbacks (as written) and report the exact rule.

- [ ] **Step 5: Commit**

```bash
git add app/draft
git commit -m "Add arcade draft screen"
```

---

### Task 10: Market page and home links

**Files:**
- Create: `web/app/market/page.tsx`
- Modify: `web/app/page.tsx`, `web/app/globals.css`

- [ ] **Step 1: Market page**

`web/app/market/page.tsx`:
```tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Mover } from '@/lib/market/service';
import { ArcadeCard } from '../draft/ArcadeCard';
import styles from '../draft/draft.module.css';

const SLOTS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const;
const SLOT_LABEL: Record<string, string> = { DST: 'D/ST' };

interface Movers {
  week: string;
  risers: Mover[];
  fallers: Mover[];
}

export default function MarketPage() {
  const [slot, setSlot] = useState<(typeof SLOTS)[number]>('QB');
  const [data, setData] = useState<Movers | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/market?slot=${slot}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Something went wrong');
        return body as Movers;
      })
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [slot]);

  const list = (title: string, movers: Mover[]) => (
    <>
      <p className={styles.prompt}>{title}</p>
      {movers.length === 0 ? (
        <p className={styles.prompt}>NO CHANGES THIS WEEK</p>
      ) : (
        <div className={styles.row}>
          {movers.map((m) => (
            <div key={m.id}>
              <ArcadeCard card={m} price={m.price} />
              <p className={styles.prompt}>
                {m.change > 0 ? '+' : ''}
                {m.change} (WAS ${m.previousPrice})
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  );

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>MARKET{data ? ` - WEEK OF ${data.week}` : ''}</h1>
      <div className={styles.slots} role="tablist" aria-label="Position">
        {SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={s === slot}
            className={`${styles.slot} ${s === slot ? styles.slotCurrent : ''}`}
            onClick={() => setSlot(s)}
          >
            {SLOT_LABEL[s] ?? s}
          </button>
        ))}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {data && list('BIGGEST RISERS', data.risers)}
      {data && list('BIGGEST FALLERS', data.fallers)}
      <div className={styles.actions}>
        <Link className={styles.button} href="/draft">DRAFT</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
```
Note: this page imports only the `Mover` type from the market service, so no server code is bundled into the browser. If the build complains that a server-only module is imported by a client component, move `Mover` into `lib/draft/view.ts` and import it from there in both files.

- [ ] **Step 2: Home page links**

Replace `web/app/page.tsx`:
```tsx
import Link from 'next/link';

export default function Home() {
  return (
    <main className="home">
      <h1>PLAYDYNASTY</h1>
      <p>DRAFT THE GREATEST TEAM EVER. BEAT THE CHAMPIONS.</p>
      <nav className="homeNav">
        <Link href="/draft">DRAFT</Link>
        <Link href="/market">MARKET</Link>
      </nav>
    </main>
  );
}
```
Append to `web/app/globals.css`:
```css
.homeNav { display: flex; gap: 16px; }
.homeNav a { color: var(--yellow); border: 3px solid var(--yellow); padding: 12px 16px; font-size: 12px; text-decoration: none; }
.homeNav a:hover { box-shadow: 0 0 10px var(--yellow); }
```

- [ ] **Step 3: Lint, typecheck, test and build**

Run: `npx tsc --noEmit && npm run lint && npm test && npm run build`
Expected: all clean.

- [ ] **Step 4: Commit**

```bash
git add app/market app/page.tsx app/globals.css
git commit -m "Add market page and home navigation"
```

---

### Task 11: Run it locally end to end

**Files:**
- Create: `web/.env.local` (not committed; `.env*` is ignored)

- [ ] **Step 1: Database**

```bash
docker compose up -d db
cp .env.example .env.local
export DATABASE_URL=postgres://playdynasty:playdynasty@localhost:5433/playdynasty
npm run db:migrate
npm run db:seed
```
Expected: "Migrations applied", then "Loaded 6416 cards and 27 champions" (the counts from `data/out`).

- [ ] **Step 2: Play a draft**

Run `npm run dev`, open `http://localhost:3000/draft`, and play a full draft: check the cap meter, the slot tracker, disabled unaffordable cards, the reroll, ratings revealed after each pick, and the TEAM COMPLETE screen with a team rating. Refresh mid-draft and confirm it resumes. Then open `/market` (it will say no changes until the job has run on real stats).

- [ ] **Step 3: Market job smoke test**

Run: `npm run market:update`
Expected: `Market week <date>: 0 prices changed` (no previous-week stats yet).

- [ ] **Step 4: Report**

Report what you checked, with screenshots if your tools allow, and any bug found. Fix bugs with a failing test first where possible, then commit each fix separately.

---

### Task 12: Spec touch-up, push and pull request

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`

- [ ] **Step 1: Record the decisions**

In section 5 ("The draft"), add after the existing bullets:
```markdown
- Implementation details: each draft stores a random seed; the slot order and every deal are derived from it, so a draft can be reproduced. Each dealt option's price is stored with the draft (prices are locked when dealt), along with the round's budget: the most the pick may cost so the remaining slots can still be filled with their cheapest cards. The C-tier option is always drawn from cards within that budget. A tier with no draftable cards for the slot is skipped.
- A player has at most one active draft; starting a draft resumes it.
```
In section 6 ("The salary market"), replace the formula bullets with:
```markdown
- A market week starts Monday 06:00 America/New_York and is keyed by that Monday's date.
- The weekly job reprices every card with 20 or more offers in the previous week toward `base × (1 + 2 × (pickRate − 0.25))`, moving at most $3 and staying within `[ceil(0.8 × base), floor(1.2 × base)]` (never below $1). It writes a price row only when the price changes; a card's current price is its latest row at or before the week, otherwise its base price.
```
In section 10, update the `drafts` and `teams` rows of the tables list:
```markdown
| `drafts` | id, player, market week, seed, slot order, round, cap left, budget, reroll used, dealt options with locked prices, picks, status |
| `teams` | id, player, draft, 7 card ids, prices paid, team rating (engine strength) |
```

- [ ] **Step 2: Full check, push and PR**

From `web/`: `npm run lint && npx tsc --noEmit && npm test && npm run build` — all pass. Then from the repo root:
```bash
git add docs
git commit -m "Spec: draft and market implementation details"
git push -u origin plan-3-draft
gh pr create --base main --title "PlayDynasty Plan 3: draft and market" --body "Implements docs/superpowers/plans/2026-11-29-plan-3-draft-and-market.md: Postgres schema and migrations (Drizzle), catalog loader, anonymous player cookie, draft service and API (seeded deals, cap and affordability, reroll, hidden ratings, saved team with engine rating), weekly market repricing job and movers, arcade draft and market screens."
```
If `plan-2-data` has not been merged into `main` yet, open the PR against `plan-2-data` instead (`--base plan-2-data`).
