import { describe, expect, it } from 'vitest';
import { autoPlay } from '../autoplay';
import { Game } from '../game';
import { simulate } from '../simulate';
import { GameError, type Decision } from '../types';
import { makeTeam } from './fixtures';

const human = makeTeam('H', 75, 'AIR_RAID');
const opponent = makeTeam('O', 75, 'DEFENSIVE');
const defaultCall = (offense: string): Decision => ({
  kind: 'call',
  call: offense === 'human' ? 'FEED' : 'BASE',
  power: false,
});

describe('Game', () => {
  it('replays to the same result from the same seed and inputs', () => {
    const live = autoPlay(human, opponent, 123);
    expect(simulate(human, opponent, 123, live.inputs)).toEqual(live.result);
    expect(simulate(human, opponent, 123, live.inputs)).toEqual(live.result);
  });

  it('gives different games for different seeds', () => {
    const scores = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(autoPlay(human, opponent, i).result.score)),
    );
    expect(scores.size).toBeGreaterThan(5);
  });

  it('always finishes with a winner; a tied score only after overtime', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { result } = autoPlay(human, opponent, seed);
      expect(['human', 'opponent']).toContain(result.winner);
      if (result.score.human === result.score.opponent) expect(result.overtime).toBe(true);
    }
  });

  it('asks the human for a call on every possession', () => {
    const { inputs, result } = autoPlay(human, opponent, 9);
    expect(inputs.filter((d) => d.kind === 'call').length).toBe(result.drives.length);
  });

  it('never has more than 3 clutch moments', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { result } = autoPlay(human, opponent, seed);
      expect(result.drives.filter((d) => d.clutch).length).toBeLessThanOrEqual(3);
    }
  });

  it('rejects a second use of the coach power', () => {
    const g = new Game({ human, opponent }, 5);
    let used = false;
    for (let p = g.pending(); p; p = g.pending()) {
      if (p.kind === 'clutch') {
        g.apply({ kind: 'clutch', option: 'CONSERVATIVE', meter: null, tapMs: null });
        continue;
      }
      if (used && p.offense === 'human') {
        expect(p.powerAvailable).toBe(false);
        expect(() => g.apply({ kind: 'call', call: 'FEED', power: true })).toThrow(GameError);
        return;
      }
      const wantPower = !used && p.powerAvailable;
      g.apply({ ...defaultCall(p.offense), power: wantPower } as Decision);
      if (wantPower) used = true;
    }
    throw new Error('never reached a second human offensive possession after using the power');
  });

  it('rejects a decision of the wrong kind', () => {
    const g = new Game({ human, opponent }, 1);
    expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', meter: 0.5, tapMs: 300 })).toThrow(GameError);
  });

  it('rejects a call that is not on offer', () => {
    const g = new Game({ human, opponent }, 1);
    const p = g.pending()!;
    const wrong = p.offense === 'human' ? 'BLITZ' : 'FEED';
    expect(() => g.apply({ kind: 'call', call: wrong, power: false })).toThrow(GameError);
  });

  it('rejects tap times faster than a human can react', () => {
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ human, opponent }, seed);
      for (let p = g.pending(); p; p = g.pending()) {
        if (p.kind === 'clutch') {
          expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', meter: 0.5, tapMs: 50 })).toThrow(GameError);
          return;
        }
        g.apply(defaultCall(p.offense));
      }
    }
    throw new Error('no clutch moment found in 200 seeds');
  });

  it('goes to overtime in some games', () => {
    const even = makeTeam('E', 70);
    let overtimes = 0;
    for (let seed = 0; seed < 2000; seed++) if (simulate(even, even, seed, []).overtime) overtimes++;
    expect(overtimes).toBeGreaterThan(0);
  });

  it('produces realistic scores between average teams', () => {
    const even = makeTeam('E', 70);
    let points = 0;
    for (let seed = 0; seed < 500; seed++) {
      const { result } = autoPlay(even, even, seed);
      points += result.score.human + result.score.opponent;
    }
    const perTeam = points / 1000;
    expect(perTeam).toBeGreaterThan(14);
    expect(perTeam).toBeLessThan(32);
  });

  it('throws when replay gets more inputs than the game needs', () => {
    const live = autoPlay(human, opponent, 77);
    const extra: Decision = { kind: 'call', call: 'FEED', power: false };
    expect(() => simulate(human, opponent, 77, [...live.inputs, extra])).toThrow(GameError);
  });

  it('rejects a malformed team', () => {
    const bad = makeTeam('H', 75);
    delete (bad.cards.COACH as { scheme?: unknown }).scheme;
    expect(() => new Game({ human: bad, opponent }, 1)).toThrow(GameError);
  });
});
