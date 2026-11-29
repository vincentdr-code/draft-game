import { GameError, SCHEMES, SLOTS, type Team } from './types';

const MIN_RATING = 0;
const MAX_RATING = 120;

/** Throws GameError unless the team has every slot, correct slot tags, sane ratings, and a COACH scheme. */
export function assertValidTeam(team: Team): void {
  if (typeof team !== 'object' || team === null) throw new GameError('team must be an object');
  if (typeof team.cards !== 'object' || team.cards === null) throw new GameError(`team ${team.id} has no cards`);
  for (const slot of SLOTS) {
    const card = team.cards[slot];
    if (!card) throw new GameError(`team ${team.id} is missing slot ${slot}`);
    if (card.slot !== slot) throw new GameError(`team ${team.id} card in ${slot} is tagged ${card.slot}`);
    if (!Number.isFinite(card.rating) || card.rating < MIN_RATING || card.rating > MAX_RATING) {
      throw new GameError(`team ${team.id} ${slot} rating ${card.rating} is outside ${MIN_RATING}..${MAX_RATING}`);
    }
  }
  const scheme = team.cards.COACH.scheme;
  if (!scheme) throw new GameError(`team ${team.id} COACH card has no scheme`);
  if (!SCHEMES.includes(scheme)) throw new GameError(`team ${team.id} COACH scheme ${scheme} is not a known scheme`);
}
