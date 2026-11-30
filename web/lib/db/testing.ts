import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { CardJson, ChampionJson } from '../cards/catalog';
import { loadCatalog } from '../cards/load';
import type { Db } from './client';
import * as schema from './schema';
import { champions } from './schema';

/** A fresh in-memory Postgres with all migrations applied. */
export async function createTestDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  return db as unknown as Db;
}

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

/** The fixture has two champions; a Gauntlet needs eight. Adds copies of the first with rising ratings. */
export async function addTestChampions(db: Db, count: number): Promise<void> {
  const [first] = fixtureCatalog().championList;
  await db.insert(champions).values(
    Array.from({ length: count }, (_, i) => ({
      ...first,
      id: `CHAMP-TEST-${String(i).padStart(2, '0')}`,
      name: `Test '${String(i).padStart(2, '0')}`,
      teamRating: 60 + i,
    })),
  );
}
