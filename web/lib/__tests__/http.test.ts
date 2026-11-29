import { describe, expect, it } from 'vitest';
import { DraftError } from '../draft/service';
import { errorResponse, isUuid } from '../http';

describe('http helpers', () => {
  it('maps DraftError to its status', async () => {
    const res = errorResponse(new DraftError(409, 'done'));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'done' });
  });

  it('hides unexpected errors behind a 500', async () => {
    const res = errorResponse(new Error('secret details'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong' });
  });

  it('recognises UUIDs', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
  });
});
