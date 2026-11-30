import { ApiError } from '../errors';

const ALLOWED = /^[A-Za-z0-9 _.-]{2,16}$/;
/** Blocked anywhere, even with spaces or punctuation between letters. */
const BLOCKED_ANYWHERE = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'hitler', 'penis', 'vagina', 'pussy', 'asshole'];
/** Blocked only as whole words, so names like Dickerson or Cassel are allowed. */
const BLOCKED_WORDS = ['ass', 'cock', 'dick', 'nazi', 'rape'];
const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

const normalize = (s: string) => s.toLowerCase().replace(/[013457]/g, (d) => SWAPS[d]);

export function validateDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') throw new ApiError(400, 'Send a name');
  const name = raw.trim().replace(/ +/g, ' ');
  if (!ALLOWED.test(name)) throw new ApiError(400, 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores');
  const plain = normalize(name);
  const joined = plain.replace(/[^a-z]/g, '');
  const words = plain.split(/[^a-z]+/);
  if (BLOCKED_ANYWHERE.some((w) => joined.includes(w)) || words.some((w) => BLOCKED_WORDS.includes(w))) {
    throw new ApiError(400, 'Pick a different name');
  }
  return name;
}
