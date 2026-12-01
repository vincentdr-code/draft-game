'use client';

import Link from 'next/link';
import styles from '../../play.module.css';

export default function GameError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className={styles.screen}>
      <p className={styles.banner}>TIMEOUT!</p>
      <p className={styles.text}>THE GAME SCREEN HIT A SNAG. YOUR GAME IS SAVED ON THE SERVER.</p>
      <div className={styles.row}>
        <button type="button" className={styles.button} onClick={() => retry()}>RETRY</button>
        <Link className={styles.button} href="/play">PLAY SCREEN</Link>
      </div>
    </main>
  );
}
