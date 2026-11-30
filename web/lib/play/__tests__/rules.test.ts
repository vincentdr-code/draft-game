import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { GAUNTLET_LENGTH, championSchedule } from '../schedule';
import { nextRunState } from '../runState';

const list = Array.from({ length: 27 }, (_, i) => ({ id: `C${String(i).padStart(2, '0')}`, teamRating: 70 + i / 2 }));

describe('championSchedule', () => {
  it('is 7 random champions in rising order, then the strongest', () => {
    const s = championSchedule(createRng(1), list);
    expect(s).toHaveLength(GAUNTLET_LENGTH);
    expect(new Set(s).size).toBe(8);
    expect(s[7]).toBe('C26');
    const ratings = s.map((id) => list.find((c) => c.id === id)!.teamRating);
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b));
  });
  it('is deterministic for a seed and varies across seeds', () => {
    expect(championSchedule(createRng(5), list)).toEqual(championSchedule(createRng(5), [...list].reverse()));
    expect(new Set(Array.from({ length: 20 }, (_, i) => championSchedule(createRng(i), list).join())).size).toBeGreaterThan(10);
  });
  it('needs at least 8 champions', () => {
    expect(() => championSchedule(createRng(1), list.slice(0, 7))).toThrow();
  });
});

describe('nextRunState', () => {
  const run = { mode: 'champions' as const, wins: 3, pointDiff: 10 };
  const result = (winner: 'human' | 'opponent', human: number, opponent: number) => ({ winner, score: { human, opponent } });
  it('adds a win and the margin', () => {
    expect(nextRunState(run, result('human', 21, 14))).toEqual({ wins: 4, pointDiff: 17, status: 'active' });
  });
  it('ends the run on a loss', () => {
    expect(nextRunState(run, result('opponent', 10, 24))).toEqual({ wins: 3, pointDiff: -4, status: 'lost' });
  });
  it('wins a champions run at 8, never a shuffle run', () => {
    expect(nextRunState({ ...run, wins: 7 }, result('human', 3, 0)).status).toBe('won');
    expect(nextRunState({ mode: 'shuffle', wins: 20, pointDiff: 0 }, result('human', 3, 0)).status).toBe('active');
  });
});
