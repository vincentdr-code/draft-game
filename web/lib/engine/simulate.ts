import { DEFAULT_DEF_CALL, DEFAULT_OFF_CALL } from './calls';
import { Game } from './game';
import { GameError, type Decision, type GameResult, type Pending, type Team } from './types';

/** What happens when the human's timer runs out. */
export function defaultDecision(p: Pending): Decision {
  if (p.kind === 'call') {
    return { kind: 'call', call: p.offense === 'human' ? DEFAULT_OFF_CALL : DEFAULT_DEF_CALL, power: false };
  }
  return { kind: 'clutch', option: 'CONSERVATIVE', meter: null, tapMs: null };
}

/**
 * Replays a game. Missing inputs at the end are filled with defaults; extra inputs or
 * invalid ones throw GameError (the server treats that as a failed verification).
 */
export function simulate(human: Team, opponent: Team, seed: number, inputs: readonly Decision[]): GameResult {
  const game = new Game({ human, opponent }, seed);
  let i = 0;
  for (let p = game.pending(); p; p = game.pending()) {
    game.apply(inputs[i] ?? defaultDecision(p));
    i++;
  }
  if (i < inputs.length) throw new GameError(`Got ${inputs.length} inputs but the game only needed ${i}`);
  return game.result()!;
}
