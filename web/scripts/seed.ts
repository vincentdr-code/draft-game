import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CardJson, ChampionJson } from '../lib/cards/catalog';
import { loadCatalog } from '../lib/cards/load';
import { getDb } from '../lib/db/client';

async function main() {
  // The data build writes to the repo's data/out; the Docker image keeps the same layout.
  const outDir = process.env.SEED_DATA_DIR ?? path.join(process.cwd(), '..', 'data', 'out');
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
