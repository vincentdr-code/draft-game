import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { errorResponse } from '@/lib/http';
import { leaderboard } from '@/lib/leaderboard/service';
import { currentPlayerId } from '@/lib/player';

const Query = z.object({ mode: z.enum(['champions', 'shuffle']), scope: z.enum(['week', 'all']) });

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const parsed = Query.safeParse({ mode: params.get('mode') ?? 'champions', scope: params.get('scope') ?? 'week' });
    if (!parsed.success) throw new ApiError(400, 'Unknown leaderboard');
    const db = getDb();
    return Response.json(await leaderboard(db, parsed.data.mode, parsed.data.scope, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
