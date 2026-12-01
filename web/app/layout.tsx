import type { Metadata } from 'next';
import { Press_Start_2P } from 'next/font/google';
import Link from 'next/link';
import Script from 'next/script';
import './globals.css';

const pixel = Press_Start_2P({ weight: '400', subsets: ['latin'], variable: '--font-pixel' });

// NPS widget from the Beacon NPS service. Both variables must be set at build time to enable it.
const npsSrc = process.env.NEXT_PUBLIC_NPS_SRC;
const npsSurvey = process.env.NEXT_PUBLIC_NPS_SURVEY;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3011'),
  title: 'PlayDynasty',
  description: 'Draft an all-time football team under a moving salary cap, then take on the champions.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={pixel.variable}>
      <body>
        {children}
        <footer className="disclaimer">
          Fan-made game. Not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL
          Players Association. NFL, Super Bowl, team names and player names are trademarks or property of their
          respective owners and are used only to identify real teams and seasons. <Link href="/about">ABOUT</Link>
        </footer>
        {npsSrc && npsSurvey && (
          <Script src={npsSrc} data-survey={npsSurvey} data-auto="false" strategy="lazyOnload" />
        )}
      </body>
    </html>
  );
}
