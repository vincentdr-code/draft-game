import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse } from '@/lib/http';
import { startRun } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

const Body = z.object({ teamId: z.uuid(), mode: z.enum(['champions', 'shuffle']) });

export async function POST(req: NextRequest) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Send { teamId, mode }');
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'run', playerId);
    return Response.json(await startRun(db, playerId, parsed.data.teamId, parsed.data.mode));
  } catch (err) {
    return errorResponse(err);
  }
}
