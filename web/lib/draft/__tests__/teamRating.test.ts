import { describe, expect, it } from 'vitest';
import { fixtureCatalog } from '../../db/testing';
import { teamFromCards, teamRating, teamStrength } from '../teamRating';

describe('team rating', () => {
  it('matches the champion ratings computed by the Python data build', () => {
    const { cardList, championList } = fixtureCatalog();
    const byId = new Map(cardList.map((c) => [c.id, c]));
    expect(championList.length).toBeGreaterThan(0);
    for (const champ of championList) {
      const team = teamFromCards(
        champ.id,
        Object.values(champ.cards).map((id) => {
          const c = byId.get(id)!;
          return { id: c.id, slot: c.slot, name: c.name, rating: c.rating, scheme: c.scheme };
        }),
      );
      // Python rounds half-to-even and JS half-up, so compare the unrounded value.
      expect(Math.abs(teamStrength(team) - champ.teamRating)).toBeLessThanOrEqual(0.051);
      expect(teamRating(team)).toBe(Math.round(teamStrength(team) * 10) / 10);
    }
  });

  it('requires all seven slots', () => {
    expect(() => teamFromCards('x', [{ id: 'q', slot: 'QB', name: 'Q', rating: 80 }])).toThrow(/missing/i);
  });
});
