export const MIN_OFFERS = 20;
export const EXPECTED_PICK_RATE = 0.25; // one of four options
export const PRICE_SENSITIVITY = 2;
export const MAX_WEEKLY_MOVE = 3;
export const MAX_DRIFT = 0.2;

export function priceBounds(base: number): [number, number] {
  return [Math.max(1, Math.ceil(base * (1 - MAX_DRIFT))), Math.max(1, Math.floor(base * (1 + MAX_DRIFT)))];
}

/** Next week's price from last week's offers and picks (spec section 6). */
export function nextPrice(base: number, current: number, offers: number, picks: number): number {
  if (offers < MIN_OFFERS) return current;
  const target = base * (1 + PRICE_SENSITIVITY * (picks / offers - EXPECTED_PICK_RATE));
  const step = Math.max(-MAX_WEEKLY_MOVE, Math.min(MAX_WEEKLY_MOVE, target - current));
  const [lo, hi] = priceBounds(base);
  return Math.max(lo, Math.min(hi, Math.round(current + step)));
}
