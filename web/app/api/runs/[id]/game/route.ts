import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { createGame } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/runs/[id]/game'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Run not found');
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'game', playerId);
    return Response.json(await createGame(db, playerId, id));
  } catch (err) {
    return errorResponse(err);
  }
}
