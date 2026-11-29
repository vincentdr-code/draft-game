import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { SLOTS, type Slot } from '../../engine/types';
import { CAP, cheapestBySlot, dealOptions, dealSeed, minRestCost, shuffledSlots } from '../rules';
import type { PoolCard } from '../types';

const pool: PoolCard[] = [
  { id: 's1', tier: 'S', price: 33 },
  { id: 's2', tier: 'S', price: 30 },
  { id: 'a1', tier: 'A', price: 20 },
  { id: 'b1', tier: 'B', price: 13 },
  { id: 'c1', tier: 'C', price: 9 },
  { id: 'c2', tier: 'C', price: 5 },
];

describe('draft rules', () => {
  it('cap is $110', () => {
    expect(CAP).toBe(110);
  });

  it('shuffles all seven slots deterministically', () => {
    const a = shuffledSlots(createRng(42));
    expect([...a].sort()).toEqual([...SLOTS].sort());
    expect(shuffledSlots(createRng(42))).toEqual(a);
    const orders = new Set(Array.from({ length: 20 }, (_, i) => shuffledSlots(createRng(i)).join()));
    expect(orders.size).toBeGreaterThan(10);
  });

  it('deals one card per tier in S, A, B, C order', () => {
    const options = dealOptions(createRng(1), pool, 50);
    expect(options.map((o) => o.cardId[0])).toEqual(['s', 'a', 'b', 'c']);
    for (const o of options) expect(o.price).toBe(pool.find((c) => c.id === o.cardId)!.price);
  });

  it('always deals an affordable C card when one exists', () => {
    for (let seed = 0; seed < 50; seed++) {
      const options = dealOptions(createRng(seed), pool, 6);
      expect(options[3].cardId).toBe('c2');
    }
  });

  it('falls back to the cheapest C card at a discounted price if none is affordable', () => {
    const c = dealOptions(createRng(1), pool, 1)[3];
    expect(c.cardId).toBe('c2');
    expect(c.price).toBe(1);
  });

  it('skips tiers with no cards', () => {
    const options = dealOptions(createRng(1), pool.filter((c) => c.tier !== 'A'), 50);
    expect(options.map((o) => o.cardId[0])).toEqual(['s', 'b', 'c']);
  });

  it('is deterministic regardless of pool order', () => {
    const shuffled = [...pool].reverse();
    expect(dealOptions(createRng(9), shuffled, 50)).toEqual(dealOptions(createRng(9), pool, 50));
  });

  it('sums the cheapest price of each remaining slot', () => {
    const pools = Object.fromEntries(SLOTS.map((s) => [s, pool])) as Record<Slot, PoolCard[]>;
    const cheapest = cheapestBySlot(pools);
    expect(cheapest.QB).toBe(5);
    expect(minRestCost(['QB', 'RB', 'COACH'], cheapest)).toBe(15);
    expect(minRestCost([], cheapest)).toBe(0);
  });

  it('throws if a slot has no draftable cards', () => {
    const pools = Object.fromEntries(SLOTS.map((s) => [s, s === 'TE' ? [] : pool])) as Record<Slot, PoolCard[]>;
    expect(() => cheapestBySlot(pools)).toThrow(/TE/);
  });

  it('derives different seeds per round and for rerolls', () => {
    const seeds = new Set([dealSeed(7, 0, false), dealSeed(7, 1, false), dealSeed(7, 0, true)]);
    expect(seeds.size).toBe(3);
    expect(dealSeed(7, 3, false)).toBe(dealSeed(7, 3, false));
  });
});
