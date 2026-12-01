import { createHash } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { rateLimits } from '../db/schema';
import { ApiError } from '../errors';

/** Requests allowed per hour, per player cookie and per IP (spec section 11). */
export const LIMITS = {
  draft: { player: 20, ip: 40 },
  draftAction: { player: 300, ip: 600 },
  run: { player: 20, ip: 40 },
  game: { player: 100, ip: 200 },
  decision: { player: 2000, ip: 4000 },
  name: { player: 10, ip: 30 },
} as const;

export type LimitAction = keyof typeof LIMITS;

const WINDOW_MS = 3_600_000;
const KEEP_WINDOWS = 24;

/** The client address as Railway's edge reports it. */
export function clientIp(headers: Headers): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  const forwarded = headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? 'local';
}

/** A salted hash, so raw IP addresses are never stored. */
export function ipKey(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

const windowOf = (now: Date) => Math.floor(now.getTime() / WINDOW_MS);

async function bump(db: Db, key: string, window: number): Promise<number> {
  const [row] = await db
    .insert(rateLimits)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.window], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  return row.count;
}

/** Counts this request and refuses it with 429 once the player or the IP is over the hourly limit. */
export async function enforceLimit(db: Db, action: LimitAction, ipHash: string, playerId: string, now = new Date()): Promise<void> {
  const window = windowOf(now);
  const ipCount = await bump(db, `${action}:ip:${ipHash}`, window);
  const playerCount = await bump(db, `${action}:p:${playerId}`, window);
  if (ipCount > LIMITS[action].ip || playerCount > LIMITS[action].player) {
    throw new ApiError(429, 'Slow down! Try again in a few minutes.');
  }
}

/** Deletes windows older than a day. Run weekly by the market job. */
export async function pruneLimits(db: Db, now = new Date()): Promise<void> {
  await db.delete(rateLimits).where(lt(rateLimits.window, windowOf(now) - KEEP_WINDOWS));
}
