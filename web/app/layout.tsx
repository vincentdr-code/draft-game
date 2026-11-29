import type { Metadata } from 'next';
import { Press_Start_2P } from 'next/font/google';
import './globals.css';

const pixel = Press_Start_2P({ weight: '400', subsets: ['latin'], variable: '--font-pixel' });

export const metadata: Metadata = {
  title: 'All-Time Draft',
  description: 'Draft an all-time football team under a moving salary cap, then run the gauntlet.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={pixel.variable}>
      <body>
        {children}
        <footer className="disclaimer">
          Fan-made game. Not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL
          Players Association.
        </footer>
      </body>
    </html>
  );
}
