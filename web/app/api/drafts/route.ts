import { getDb } from '@/lib/db/client';
import { startDraft } from '@/lib/draft/service';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { limitRequest } from '@/lib/rateLimit/request';

export async function POST() {
  try {
    const db = getDb();
    const playerId = await currentPlayerId(db);
    await limitRequest(db, 'draft', playerId);
    return Response.json(await startDraft(db, playerId));
  } catch (err) {
    return errorResponse(err);
  }
}
