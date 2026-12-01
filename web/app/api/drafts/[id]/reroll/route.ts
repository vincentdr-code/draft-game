import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError, rerollOptions } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/drafts/[id]/reroll'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'draftAction', playerId);
    return Response.json(await rerollOptions(db, playerId, id));
  } catch (err) {
    return errorResponse(err);
  }
}
