import { Game } from './game';
import { createRng, type Rng } from './rng';
import type { Decision, GameResult, Pending, Team } from './types';

export type Policy = (p: Pending, driver: Rng) => Decision;

/** Random calls, power 30% of the time when available, random clutch option and a random meter tap. */
export const randomPolicy: Policy = (p, driver) =>
  p.kind === 'call'
    ? { kind: 'call', call: driver.pick(p.options), power: p.powerAvailable && driver.chance(0.3) }
    : { kind: 'clutch', option: driver.pick(p.options), meter: driver.next(), tapMs: 300 };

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
