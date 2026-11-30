export * from './types';
export { createRng, weightedPick, type Rng } from './rng';
export { createChaChaRng } from './chacha';
export { edge, effectiveRating, offenseStrength, defenseStrength } from './strength';
export { assertValidTeam } from './validate';
export { Game, GAME_SECONDS, HALF_SECONDS, type GameState } from './game';
export { MIN_TAP_MS, MAX_CLUTCH, CLUTCH_OPTIONS, gradeMeter } from './clutch';
export { OFF_CALLS, DEF_CALLS } from './calls';
export { simulate, defaultDecision } from './simulate';
export { autoPlay, randomPolicy, decentPolicy, DEFAULT_TAP_ERROR, type Policy } from './autoplay';
export { needlePosition, tapMsFor, CLUTCH_LIMIT_MS, type Needle } from './needle';
export { POWER_SIDE, POWER_NAMES, powerEffect } from './powers';

/** Bump when a change makes stored games replay differently. Games from another version cannot be continued. */
export const ENGINE_VERSION = 1;
