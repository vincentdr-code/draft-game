import { GameError, SLOTS, type Team } from './types';

const MIN_RATING = 0;
const MAX_RATING = 120;

/** Throws GameError unless the team has every slot, correct slot tags, sane ratings, and a COACH scheme. */
export function assertValidTeam(team: Team): void {
  for (const slot of SLOTS) {
    const card = team.cards[slot];
    if (!card) throw new GameError(`team ${team.id} is missing slot ${slot}`);
    if (card.slot !== slot) throw new GameError(`team ${team.id} card in ${slot} is tagged ${card.slot}`);
    if (!Number.isFinite(card.rating) || card.rating < MIN_RATING || card.rating > MAX_RATING) {
      throw new GameError(`team ${team.id} ${slot} rating ${card.rating} is outside ${MIN_RATING}..${MAX_RATING}`);
    }
  }
  if (!team.cards.COACH.scheme) throw new GameError(`team ${team.id} COACH card has no scheme`);
}
