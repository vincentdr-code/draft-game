import type { CSSProperties } from 'react';
import type { CardFace } from '@/lib/draft/view';
import styles from './draft.module.css';

const SLOT_LABEL: Record<string, string> = { DST: 'D/ST', COACH: 'COACH' };
const SCHEME_LABEL: Record<string, string> = {
  AIR_RAID: 'AIR RAID', GROUND_POUND: 'GROUND & POUND', BALANCED: 'BALANCED', DEFENSIVE: 'DEFENSIVE',
};
const TIER_CLASS = { S: styles.tierS, A: styles.tierA, B: styles.tierB, C: styles.tierC };

interface Props {
  card: CardFace;
  price: number;
  rating?: number | null;
  disabled?: boolean;
  onPick?: () => void;
}

export function ArcadeCard({ card, price, rating = null, disabled = false, onPick }: Props) {
  const style = {
    '--card-a': card.colors.primary,
    '--card-b': card.colors.secondary,
    '--card-c': card.colors.accent,
  } as CSSProperties;
  const label = `${card.name}, ${card.cityLabel} ${card.season}, tier ${card.tier}, $${price}`;
  const body = (
    <>
      <div className={styles.cardTop}>
        <span>{SLOT_LABEL[card.slot] ?? card.slot}</span>
        <span>${price}</span>
      </div>
      <div className={styles.photo} aria-hidden="true">
        <div className={styles.silhouette} />
      </div>
      <div className={styles.name}>{card.name.toUpperCase()}</div>
      <div className={styles.team}>
        {card.cityLabel.toUpperCase()} &apos;{String(card.season % 100).padStart(2, '0')}
      </div>
      <div className={styles.stats}>{card.statLine}</div>
      {card.scheme && <div className={styles.scheme}>{SCHEME_LABEL[card.scheme] ?? card.scheme}</div>}
      <div className={styles.bottom}>
        <span className={styles.ratingTag}>{rating === null ? 'OVR ??' : `OVR ${rating}`}</span>
        <span className={`${styles.tier} ${TIER_CLASS[card.tier]}`}>{card.tier}</span>
      </div>
    </>
  );
  if (!onPick) {
    return (
      <div className={styles.card} style={style} aria-label={label}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" className={styles.card} style={style} disabled={disabled} onClick={onPick} aria-label={`Pick ${label}`}>
      {body}
    </button>
  );
}
