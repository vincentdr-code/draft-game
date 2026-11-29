import { DEF_CALLS, OFF_CALLS } from './calls';
import type { Rng } from './rng';
import type { DefCall, OffCall } from './types';

/** aiLead = opponent score minus human score. Uses one rng draw only when it picks at random. */
export function aiOffCall(rng: Rng, aiLead: number, quarter: number): OffCall {
  if (quarter >= 4 && aiLead < 0) return 'AIR';
  if (quarter >= 4 && aiLead > 0) return 'BLEED';
  return rng.pick(OFF_CALLS);
}

export function aiDefCall(rng: Rng): DefCall {
  return rng.pick(DEF_CALLS);
}

export function aiUsesPower(rng: Rng, quarter: number): boolean {
  return quarter >= 3 && rng.chance(0.25);
}
