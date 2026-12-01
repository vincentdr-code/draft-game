import type { CardColors } from '../db/schema';
import type { Slot } from '../engine/types';
import type { Mode, RunGameSummary, RunStatus } from '../play/types';

export interface RecapCard {
  slot: Slot;
  name: string;
  season: number;
  cityLabel: string;
  tier: 'S' | 'A' | 'B' | 'C';
  statLine: string;
  colors: CardColors;
}

export interface BoxScore {
  opponent: string;
  subtitle: string;
  /** Points per period: four quarters, plus overtime when played. */
  human: number[];
  opponentPoints: number[];
  total: { human: number; opponent: number };
  overtime: boolean;
}

export interface RecapView {
  id: string;
  mode: Mode;
  status: Exclude<RunStatus, 'active'>;
  playerName: string;
  wins: number;
  losses: number;
  pointDiff: number;
  headline: string;
  cards: RecapCard[];
  games: RunGameSummary[];
  final: BoxScore | null;
  rank: number;
  endedAt: string;
}
