import { and, eq, gte, inArray, lt, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, players, runs, teams } from '../db/schema';
import { CAP, cheapestBySlot, dealOptions, minRestCost, shuffledSlots } from '../draft/rules';
import { teamRating } from '../draft/teamRating';
import type { PoolCard } from '../draft/types';
import type { Rng } from '../engine/rng';
import { SLOTS, type Scheme, type Slot, type Team } from '../engine/types';
import { loadPools } from '../market/service';
import { loadTeam } from './teams';
import type { Opponent } from './types';

export const BAND_FULL_SIZE = 20;
const BOT_CANDIDATES = 40;
const BOT_NAMES = ['BLITZ', 'GRIDIRON', 'HAIL MARY', 'RED ZONE', 'IRON CURTAIN', 'PLAY ACTION'];

export function bandFor(wins: number): { min: number; max: number } {
  const n = Math.min(wins, 8);
  return { min: n === 0 ? 0 : 62 + 3 * n, max: n >= 8 ? Infinity : 65 + 3 * n };
}

/** One draft by the same rules a player follows: mostly buys the priciest affordable card. */
function botDraft(rng: Rng, pools: Record<Slot, PoolCard[]>, cheapest: Record<Slot, number>): Record<Slot, string> {
  const order = shuffledSlots(rng);
  const picks = {} as Record<Slot, string>;
  let capLeft = CAP;
  order.forEach((slot, round) => {
    const budget = capLeft - minRestCost(order.slice(round + 1), cheapest);
    const affordable = dealOptions(rng, pools[slot], budget).filter((o) => o.price <= budget);
    const choice = rng.chance(0.6) ? affordable.reduce((a, b) => (b.price > a.price ? b : a)) : rng.pick(affordable);
    picks[slot] = choice.cardId;
    capLeft -= choice.price;
  });
  return picks;
}

/** A bot team drafted on demand, as close to the band's middle as the cap allows. */
export async function botOpponent(db: Db, rng: Rng, week: string, wins: number): Promise<Opponent> {
  const pools = await loadPools(db, week);
  const cheapest = cheapestBySlot(pools);
  const candidates = Array.from({ length: BOT_CANDIDATES }, () => botDraft(rng, pools, cheapest));
  const ids = [...new Set(candidates.flatMap((c) => SLOTS.map((s) => c[s])))];
  const rows = await db
    .select({ id: cards.id, slot: cards.slot, name: cards.name, rating: cards.rating, scheme: cards.scheme })
    .from(cards)
    .where(inArray(cards.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const { min, max } = bandFor(wins);
  const target = max === Infinity ? min + 3 : min === 0 ? max - 3 : (min + max) / 2;

  let best: { picks: Record<Slot, string>; rating: number } | undefined;
  for (const picks of candidates) {
    const team: Team = {
      id: 'bot',
      cards: Object.fromEntries(
        SLOTS.map((s) => {
          const c = byId.get(picks[s])!;
          return [s, { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: (c.scheme ?? undefined) as Scheme | undefined }];
        }),
      ) as Team['cards'],
    };
    const rating = teamRating(team);
    if (!best || Math.abs(rating - target) < Math.abs(best.rating - target)) best = { picks, rating };
  }
  const { team, colors } = await loadTeam(db, 'bot', best!.picks);
  return { kind: 'bot', id: 'bot', name: `${rng.pick(BOT_NAMES)} BOT`, subtitle: 'Computer team', teamRating: best!.rating, colors, team };
}

export async function shuffleOpponent(
  db: Db,
  args: { playerId: string; wins: number; usedIds: string[]; rng: Rng; week: string },
): Promise<Opponent> {
  const { min, max } = bandFor(args.wins);
  const inBand = [ne(teams.playerId, args.playerId), ne(runs.status, 'active'), gte(teams.teamRating, min)];
  if (max !== Infinity) inBand.push(lt(teams.teamRating, max));
  const rows = await db
    .selectDistinct({ id: teams.id, cards: teams.cards, rating: teams.teamRating, name: players.displayName })
    .from(teams)
    .innerJoin(runs, eq(runs.teamId, teams.id))
    .innerJoin(players, eq(players.id, teams.playerId))
    .where(and(...inBand))
    .orderBy(teams.id);
  const eligible = rows.filter((r) => !args.usedIds.includes(r.id));
  if (eligible.length === 0 || !args.rng.chance(Math.min(1, eligible.length / BAND_FULL_SIZE))) {
    return botOpponent(db, args.rng, args.week, args.wins);
  }
  const chosen = args.rng.pick(eligible);
  const { team, colors } = await loadTeam(db, chosen.id, chosen.cards);
  const owner = (chosen.name ?? 'Anonymous').toUpperCase();
  return { kind: 'player', id: chosen.id, name: `${owner}'S DYNASTY`, subtitle: 'Player team', teamRating: chosen.rating, colors, team };
}
