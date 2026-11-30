import { ApiError } from '../errors';

const ALLOWED = /^[A-Za-z0-9 _.-]{2,16}$/;
/** Blocked anywhere, even with spaces or punctuation between letters. */
const BLOCKED_ANYWHERE = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'hitler', 'penis', 'vagina', 'pussy', 'asshole', 'dickhead', 'cocksucker', 'chink', 'retard', 'twat', 'dildo', 'jizz', 'wank', 'kkk'];
/** Blocked only as whole words, so names like Dickerson or Cassel are allowed. */
const BLOCKED_WORDS = ['ass', 'nazi', 'nazis', 'rape', 'rapist', 'rapes', 'raped', 'kike', 'spic', 'fag', 'fags', 'dyke', 'slut', 'cum', 'tits', 'porn', 'pedo'];
const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

const normalize = (s: string) => s.toLowerCase().replace(/[013457]/g, (d) => SWAPS[d]);

export function validateDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') throw new ApiError(400, 'Send a name');
  const name = raw.trim().replace(/ +/g, ' ');
  if (!ALLOWED.test(name)) throw new ApiError(400, 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores');
  const plain = normalize(name);
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  // Joined letters of each run of consecutive single-letter tokens ("F U C K").
  const runs: string[] = [];
  let run = '';
  for (const w of words) {
    if (w.length === 1) run += w;
    else {
      if (run) runs.push(run);
      run = '';
    }
  }
  if (run) runs.push(run);
  const hits = (t: string) => BLOCKED_ANYWHERE.some((b) => t.includes(b));
  if (words.some(hits) || runs.some((r) => hits(r) || BLOCKED_WORDS.includes(r)) || words.some((w) => BLOCKED_WORDS.includes(w))) {
    throw new ApiError(400, 'Pick a different name');
  }
  return name;
}
