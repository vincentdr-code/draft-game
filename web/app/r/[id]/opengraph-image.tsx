import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getDb } from '@/lib/db/client';
import { isUuid } from '@/lib/http';
import { getRecap } from '@/lib/recap/service';

export const alt = 'PlayDynasty run recap';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const NAVY = '#0b0b1e';
const PINK = '#ff2e88';
const YELLOW = '#ffe23d';
const BLUE = '#39d0ff';

// The font does not depend on the request, so it is read once at module scope (per the Next 16 docs).
// ImageResponse supports ttf, otf and woff, not woff2.
const font = await readFile(
  join(process.cwd(), 'node_modules/@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff'),
);

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recap = isUuid(id) ? await getRecap(getDb(), id).catch(() => null) : null;
  const headline = recap?.headline ?? 'DRAFT THE GREATEST TEAM EVER';
  const sub = recap ? `${recap.playerName} - ${recap.wins}-${recap.losses}${recap.status === 'won' ? ' - DYNASTY!' : ''}` : 'PLAYDYNASTY';
  const cards = recap?.cards ?? [];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: NAVY, color: '#e8f7ff', padding: 48, fontFamily: 'Pixel', border: `12px solid ${BLUE}` }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: PINK, fontSize: 40, borderBottom: `6px solid ${YELLOW}`, paddingBottom: 18 }}>
          THE PLAYDYNASTY TIMES
        </div>
        <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: YELLOW, fontSize: 40, lineHeight: 1.5, padding: '0 20px' }}>
          {headline}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 24 }}>
          {cards.map((c) => (
            <div key={c.slot} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 140, padding: 10, border: `4px solid ${c.colors.primary}`, fontSize: 14, gap: 8 }}>
              <span style={{ color: BLUE }}>{c.slot}</span>
              <span>{c.tier}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', fontSize: 22 }}>{sub}</div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Pixel', data: font, style: 'normal', weight: 400 }] },
  );
}
