import { unstable_rethrow } from 'next/navigation';
import { DraftError } from './draft/service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function errorResponse(err: unknown): Response {
  unstable_rethrow(err);
  if (err instanceof DraftError) return Response.json({ error: err.message }, { status: err.status });
  console.error(err);
  return Response.json({ error: 'Something went wrong' }, { status: 500 });
}
