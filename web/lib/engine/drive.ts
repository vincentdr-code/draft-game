import { BASE_WEIGHTS, DEF_CALL_MULT, EDGE_EXP, OFF_CALL_MULT, type OutcomeWeights } from './calls';
import { weightedPick, type Rng } from './rng';
import type { DefCall, OffCall, PlayableOutcome } from './types';

export interface DriveModifiers {
  tdMult?: number;
  turnoverMult?: number;
  clockMult?: number;
  capAtFieldGoal?: boolean;
}

export const BASE_DRIVE_SECONDS = 160;
const OUTCOMES: readonly PlayableOutcome[] = ['TD', 'FG', 'PUNT', 'TURNOVER'];

export function outcomeWeights(edge: number, call: OffCall, defCall: DefCall, mods: DriveModifiers = {}): OutcomeWeights {
  const w = {} as OutcomeWeights;
  for (const k of OUTCOMES) {
    w[k] = BASE_WEIGHTS[k] * Math.exp(EDGE_EXP[k] * edge) * OFF_CALL_MULT[call][k] * DEF_CALL_MULT[defCall][k];
  }
  w.TD *= mods.tdMult ?? 1;
  w.TURNOVER *= mods.turnoverMult ?? 1;
  if (mods.capAtFieldGoal) {
    w.FG += w.TD;
    w.TD = 0;
  }
  return w;
}

/** Rolls the outcome first, then the duration: always exactly two rng draws. */
export function resolveDrive(
  rng: Rng,
  edge: number,
  call: OffCall,
  defCall: DefCall,
  mods: DriveModifiers = {},
): { outcome: PlayableOutcome; duration: number } {
  const outcome = weightedPick(rng, outcomeWeights(edge, call, defCall, mods));
  const duration = Math.max(
    1,
    Math.round(BASE_DRIVE_SECONDS * OFF_CALL_MULT[call].clock * (mods.clockMult ?? 1) * (0.6 + 0.8 * rng.next())),
  );
  return { outcome, duration };
}
