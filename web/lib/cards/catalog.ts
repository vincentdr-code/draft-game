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
