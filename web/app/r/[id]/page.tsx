import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { getDb } from '@/lib/db/client';
import { ApiError } from '@/lib/errors';
import { isUuid } from '@/lib/http';
import { getRecap } from '@/lib/recap/service';
import type { RecapView } from '@/lib/recap/types';
import { Recap } from './Recap';

type Props = { params: Promise<{ id: string }> };

async function load(id: string): Promise<RecapView | null> {
  // A recap reads the live database, so it is rendered per request, never prerendered.
  await connection();
  if (!isUuid(id)) return null;
  try {
    return await getRecap(getDb(), id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const recap = await load((await params).id);
  if (!recap) return { title: 'PlayDynasty' };
  const description = `${recap.playerName} went ${recap.wins}-${recap.losses} in ${recap.mode === 'champions' ? 'the Champions Gauntlet' : 'Shuffle'}.`;
  return {
    title: `${recap.headline} | PlayDynasty`,
    description,
    openGraph: { title: recap.headline, description, type: 'article' },
    twitter: { card: 'summary_large_image', title: recap.headline, description },
  };
}

async function Loader({ params }: Props) {
  const recap = await load((await params).id);
  if (!recap) notFound();
  return <Recap recap={recap} />;
}

export default function RecapPage({ params }: Props) {
  return (
    <Suspense fallback={<main><p>LOADING...</p></main>}>
      <Loader params={params} />
    </Suspense>
  );
}
