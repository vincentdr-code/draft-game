import { describe, expect, it } from 'vitest';
import { MIN_TAP_MS } from '../clutch';
import { CLUTCH_LIMIT_MS, FAST_PERIOD_MS, SLOW_PERIOD_MS, needlePosition, tapMsFor } from '../needle';

describe('needlePosition', () => {
  const n = { periodMs: 1000, phase: 0 };
  it('sweeps up then back down once per period', () => {
    expect(needlePosition(n, 0)).toBeCloseTo(0);
    expect(needlePosition(n, 250)).toBeCloseTo(0.5);
    expect(needlePosition(n, 500)).toBeCloseTo(1);
    expect(needlePosition(n, 750)).toBeCloseTo(0.5);
    expect(needlePosition(n, 1000)).toBeCloseTo(0);
  });
  it('starts at the phase offset', () => {
    expect(needlePosition({ periodMs: 1000, phase: 0.25 }, 0)).toBeCloseTo(0.5);
  });
  it('runs faster under pressure', () => {
    expect(FAST_PERIOD_MS).toBeLessThan(SLOW_PERIOD_MS);
  });
});

describe('tapMsFor', () => {
  it('throws when the target is outside 0..1', () => {
    expect(() => tapMsFor({ periodMs: SLOW_PERIOD_MS, phase: 0 }, 2)).toThrow();
  });
  it('finds a legal tap time that lands on the target', () => {
    for (const phase of [0, 0.1, 0.37, 0.5, 0.93]) {
      for (const target of [0, 0.3, 0.55, 0.8, 1]) {
        for (const periodMs of [SLOW_PERIOD_MS, FAST_PERIOD_MS]) {
          const ms = tapMsFor({ periodMs, phase }, target);
          expect(ms).toBeGreaterThanOrEqual(MIN_TAP_MS);
          expect(ms).toBeLessThanOrEqual(CLUTCH_LIMIT_MS);
          expect(needlePosition({ periodMs, phase }, ms)).toBeCloseTo(target, 6);
        }
      }
    }
  });
});
