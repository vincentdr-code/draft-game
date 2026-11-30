import { connection } from 'next/server';
import { getDb } from '@/lib/db/client';
import { errorResponse } from '@/lib/http';
import { currentPlayerId } from '@/lib/player';
import { getMe } from '@/lib/player/service';

export async function GET() {
  try {
    await connection();
    const db = getDb();
    return Response.json(await getMe(db, await currentPlayerId(db)));
  } catch (err) {
    return errorResponse(err);
  }
}
