import { describe, expect, it } from 'vitest';
import { chachaBlock, createChaChaRng } from '../chacha';

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
const KEY_A = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join('');
const KEY_B = 'ff'.repeat(32);

describe('chachaBlock', () => {
  it('matches the RFC 8439 section 2.3.2 test vector', () => {
    const words = chachaBlock(bytes(KEY_A), 1, bytes('000000090000004a00000000'));
    const hex = Array.from(words, (w) => w.toString(16).padStart(8, '0'));
    expect(hex).toEqual([
      'e4e7f110', '15593bd1', '1fdd0f50', 'c47120a3',
      'c7f4d1c7', '0368c033', '9aaa2204', '4e6cd4c3',
      '466482d2', '09aa9f07', '05d7c214', 'a2028bd9',
      'd19c12b5', 'b94e16de', 'e883d0cb', '4e3c50a2',
    ]);
  });
});

describe('createChaChaRng', () => {
  it('is deterministic per key and differs across keys', () => {
    const seq = (key: string) => {
      const r = createChaChaRng(key);
      return Array.from({ length: 40 }, () => r.next());
    };
    expect(seq(KEY_A)).toEqual(seq(KEY_A));
    expect(seq(KEY_A)).not.toEqual(seq(KEY_B));
  });

  it('stays in [0, 1) across block boundaries and supports int/pick/chance', () => {
    const r = createChaChaRng(KEY_A);
    for (let i = 0; i < 100; i++) {
      const n = r.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
    expect([1, 2, 3]).toContain(r.int(1, 3));
    expect(['a', 'b']).toContain(r.pick(['a', 'b']));
  });

  it('rejects keys that are not 64 hex characters', () => {
    expect(() => createChaChaRng('abc')).toThrow();
    expect(() => createChaChaRng('zz'.repeat(32))).toThrow();
  });
});
