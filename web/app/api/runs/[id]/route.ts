import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { getRun } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/runs/[id]'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Run not found');
    const db = getDb();
    return Response.json(await getRun(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
