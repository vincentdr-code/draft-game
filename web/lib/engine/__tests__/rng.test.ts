import { describe, expect, it } from 'vitest';
import { createRng, weightedPick } from '../rng';

describe('createRng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, () => a.next());
    const seqB = Array.from({ length: 5 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('gives different sequences for different seeds', () => {
    expect(createRng(1).next()).not.toEqual(createRng(2).next());
  });

  it('returns numbers in [0, 1)', () => {
    const rng = createRng(3);
    for (let i = 0; i < 1000; i++) {
      const n = rng.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it('int stays within inclusive bounds', () => {
    const rng = createRng(4);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(rng.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('pick throws on an empty list', () => {
    expect(() => createRng(5).pick([])).toThrow();
  });
});

describe('weightedPick', () => {
  it('never picks a zero-weight key', () => {
    const rng = createRng(7);
    for (let i = 0; i < 500; i++) expect(weightedPick(rng, { A: 1, B: 0 })).toBe('A');
  });

  it('roughly follows the weights', () => {
    const rng = createRng(8);
    let a = 0;
    for (let i = 0; i < 10000; i++) if (weightedPick(rng, { A: 3, B: 1 }) === 'A') a++;
    expect(a / 10000).toBeGreaterThan(0.72);
    expect(a / 10000).toBeLessThan(0.78);
  });

  it('throws when all weights are zero', () => {
    expect(() => weightedPick(createRng(9), { A: 0 })).toThrow();
  });
});
