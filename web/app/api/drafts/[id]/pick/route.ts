import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { DraftError, pickCard } from '@/lib/draft/service';
import { errorResponse, isUuid } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

const Body = z.object({ cardId: z.string().min(1).max(80) });

export async function POST(req: NextRequest, ctx: RouteContext<'/api/drafts/[id]/pick'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new DraftError(404, 'Draft not found');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new DraftError(400, 'Send { cardId }');
    const db = getDb();
    return Response.json(await pickCard(db, await currentPlayerId(db), id, parsed.data.cardId));
  } catch (err) {
    return errorResponse(err);
  }
}
