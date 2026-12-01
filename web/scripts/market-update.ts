import { getDb } from '../lib/db/client';
import { updateMarket } from '../lib/market/service';
import { weekKey } from '../lib/market/week';
import { pruneLimits } from '../lib/rateLimit/limits';

async function main() {
  const changed = await updateMarket(getDb());
  await pruneLimits(getDb());
  console.log(`Market week ${weekKey(new Date())}: ${changed} prices changed`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
