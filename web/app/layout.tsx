import type { Metadata } from 'next';
import { Press_Start_2P } from 'next/font/google';
import './globals.css';

const pixel = Press_Start_2P({ weight: '400', subsets: ['latin'], variable: '--font-pixel' });

export const metadata: Metadata = {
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
          respective owners and are used only to identify real teams and seasons.
        </footer>
      </body>
    </html>
  );
}
