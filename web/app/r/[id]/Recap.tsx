import Link from 'next/link';
import type { RecapView } from '@/lib/recap/types';
import { ShareButton } from './ShareButton';
import styles from './recap.module.css';

const MODE = { champions: 'CHAMPIONS GAUNTLET', shuffle: 'SHUFFLE' } as const;

export function Recap({ recap }: { recap: RecapView }) {
  const date = new Date(recap.endedAt).toISOString().slice(0, 10);
  const periods = recap.final ? recap.final.human.length : 0;
  return (
    <main className={styles.paper}>
      <header className={styles.masthead}>
        <p className={styles.flag}>THE PLAYDYNASTY TIMES</p>
        <p className={styles.dateline}>
          {date} - {MODE[recap.mode]} - ALL-TIME RANK #{recap.rank}
        </p>
      </header>

      <h1 className={styles.headline}>{recap.headline}</h1>
      <p className={styles.byline}>
        {recap.playerName}&apos;S RUN: {recap.wins}-{recap.losses}, {recap.pointDiff > 0 ? '+' : ''}
        {recap.pointDiff} POINT DIFFERENTIAL{recap.status === 'won' ? ' - DYNASTY!' : ''}
      </p>

      <section aria-label="Roster" className={styles.cards}>
        {recap.cards.map((c) => (
          <article key={c.slot} className={styles.card} style={{ borderColor: c.colors.primary }}>
            <span className={styles.slot}>{c.slot}</span>
            <span className={styles.tier} style={{ background: c.colors.primary }}>{c.tier}</span>
            <strong>{c.name.toUpperCase()}</strong>
            <span>{c.cityLabel.toUpperCase()} {c.season}</span>
            <span className={styles.stat}>{c.statLine}</span>
          </article>
        ))}
      </section>

      {recap.final && (
        <section aria-label="Final game box score">
          <h2 className={styles.section}>FINAL GAME: VS {recap.final.opponent}</h2>
          <p className={styles.small}>{recap.final.subtitle.toUpperCase()}</p>
          <table className={styles.box}>
            <thead>
              <tr>
                <th scope="col">TEAM</th>
                {Array.from({ length: periods }, (_, i) => (
                  <th key={i} scope="col">{i < 4 ? `Q${i + 1}` : 'OT'}</th>
                ))}
                <th scope="col">F</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{recap.playerName}</th>
                {recap.final.human.map((p, i) => <td key={i}>{p}</td>)}
                <td>{recap.final.total.human}</td>
              </tr>
              <tr>
                <th scope="row">{recap.final.opponent}</th>
                {recap.final.opponentPoints.map((p, i) => <td key={i}>{p}</td>)}
                <td>{recap.final.total.opponent}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {recap.games.length > 0 && (
        <section aria-label="Results">
          <h2 className={styles.section}>RESULTS</h2>
          <ol className={styles.results}>
            {recap.games.map((g) => (
              <li key={g.number}>
                GAME {g.number}: {g.won ? 'W' : 'L'} {g.you}-{g.them} VS {g.opponent}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className={styles.row}>
        <ShareButton headline={recap.headline} />
        <Link className={styles.button} href="/draft">DRAFT YOUR OWN</Link>
        <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
      </div>
    </main>
  );
}
