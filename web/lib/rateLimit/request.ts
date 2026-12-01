import { headers } from 'next/headers';
import type { Db } from '../db/client';
import { clientIp, enforceLimit, ipKey, type LimitAction } from './limits';

/** For route handlers: counts the request against the player's and the IP's hourly limits. */
export async function limitRequest(db: Db, action: LimitAction, playerId: string): Promise<void> {
  const salt = process.env.RATE_LIMIT_SALT ?? 'dev-salt';
  await enforceLimit(db, action, ipKey(clientIp(await headers()), salt), playerId);
}
