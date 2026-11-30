import { rngFromWords, type Rng } from './rng';

const rotl = (v: number, n: number) => ((v << n) | (v >>> (32 - n))) >>> 0;

function quarter(s: Uint32Array, a: number, b: number, c: number, d: number): void {
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 16);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 12);
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 8);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 7);
}

const wordLE = (b: Uint8Array, i: number) => ((b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0);

/** The ChaCha20 block function (RFC 8439): 32-byte key, 32-bit counter, 12-byte nonce -> 16 output words. */
export function chachaBlock(key: Uint8Array, counter: number, nonce: Uint8Array): Uint32Array {
  if (key.length !== 32) throw new Error('ChaCha20 needs a 32-byte key');
  if (nonce.length !== 12) throw new Error('ChaCha20 needs a 12-byte nonce');
  const init = new Uint32Array(16);
  init.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
  for (let i = 0; i < 8; i++) init[4 + i] = wordLE(key, i * 4);
  init[12] = counter >>> 0;
  for (let i = 0; i < 3; i++) init[13 + i] = wordLE(nonce, i * 4);
  const s = Uint32Array.from(init);
  for (let round = 0; round < 10; round++) {
    quarter(s, 0, 4, 8, 12); quarter(s, 1, 5, 9, 13); quarter(s, 2, 6, 10, 14); quarter(s, 3, 7, 11, 15);
    quarter(s, 0, 5, 10, 15); quarter(s, 1, 6, 11, 12); quarter(s, 2, 7, 8, 13); quarter(s, 3, 4, 9, 14);
  }
  for (let i = 0; i < 16; i++) s[i] = (s[i] + init[i]) >>> 0;
  return s;
}

/** A ChaCha20 keystream as an Rng: zero nonce, counter from 0, the 16 words of each block in order. */
export function createChaChaRng(keyHex: string): Rng {
  if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error('key must be 64 hex characters');
  const key = Uint8Array.from(keyHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const nonce = new Uint8Array(12);
  let counter = 0;
  let block = chachaBlock(key, counter++, nonce);
  let i = 0;
  return rngFromWords(() => {
    if (i === 16) {
      block = chachaBlock(key, counter++, nonce);
      i = 0;
    }
    return block[i++];
  });
}
