import { describe, expect, it } from 'vitest';
import { rateLimits } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { ApiError } from '../../errors';
import { LIMITS, clientIp, enforceLimit, ipKey, pruneLimits } from '../limits';

const T0 = new Date('2026-12-01T15:00:00Z');
const P = '11111111-1111-4111-8111-111111111111';
const Q = '22222222-2222-4222-8222-222222222222';

describe('clientIp', () => {
  it('prefers x-real-ip, then the last x-forwarded-for entry', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4');
    expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 5.6.7.8' }))).toBe('5.6.7.8');
    expect(clientIp(new Headers())).toBe('local');
  });
});

describe('ipKey', () => {
  it('hashes the address with the salt and never returns it', () => {
    const key = ipKey('1.2.3.4', 'salt');
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain('1.2.3.4');
    expect(ipKey('1.2.3.4', 'other')).not.toBe(key);
  });
});

describe('enforceLimit', () => {
  it('allows up to the per-player limit, then refuses with 429', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.player; i++) await enforceLimit(db, 'draft', 'ip-a', P, T0);
    const err = await enforceLimit(db, 'draft', 'ip-a', P, T0).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
  });

  it('limits one IP across many players', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.ip; i++) {
      await enforceLimit(db, 'draft', 'ip-b', i % 2 ? P : Q, T0).catch(() => undefined);
    }
    await expect(enforceLimit(db, 'draft', 'ip-b', '33333333-3333-4333-8333-333333333333', T0)).rejects.toThrow(ApiError);
  });

  it('starts fresh in the next hour and counts actions separately', async () => {
    const db = await seededTestDb();
    for (let i = 0; i < LIMITS.draft.player; i++) await enforceLimit(db, 'draft', 'ip-c', P, T0);
    await expect(enforceLimit(db, 'run', 'ip-c', P, T0)).resolves.toBeUndefined();
    await expect(enforceLimit(db, 'draft', 'ip-c', P, new Date(T0.getTime() + 3_600_000))).resolves.toBeUndefined();
  });
});

describe('pruneLimits', () => {
  it('deletes windows older than a day', async () => {
    const db = await seededTestDb();
    await enforceLimit(db, 'draft', 'ip-d', P, new Date(T0.getTime() - 2 * 86_400_000));
    await enforceLimit(db, 'draft', 'ip-d', P, T0);
    await pruneLimits(db, T0);
    const rows = await db.select().from(rateLimits);
    expect(rows).toHaveLength(2); // the ip and player rows of the current window
  });
});
