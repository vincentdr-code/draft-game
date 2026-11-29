# PlayDynasty (web)

An all-time football draft browser game. Draft a team of legends under a moving salary cap, then play interactive games against real champion teams (Champions Gauntlet) or other players' teams (Shuffle). Fan-made; not affiliated with the NFL.

## Engine

The game logic lives in `lib/engine` and has no UI dependencies. Import everything from `lib/engine` (its `index.ts`).

- Loop: create a `Game`, then repeat `pending()` (what the game needs next: a call or a clutch moment), `apply(decision)`, until `pending()` returns nothing, then read `result()`.
- `simulate` replays a game from a seed plus an ordered list of decisions.
- `autoPlay` plays a whole game with a policy (bots, balance testing).

## Commands

- `npm run dev` - start the dev server
- `npm test` - run the test suite
- `npm run lint` - lint
- `npm run balance` - run the balance simulation
- `npm run build` - production build

## Deployment

Deploys on Railway.
