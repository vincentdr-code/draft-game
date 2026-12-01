import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse, isUuid } from '@/lib/http';
import { submitDecision } from '@/lib/play/service';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

const Body = z.object({
  promptIndex: z.number().int().min(0),
  decision: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('call'), call: z.enum(['FEED', 'AIR', 'BLEED', 'BLITZ', 'COVER', 'BASE']), power: z.boolean() }),
    z.object({ kind: z.literal('clutch'), option: z.enum(['AGGRESSIVE', 'CONSERVATIVE']), tapMs: z.number().min(0).max(60_000).nullable() }),
  ]),
});

export async function POST(req: NextRequest, ctx: RouteContext<'/api/games/[id]/decision'>) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new ApiError(404, 'Game not found');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Send { promptIndex, decision }');
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'decision', playerId);
    const { promptIndex, decision } = parsed.data;
    return Response.json(await submitDecision(db, playerId, id, promptIndex, decision));
  } catch (err) {
    return errorResponse(err);
  }
}
