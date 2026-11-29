import type { DefCall, OffCall, PlayableOutcome } from './types';

export type OutcomeWeights = Record<PlayableOutcome, number>;

export const OFF_CALLS: readonly OffCall[] = Object.freeze(['FEED', 'AIR', 'BLEED'] as const);
export const DEF_CALLS: readonly DefCall[] = Object.freeze(['BLITZ', 'COVER', 'BASE'] as const);
export const DEFAULT_OFF_CALL: OffCall = 'FEED';
export const DEFAULT_DEF_CALL: DefCall = 'BASE';

/** League-average possession results (about 2 points per possession). Key order matters for determinism. */
export const BASE_WEIGHTS: OutcomeWeights = { TD: 0.22, FG: 0.16, PUNT: 0.48, TURNOVER: 0.14 };

/** weight *= exp(EDGE_EXP * edge). Tuned by the balance tests (Task 7). */
export const EDGE_EXP: OutcomeWeights = { TD: 0.5, FG: 0.2, PUNT: -0.25, TURNOVER: -0.4 };

export const OFF_CALL_MULT: Record<OffCall, OutcomeWeights & { clock: number }> = {
  FEED: { TD: 0.95, FG: 1.05, PUNT: 1, TURNOVER: 0.75, clock: 1.15 },
  AIR: { TD: 1.3, FG: 0.9, PUNT: 0.95, TURNOVER: 1.4, clock: 0.8 },
  BLEED: { TD: 0.85, FG: 1.1, PUNT: 1.05, TURNOVER: 0.8, clock: 1.4 },
};

export const DEF_CALL_MULT: Record<DefCall, OutcomeWeights> = {
  BLITZ: { TD: 1.15, FG: 0.95, PUNT: 0.95, TURNOVER: 1.3 },
  COVER: { TD: 0.85, FG: 1.1, PUNT: 1.05, TURNOVER: 0.95 },
  BASE: { TD: 1, FG: 1, PUNT: 1, TURNOVER: 1 },
};
