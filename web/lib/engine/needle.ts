import { MIN_TAP_MS } from './clutch';

export const CLUTCH_LIMIT_MS = 5000;
export const SLOW_PERIOD_MS = 1600;
export const FAST_PERIOD_MS = 1100;

export interface Needle {
  /** Time for one full sweep up and back. */
  periodMs: number;
  /** Starting point in the cycle, 0..1. */
  phase: number;
}

/** Needle position (0..1) `tapMs` after the meter started: a triangle wave. */
export function needlePosition(needle: Needle, tapMs: number): number {
  const t = (needle.phase + tapMs / needle.periodMs) % 1;
  return t < 0.5 ? t * 2 : 2 - t * 2;
}

/** The earliest legal tap time at which the needle is at `target`. Used by bots and balance runs. */
export function tapMsFor(needle: Needle, target: number): number {
  const candidates: number[] = [];
  for (const t of [target / 2, 1 - target / 2]) {
    for (let k = -1; k <= 3; k++) {
      const ms = (t - needle.phase + k) * needle.periodMs;
      if (ms >= MIN_TAP_MS && ms <= CLUTCH_LIMIT_MS) candidates.push(ms);
    }
  }
  return Math.min(...candidates);
}
