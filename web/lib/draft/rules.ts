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
    let discount = false;
    if (tier === 'C') {
      const affordable = inTier.filter((c) => c.price <= budget);
      discount = affordable.length === 0;
      candidates = discount ? [inTier.reduce((min, c) => (c.price < min.price ? c : min))] : affordable;
    }
    const card = rng.pick(candidates);
    // Safety discount: if prices moved mid-draft, the round still has an affordable option.
    options.push({ cardId: card.id, price: discount ? Math.min(card.price, budget) : card.price });
  }
  return options;
}

/** Seed for a round's deal; a reroll gets a different stream. */
export function dealSeed(seed: number, round: number, reroll: boolean): number {
  return (seed ^ Math.imul(round + 1, 0x9e3779b1) ^ (reroll ? 0x5bd1e995 : 0)) >>> 0;
}
