import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';
import { setDisplayName } from '@/lib/player/service';

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { displayName?: unknown } | null;
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'name', playerId);
    return Response.json(await setDisplayName(db, playerId, body?.displayName));
  } catch (err) {
    return errorResponse(err);
  }
}
