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
