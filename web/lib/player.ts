import { cookies } from 'next/headers';
import type { Db } from './db/client';
import { players } from './db/schema';
import { isUuid } from './http';

export const PLAYER_COOKIE = 'pd_player';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** The anonymous player for this browser; creates the cookie and row on first use. Route handlers only. */
export async function currentPlayerId(db: Db): Promise<string> {
  const store = await cookies();
  let id = store.get(PLAYER_COOKIE)?.value;
  if (!id || !isUuid(id)) {
    id = crypto.randomUUID();
    store.set(PLAYER_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: ONE_YEAR,
      path: '/',
    });
  }
  await db.insert(players).values({ id }).onConflictDoNothing();
  return id;
}
