import { getDb } from '@/lib/db/client';
import { startDraft } from '@/lib/draft/service';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';

export async function POST() {
  try {
    const db = getDb();
    return Response.json(await startDraft(db, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
