import { SLOTS, type EngineCard, type Scheme, type Slot, type Team } from '../types';

/** A team where every card has the same rating; the coach carries `scheme`. */
export function makeTeam(id: string, rating: number, scheme: Scheme = 'BALANCED', coachRating = rating): Team {
  const cards = {} as Record<Slot, EngineCard>;
  for (const slot of SLOTS) {
    cards[slot] = {
      id: `${id}-${slot}`,
      slot,
      name: `${id} ${slot}`,
      rating: slot === 'COACH' ? coachRating : rating,
      ...(slot === 'COACH' ? { scheme } : {}),
    };
  }
  return { id, cards };
}
