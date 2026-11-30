import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { setDisplayName } from '@/lib/player/service';

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { displayName?: unknown } | null;
    const db = getDb();
    return Response.json(await setDisplayName(db, await currentPlayerId(db), body?.displayName));
  } catch (err) {
    return errorResponse(err);
  }
}
