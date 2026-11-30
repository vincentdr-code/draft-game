import { describe, expect, it } from 'vitest';
import { autoPlay, randomPolicy } from '../autoplay';
import { Game } from '../game';
import { tapMsFor } from '../needle';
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
  it('rejects seeds that are not uint32 integers', () => {
    for (const seed of [1.5, NaN, -1, 2 ** 32]) {
      expect(() => new Game({ human: makeTeam('A', 70), opponent: makeTeam('B', 70) }, seed)).toThrow(GameError);
    }
  });

  it('accepts a 64-hex-character seed string and rejects other strings', () => {
    const teams = { human: makeTeam('A', 70), opponent: makeTeam('B', 70) };
    const key = 'ab'.repeat(32);
    expect(new Game(teams, key).pending()).toEqual(new Game(teams, key).pending());
    for (const bad of ['', 'abc', 'zz'.repeat(32), 'ab'.repeat(33)]) {
      expect(() => new Game(teams, bad)).toThrow(GameError);
    }
  });

  it('keeps its own copy of the teams', () => {
    const { inputs, result } = autoPlay(human, opponent, 5);
    const mutable = structuredClone(human);
    const game = new Game({ human: mutable, opponent }, 5);
    mutable.cards.QB.rating = 99;
    let i = 0;
    for (let p = game.pending(); p; p = game.pending()) game.apply(inputs[i++]);
    expect(game.result()).toEqual(result);
  });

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
        g.apply({ kind: 'clutch', option: 'CONSERVATIVE', tapMs: null });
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
    expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs: 300 })).toThrow(GameError);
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
          expect(() => g.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs: 50 })).toThrow(GameError);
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
  it('does not leak internal state through returned objects', () => {
    const run = (mutate: boolean) => {
      const g = new Game({ human, opponent }, 31);
      for (let p = g.pending(); p; p = g.pending()) {
        if (mutate) {
          g.state().score.human = 99;
          (g.state().powerUsed as Record<string, boolean>).human = true;
          (p.options as unknown[]).push('NOPE');
          if (p.kind === 'clutch') {
            p.zones.AGGRESSIVE.center = 0;
            p.zones.AGGRESSIVE.green = 1;
          }
          (g.log() as unknown as { points: number }[]).forEach((d) => (d.points = 50));
          g.pending()!.options = [];
        }
        g.apply(p.kind === 'clutch' ? { kind: 'clutch', option: 'AGGRESSIVE', tapMs: 300 } : defaultCall(p.offense));
      }
      const r = g.result()!;
      if (mutate) {
        r.score.human = 500;
        r.drives.forEach((d) => {
          d.points = 77;
          if (d.clutch) d.clutch.grade = 'MISS';
        });
      }
      return g.result();
    };
    expect(run(true)).toEqual(run(false));
  });

  it('rejects malformed decisions', () => {
    const g = new Game({ human, opponent }, 1);
    const p = g.pending()!;
    const call = p.options[0] as string;
    const bad = (d: unknown) => expect(() => g.apply(d as Decision)).toThrow(GameError);
    bad(null);
    bad('call');
    bad({ kind: 'nope' });
    bad({ kind: 'call', call, power: 'false' });
    bad({ kind: 'call', call: 5, power: false });
    for (let seed = 0; seed < 200; seed++) {
      const h = new Game({ human, opponent }, seed);
      for (let q = h.pending(); q; q = h.pending()) {
        if (q.kind === 'clutch') {
          const c = (tapMs: unknown) =>
            expect(() => h.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs } as Decision)).toThrow(GameError);
          for (const bad of [Number.NaN, Infinity, '300', 50, 5001, undefined]) c(bad);
          return;
        }
        h.apply(defaultCall(q.offense));
      }
    }
    throw new Error('no clutch moment found');
  });

  it('gives the second half to the team that did not start', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { result } = autoPlay(human, opponent, seed);
      const first = result.drives[0].offense;
      const second = result.drives.find((d) => d.quarter !== 5 && d.clockStart >= 1800);
      expect(second!.offense).not.toBe(first);
    }
  });

  it('alternates overtime possessions and ends once scores differ after two', () => {
    const even = makeTeam('E', 70);
    let checked = 0;
    for (let seed = 0; seed < 3000 && checked < 5; seed++) {
      const { result } = autoPlay(even, even, seed);
      if (!result.overtime) continue;
      checked++;
      const ot = result.drives.filter((d) => d.quarter === 5);
      expect(ot.length).toBeGreaterThanOrEqual(2);
      expect(ot[0].offense).not.toBe(ot[1].offense);
      let h = result.drives.filter((d) => d.quarter !== 5).reduce((a, d) => a + (d.offense === 'human' ? d.points : 0), 0);
      let o = result.drives.filter((d) => d.quarter !== 5).reduce((a, d) => a + (d.offense === 'opponent' ? d.points : 0), 0);
      ot.forEach((d, i) => {
        if (d.offense === 'human') h += d.points;
        else o += d.points;
        if (i < ot.length - 1 && i >= 1) expect(h).toBe(o);
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('round-trips replays with random play including powers', () => {
    for (let seed = 0; seed < 50; seed++) {
      const live = autoPlay(human, opponent, seed, randomPolicy);
      expect(simulate(human, opponent, seed, live.inputs)).toEqual(live.result);
    }
  });

  it('changing an input changes or invalidates the replay', () => {
    let different = 0;
    for (let seed = 0; seed < 20; seed++) {
      const live = autoPlay(human, opponent, seed);
      const first = live.inputs[0] as Extract<Decision, { kind: 'call' }>;
      const offense = live.result.drives[0].offense;
      const options = offense === 'human' ? ['FEED', 'AIR', 'BLEED'] : ['BLITZ', 'COVER', 'BASE'];
      const call = options.find((c) => c !== first.call)!;
      const changed = [{ ...first, call } as Decision, ...live.inputs.slice(1)];
      try {
        if (JSON.stringify(simulate(human, opponent, seed, changed)) !== JSON.stringify(live.result)) different++;
      } catch (e) {
        expect(e).toBeInstanceOf(GameError);
        different++;
      }
    }
    expect(different).toBeGreaterThan(0);
  });

  it('derives the grade from the tap time, ignoring any client meter', () => {
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ human, opponent }, seed);
      for (let p = g.pending(); p; p = g.pending()) {
        if (p.kind === 'clutch') {
          const tapMs = tapMsFor(p.needle, p.zones.AGGRESSIVE.center);
          g.apply({ kind: 'clutch', option: 'AGGRESSIVE', tapMs, meter: 0 } as Decision);
          const last = g.log().at(-1)!;
          expect(last.clutch?.grade).toBe('GREEN');
          expect(last.clutch?.meter).toBeCloseTo(p.zones.AGGRESSIVE.center, 6);
          return;
        }
        g.apply(defaultCall(p.offense));
      }
    }
    throw new Error('no clutch moment found');
  });

  it('only exposes rounded phases and zone centers, not raw rng outputs', () => {
    const rounded = (x: number) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9;
    let seen = 0;
    for (let seed = 0; seed < 200; seed++) {
      const g = new Game({ human, opponent }, seed);
      for (let p = g.pending(); p; p = g.pending()) {
        if (p.kind === 'clutch') {
          seen++;
          expect(rounded(p.needle.phase)).toBe(true);
          for (const o of p.options) expect(rounded(p.zones[o].center)).toBe(true);
          g.apply({ kind: 'clutch', option: 'CONSERVATIVE', tapMs: null });
        } else g.apply(defaultCall(p.offense));
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
