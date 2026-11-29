import { describe, expect, it } from 'vitest';
import { nextPrice, priceBounds } from '../pricing';

describe('priceBounds', () => {
  it('allows 20% either way and never below $1', () => {
    expect(priceBounds(30)).toEqual([24, 36]);
    expect(priceBounds(5)).toEqual([4, 6]);
    expect(priceBounds(1)).toEqual([1, 1]);
  });
});

describe('nextPrice', () => {
  it('holds when picked at the expected 25% rate', () => {
    expect(nextPrice(30, 30, 100, 25)).toBe(30);
  });
  it('rises at most $3 a week when popular', () => {
    expect(nextPrice(30, 30, 100, 50)).toBe(33);
    expect(nextPrice(30, 33, 100, 50)).toBe(36);
    expect(nextPrice(30, 36, 100, 50)).toBe(36);
  });
  it('falls at most $3 a week when ignored', () => {
    expect(nextPrice(30, 30, 100, 0)).toBe(27);
  });
  it('stays inside the 20% band', () => {
    expect(nextPrice(5, 5, 100, 100)).toBe(6);
    expect(nextPrice(5, 5, 100, 0)).toBe(4);
  });
  it('ignores cards with fewer than 20 offers', () => {
    expect(nextPrice(30, 31, 19, 19)).toBe(31);
  });
});
