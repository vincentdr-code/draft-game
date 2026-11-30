export interface Rng {
  /** Uniform number in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
}

/** Builds an Rng from a source of uniform 32-bit unsigned words. */
export function rngFromWords(nextWord: () => number): Rng {
  const next = (): number => nextWord() / 4294967296;
  return {
    next,
    int: (min, max) => {
      if (!Number.isInteger(min) || !Number.isInteger(max)) throw new Error('int() needs integer bounds');
      if (min > max) throw new Error('int() needs min <= max');
      return min + Math.floor(next() * (max - min + 1));
    },
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('pick() needs at least one item');
      return items[Math.floor(next() * items.length)];
    },
    chance: (p) => next() < p,
  };
}

/** Mulberry32: small, fast, deterministic for a given 32-bit seed. Not secure; never use it for server games. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return rngFromWords(() => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  });
}

/**
 * Picks a key with probability proportional to its weight. Keys are visited in Object.keys order,
 * which lists integer-like keys first, so callers should use non-numeric keys.
 * Zero weight excludes a key; negative, NaN or non-finite weights throw.
 */
export function weightedPick<K extends string>(rng: Rng, weights: Record<K, number>): K {
  const keys = Object.keys(weights) as K[];
  for (const k of keys) {
    if (!Number.isFinite(weights[k]) || weights[k] < 0) throw new Error('weightedPick() weights must be finite and >= 0');
  }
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
