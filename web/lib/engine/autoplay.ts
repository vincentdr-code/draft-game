import { Game } from './game';
import { MIN_TAP_MS } from './clutch';
import { CLUTCH_LIMIT_MS, tapMsFor } from './needle';
import { createRng, type Rng } from './rng';
import type { Decision, GameResult, Pending, Team } from './types';

export type Policy = (p: Pending, driver: Rng) => Decision;

/** Random calls, power 30% of the time when available, random clutch option and a random tap time. */
export const randomPolicy: Policy = (p, driver) =>
  p.kind === 'call'
    ? { kind: 'call', call: driver.pick(p.options), power: p.powerAvailable && driver.chance(0.3) }
    : { kind: 'clutch', option: driver.pick(p.options), tapMs: MIN_TAP_MS + driver.next() * (CLUTCH_LIMIT_MS - MIN_TAP_MS) };

export const DEFAULT_TAP_ERROR = 0.2;

/** Random calls and clutch options; taps land within +/-tapError of the zone center, like a decent human. */
export function decentPolicy(tapError = DEFAULT_TAP_ERROR): Policy {
  return (p, driver) => {
    if (p.kind === 'call') return randomPolicy(p, driver);
    const option = driver.pick(p.options);
    const target = Math.min(1, Math.max(0, p.zones[option].center + (driver.next() - 0.5) * 2 * tapError));
    return { kind: 'clutch', option, tapMs: tapMsFor(p.needle, target) };
  };
}

/** Plays a whole game for the human side with a policy. The policy's rng is separate from the game's. */
export function autoPlay(
  human: Team,
  opponent: Team,
  seed: number,
  policy: Policy = randomPolicy,
  driverSeed = seed + 1,
): { inputs: Decision[]; result: GameResult } {
  const game = new Game({ human, opponent }, seed);
  const driver = createRng(driverSeed);
  const inputs: Decision[] = [];
  for (let p = game.pending(); p; p = game.pending()) {
    const d = policy(p, driver);
    inputs.push(d);
    game.apply(d);
  }
  return { inputs, result: game.result()! };
}
