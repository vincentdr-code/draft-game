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
