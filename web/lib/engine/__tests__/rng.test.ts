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
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  it('int(2, 2) always returns 2', () => {
    const rng = createRng(10);
    for (let i = 0; i < 100; i++) expect(rng.int(2, 2)).toBe(2);
  });

  it('int throws when min > max', () => {
    expect(() => createRng(11).int(5, 1)).toThrow();
  });

  it('int throws on non-integer bounds', () => {
    expect(() => createRng(12).int(1.5, 3)).toThrow();
  });

  it('pick throws on an empty list', () => {
    expect(() => createRng(5).pick([])).toThrow();
  });

  it('pick returns an item from the list', () => {
    const items = ['x', 'y', 'z'] as const;
    const rng = createRng(13);
    for (let i = 0; i < 200; i++) expect(items).toContain(rng.pick(items));
  });

  it('pick is deterministic for a seed', () => {
    const items = [10, 20, 30, 40, 50];
    const a = createRng(14);
    const b = createRng(14);
    const seqA = Array.from({ length: 20 }, () => a.pick(items));
    const seqB = Array.from({ length: 20 }, () => b.pick(items));
    expect(seqA).toEqual(seqB);
  });

  it('chance(0) is always false and chance(1) is always true', () => {
    const rng = createRng(15);
    for (let i = 0; i < 100; i++) {
      expect(rng.chance(0)).toBe(false);
      expect(rng.chance(1)).toBe(true);
    }
  });

  it('matches the frozen Mulberry32 output for seed 42', () => {
    const rng = createRng(42);
    expect(rng.next()).toBe(FROZEN_SEED_42[0]);
    expect(rng.next()).toBe(FROZEN_SEED_42[1]);
    expect(rng.next()).toBe(FROZEN_SEED_42[2]);
    expect(createRng(1).int(0, 1000)).toBe(FROZEN_INT_SEED_1);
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

  it('throws on a negative weight', () => {
    expect(() => weightedPick(createRng(16), { A: 1, B: -1 })).toThrow();
  });

  it('throws on an Infinity weight', () => {
    expect(() => weightedPick(createRng(17), { A: 1, B: Infinity })).toThrow();
  });
});

const FROZEN_SEED_42: [number, number, number] = [0.6011037519201636, 0.44829055899754167, 0.8524657934904099];
const FROZEN_INT_SEED_1 = 627;
