import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError, getDraft } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/drafts/[id]'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const db = getDb();
    return Response.json(await getDraft(db, await currentPlayerId(db), id));
  } catch (err) {
    return errorResponse(err);
  }
}
