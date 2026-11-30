import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, champions, type CardColors } from '../db/schema';
import { teamFromCards } from '../draft/teamRating';
import { SLOTS, type Scheme, type Slot, type Team } from '../engine/types';
import type { Opponent } from './types';

/** An engine team built from card ids, plus the QB card's colors for the scoreboard. */
export async function loadTeam(db: Db, id: string, cardIds: Record<Slot, string>): Promise<{ team: Team; colors: CardColors }> {
  const wanted = SLOTS.map((s) => cardIds[s]);
  const rows = await db.select().from(cards).where(inArray(cards.id, wanted));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = wanted.filter((w) => !byId.has(w));
  if (missing.length) throw new Error(`Team ${id} is missing cards ${missing.join(', ')}`);
  const team = teamFromCards(
    id,
    wanted.map((w) => {
      const c = byId.get(w)!;
      return { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined };
    }),
  );
  return { team, colors: byId.get(cardIds.QB)!.colors };
}

export async function championOpponent(db: Db, championId: string): Promise<Opponent> {
  const [champ] = await db.select().from(champions).where(eq(champions.id, championId));
  if (!champ) throw new Error(`Unknown champion ${championId}`);
  const { team, colors } = await loadTeam(db, champ.id, champ.cards);
  return {
    kind: 'champion',
    id: champ.id,
    name: champ.name.toUpperCase(),
    subtitle: champ.title,
    teamRating: champ.teamRating,
    colors,
    team,
  };
}
