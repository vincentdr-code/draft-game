import type { Metadata } from 'next';
import Link from 'next/link';
import styles from '../play/play.module.css';

export const metadata: Metadata = { title: 'About | PlayDynasty' };

export default function AboutPage() {
  return (
    <main className={styles.screen} style={{ textAlign: 'left' }}>
      <h1 className={styles.title}>ABOUT PLAYDYNASTY</h1>
      <p className={styles.text}>
        Draft an all-time football team under a $110 salary cap: a quarterback, running back, receiver, tight end, offensive
        line, defense and coach, each from one real season since 1999. Prices move every Monday with what players draft.
      </p>
      <p className={styles.text}>
        Then play. The Champions Gauntlet pits you against real title teams, one game at a time; win 8 for a DYNASTY.
        Shuffle sends you against other players&apos; teams. You call each drive and stop the clutch meter when it matters.
      </p>
      <p className={styles.text}>Season stats come from the open nflverse data project.</p>
      <h2 className={styles.title}>FINE PRINT</h2>
      <p className={styles.text}>
        Fan-made game. Not affiliated with, endorsed or sponsored by the NFL, its teams, its players or the NFL Players
        Association. NFL, Super Bowl, team names and player names are trademarks or property of their respective owners and
        are used only to identify real teams and seasons. No logos, uniforms or photos are used; team colors are
        approximations.
      </p>
      <div className={styles.row}>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
