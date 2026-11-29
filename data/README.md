# PlayDynasty data build

Turns nflverse data (1999-2025) into the card and champion JSON the game uses.

## What the build does

`playdynasty_data.build` loads the raw nflverse tables (player stats, team stats,
weekly team stats, schedules), rates every QB/RB/WR/TE season plus team-season OL,
DST and COACH units, assigns tiers and base prices, picks the 27 Super Bowl
champion rosters (starting QB from schedules, coach scheme from team tendencies),
and writes four files to `data/out/`:

- `cards.json`, `champions.json` - the full output
- `cards.fixture.json`, `champions.fixture.json` - a small sample (seasons 2000 and 2007) for tests elsewhere

Champion `teamRating` mirrors the engine's strength math in `web/lib/engine/strength.ts`
(see `playdynasty_data/strength.py`); keep the two in sync.

## Running it

```
cd data
python -m venv .venv
./.venv/Scripts/python -m pip install -r requirements.txt   # Windows; use .venv/bin/python elsewhere
PYTHONIOENCODING=utf-8 ./.venv/Scripts/python -m playdynasty_data.build
```

Tests:

```
./.venv/Scripts/python -m pytest              # offline
./.venv/Scripts/python -m pytest -m network   # sanity checks against the real data
```

## Raw data snapshot

`data/raw/*.parquet` is the nflverse snapshot the committed outputs were built from
(fetched 2026-11-29 with nflreadpy 0.1.5). It is committed so the build is
reproducible offline. To refresh: delete `data/raw/*.parquet` and rebuild; the
files are re-downloaded. Expect the outputs to change.

## Display note

The `team` field uses today's franchise codes for every season (for example `LA`
for the 1999 St. Louis Rams, `LV` for the Oakland Raiders). It is an identifier and
must not be displayed. Show `cityLabel` (the period-correct city) instead.
