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
