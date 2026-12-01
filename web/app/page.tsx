import Link from 'next/link';

export default function Home() {
  return (
    <main className="home">
      <h1>PLAYDYNASTY</h1>
      <p>DRAFT THE GREATEST TEAM EVER. BEAT THE CHAMPIONS.</p>
      <nav className="homeNav">
        <Link href="/draft">DRAFT</Link>
        <Link href="/market">MARKET</Link>
        <Link href="/play">PLAY</Link>
        <Link href="/leaderboard">LEADERS</Link>
        <Link href="/about">ABOUT</Link>
      </nav>
    </main>
  );
}
