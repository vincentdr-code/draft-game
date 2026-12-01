import { Suspense } from 'react';
import { GameClient } from './GameClient';

async function Loader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GameClient gameId={id} />;
}

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main><p>LOADING...</p></main>}>
      <Loader params={params} />
    </Suspense>
  );
}
