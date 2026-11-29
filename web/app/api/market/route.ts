import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { DraftError } from '@/lib/draft/service';
import { SLOTS, type Slot } from '@/lib/engine/types';
import { errorResponse } from '@/lib/http';
import { marketMovers } from '@/lib/market/service';

export async function GET(req: NextRequest) {
  try {
    const slot = (req.nextUrl.searchParams.get('slot') ?? 'QB').toUpperCase();
    if (!(SLOTS as readonly string[]).includes(slot)) throw new DraftError(400, 'Unknown slot');
    return Response.json(await marketMovers(getDb(), slot as Slot));
  } catch (err) {
    return errorResponse(err);
  }
}
