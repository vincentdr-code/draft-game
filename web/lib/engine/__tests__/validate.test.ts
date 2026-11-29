import { describe, expect, it } from 'vitest';
import { assertValidTeam } from '../validate';
import { GameError, type EngineCard, type Slot, type Team } from '../types';
import { makeTeam } from './fixtures';

function fresh(): Team {
  return makeTeam('A', 70);
}

describe('assertValidTeam', () => {
  it('accepts a well-formed team', () => {
    expect(() => assertValidTeam(fresh())).not.toThrow();
  });

  it('throws GameError when a slot is missing', () => {
    const team = fresh();
    delete (team.cards as Partial<Record<Slot, EngineCard>>).QB;
    expect(() => assertValidTeam(team)).toThrow(GameError);
  });

  it('throws GameError when a card sits in the wrong slot', () => {
    const team = fresh();
    (team.cards.QB as { slot: Slot }).slot = 'RB';
    expect(() => assertValidTeam(team)).toThrow(GameError);
  });

  it('throws GameError when a rating is not finite or is outside 0..120', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, 121]) {
      const team = fresh();
      team.cards.WR.rating = bad;
      expect(() => assertValidTeam(team)).toThrow(GameError);
    }
  });

  it('throws GameError when the COACH card has no scheme', () => {
    const team = fresh();
    delete (team.cards.COACH as { scheme?: unknown }).scheme;
    expect(() => assertValidTeam(team)).toThrow(GameError);
  });

  it('throws GameError for an unknown COACH scheme', () => {
    const team = fresh();
    (team.cards.COACH as { scheme?: string }).scheme = 'NOPE';
    expect(() => assertValidTeam(team)).toThrow(GameError);
  });

  it('throws GameError when the team has no cards', () => {
    expect(() => assertValidTeam({ id: 'X' } as unknown as Team)).toThrow(GameError);
    expect(() => assertValidTeam(null as unknown as Team)).toThrow(GameError);
  });
});
