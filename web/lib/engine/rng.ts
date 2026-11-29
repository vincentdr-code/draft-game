export interface Rng {
  /** Uniform number in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
}

/** Mulberry32: small, fast, deterministic for a given 32-bit seed. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('pick() needs at least one item');
      return items[Math.floor(next() * items.length)];
    },
    chance: (p) => next() < p,
  };
}

/** Picks a key with probability proportional to its weight. Key order is the object's insertion order. */
export function weightedPick<K extends string>(rng: Rng, weights: Record<K, number>): K {
  const keys = Object.keys(weights) as K[];
  const positive = keys.filter((k) => weights[k] > 0);
  const total = positive.reduce((sum, k) => sum + weights[k], 0);
  if (total <= 0) throw new Error('weightedPick() needs a positive total weight');
  let r = rng.next() * total;
  for (const k of positive) {
    r -= weights[k];
    if (r < 0) return k;
  }
  return positive[positive.length - 1];
}
