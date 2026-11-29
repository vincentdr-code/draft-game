# Plan 2: Data Build — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn nflverse data for the 1999–2025 seasons into PlayDynasty's card pool (player-seasons, OL and D/ST team units, coach-seasons with schemes, each with an era-adjusted rating, tier, base price, stat line and neon colors) and the 27 Super Bowl champion rosters, written as JSON for Plan 3 to load.

**Architecture:** A small Python package in `data/playdynasty_data/` built on polars. `fetch.py` downloads (and caches) four nflverse tables. Pure functions turn them into rated card tables: `players.py` (QB/RB/WR/TE), `teamseasons.py` + `units.py` (OL, D/ST, coach), then `tiers.py` assigns tiers and prices and `champions.py` builds the champion rosters. `build.py` wires it together and writes `data/out/cards.json`, `data/out/champions.json` and a small fixture pair for tests. Every function except `fetch.py` is tested offline with synthetic data.

**Tech Stack:** Python 3.13+ (3.14 locally), nflreadpy 0.1.5, polars 2.2.0, pytest. GitHub Actions job added to the existing CI.

**Spec:** `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md` sections 4 (cards and ratings), 8 (champion rosters) and 10 (data).

---

## Facts about the data (checked against the real nflverse tables)

- `nfl.load_player_stats(seasons, summary_level="reg")`: one row per player per regular season. Key columns: `player_id`, `player_display_name`, `position` (QB, RB, FB, WR, TE, …; a few nulls), `season`, `season_type` (always `"REG"`), `recent_team`, `attempts`, `passing_yards`, `passing_tds`, `passing_interceptions`, `sacks_suffered`, `passing_epa`, `carries`, `rushing_yards`, `rushing_tds`, `rushing_epa`, `targets`, `receptions`, `receiving_yards`, `receiving_tds`, `receiving_epa`.
- `nfl.load_team_stats(seasons, summary_level="reg")`: one row per team season (occasionally one row with a null `team`, which must be dropped). Same offense columns plus `games`, `def_interceptions`, `fumble_recovery_opp`, `def_sacks`, `special_teams_tds`.
- `nfl.load_team_stats(seasons, summary_level="week")`: one row per team per game with `season_type` (`"REG"` or `"POST"`), `week`, `team`, `opponent_team`.
- `nfl.load_schedules(seasons)`: one row per game. `game_type` is one of `REG`, `WC`, `DIV`, `CON`, `SB`. Columns used: `season`, `game_type`, `home_team`, `away_team`, `home_score`, `away_score`, `home_coach`, `away_coach`. All 27 Super Bowls from 1999–2025 have scores.
- **Team codes differ.** Stats tables use today's franchise codes for every season (the 1999 Rams are `LA`, the 2005 Chargers `LAC`, the 2002 Raiders `LV`). Schedules use the historical codes `STL`, `SD`, `OAK`. Everything is normalized to the current codes; display labels come from `(team, season)`.
- Stats are nflverse play-by-play totals and can differ slightly from official stats (for example Marshall Faulk 1999 shows 1,327 rushing yards).
- On Windows, set `PYTHONIOENCODING=utf-8` before printing polars tables, or printing names with accents fails.

## Files

```
data/
  requirements.txt              pinned dependencies
  pytest.ini                    test config, "network" marker
  playdynasty_data/
    __init__.py
    teams.py                    code normalization, city labels, short year, neon colors
    names.py                    "Tom Brady" -> "T. Brady"
    ratings.py                  rate(): era-adjusted 40-99 rating
    players.py                  rated QB/RB/WR/TE rows
    teamseasons.py              one row per team season (results, coach, unit stats)
    units.py                    rated OL, D/ST and coach rows; coach schemes
    statline.py                 display stat line per slot
    tiers.py                    tiers and base prices
    champions.py                Super Bowl winners, titles, rosters
    fetch.py                    nflverse download + parquet cache (RawData)
    build.py                    assemble cards and champions, write JSON, CLI
  tests/
    conftest.py                 synthetic 2000 season (4 teams) as RawData
    test_teams.py  test_names.py  test_ratings.py  test_players.py
    test_teamseasons.py  test_units.py  test_statline.py  test_tiers.py
    test_champions.py  test_build.py  test_real_data.py (network)
  out/
    cards.json  champions.json  cards.fixture.json  champions.fixture.json
  raw/                          parquet cache (already git-ignored)
```

Card JSON shape (camelCase, for the TypeScript side):

```json
{
  "id": "QB-2007-00-0019596", "slot": "QB", "name": "T. Brady", "fullName": "Tom Brady",
  "season": 2007, "team": "NE", "cityLabel": "New England", "rating": 97, "tier": "S",
  "basePrice": 34, "statLine": "4,806 YDS | 50 TD | 8 INT",
  "colors": { "primary": "#3a7bff", "secondary": "#ff3b4e", "accent": "#d8e2ff" },
  "draftable": true
}
```
Coach cards add `"scheme"`. Slot codes match the engine: `QB RB WR TE OL DST COACH`.

All commands run from `data/` unless stated. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Package skeleton, test setup and CI

**Files:**
- Create: `data/requirements.txt`, `data/pytest.ini`, `data/playdynasty_data/__init__.py`, `data/tests/test_smoke.py`
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Branch**

This plan is committed on branch `plan-2-data` (cut from `main`). From the repo root: `git checkout plan-2-data && git pull`

- [ ] **Step 2: Create the files**

`data/requirements.txt`:
```
nflreadpy==0.1.5
polars==2.2.0
pytest>=8.3,<10
```

`data/pytest.ini`:
```ini
[pytest]
testpaths = tests
pythonpath = .
markers =
    network: downloads real nflverse data (slow; run explicitly with -m network)
addopts = -m "not network"
```

`data/playdynasty_data/__init__.py`:
```python
"""PlayDynasty data build: nflverse -> cards and champion rosters."""
```

`data/tests/test_smoke.py`:
```python
import playdynasty_data


def test_package_imports():
    assert playdynasty_data.__doc__
```

- [ ] **Step 3: Virtual environment and first run**

```bash
cd data
python -m venv .venv
./.venv/Scripts/python -m pip install -r requirements.txt   # on macOS/Linux: ./.venv/bin/python
./.venv/Scripts/python -m pytest
```
Expected: `1 passed`. Add `.venv/` to the repo root `.gitignore` (append a line `.venv/`).

- [ ] **Step 4: CI job**

Append to `.github/workflows/ci.yml` under `jobs:` (same indentation as `web:`):
```yaml
  data:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: data
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.13'
          cache: pip
          cache-dependency-path: data/requirements.txt
      - run: pip install -r requirements.txt
      - run: python -m pytest
```

- [ ] **Step 5: Commit**

```bash
cd ..
git add data .github/workflows/ci.yml .gitignore
git commit -m "Add data build package skeleton and CI job"
```

---

### Task 2: Teams — codes, labels, colors

**Files:**
- Create: `data/playdynasty_data/teams.py`
- Test: `data/tests/test_teams.py`

- [ ] **Step 1: Write the failing test**

`data/tests/test_teams.py`:
```python
import re

import pytest

from playdynasty_data.teams import FRANCHISES, city_label, normalize_team, short_year, team_colors


def test_normalizes_historical_codes():
    assert normalize_team("STL") == "LA"
    assert normalize_team("SD") == "LAC"
    assert normalize_team("OAK") == "LV"
    assert normalize_team("NE") == "NE"


def test_relocated_franchises_get_era_labels():
    assert city_label("LA", 1999) == "St. Louis"
    assert city_label("LA", 2016) == "Los Angeles (NFC)"
    assert city_label("LAC", 2016) == "San Diego"
    assert city_label("LAC", 2017) == "Los Angeles (AFC)"
    assert city_label("LV", 2019) == "Oakland"
    assert city_label("LV", 2020) == "Las Vegas"


def test_new_york_teams_carry_conference():
    assert city_label("NYG", 2007) == "New York (NFC)"
    assert city_label("NYJ", 2007) == "New York (AFC)"


def test_unknown_code_raises():
    with pytest.raises(ValueError):
        city_label("XXX", 2000)


def test_short_year():
    assert short_year(2000) == "'00"
    assert short_year(2007) == "'07"
    assert short_year(1999) == "'99"


def test_every_franchise_has_three_hex_colors():
    assert len(FRANCHISES) == 32
    for code in FRANCHISES:
        colors = team_colors(code)
        assert set(colors) == {"primary", "secondary", "accent"}
        for value in colors.values():
            assert re.fullmatch(r"#[0-9a-f]{6}", value), (code, value)
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_teams.py`
Expected: FAIL, `ModuleNotFoundError: No module named 'playdynasty_data.teams'`.

- [ ] **Step 3: Implement**

`data/playdynasty_data/teams.py`:
```python
"""Franchise codes, display labels and neon colors.

nflverse stats tables use today's franchise codes for every season; schedules use the
historical codes STL, SD and OAK. Everything here works on the current codes.
"""

HISTORICAL_TO_CURRENT = {"STL": "LA", "SD": "LAC", "OAK": "LV"}

_FIXED_CITY = {
    "ARI": "Arizona", "ATL": "Atlanta", "BAL": "Baltimore", "BUF": "Buffalo", "CAR": "Carolina",
    "CHI": "Chicago", "CIN": "Cincinnati", "CLE": "Cleveland", "DAL": "Dallas", "DEN": "Denver",
    "DET": "Detroit", "GB": "Green Bay", "HOU": "Houston", "IND": "Indianapolis", "JAX": "Jacksonville",
    "KC": "Kansas City", "MIA": "Miami", "MIN": "Minnesota", "NE": "New England", "NO": "New Orleans",
    "NYG": "New York (NFC)", "NYJ": "New York (AFC)", "PHI": "Philadelphia", "PIT": "Pittsburgh",
    "SEA": "Seattle", "SF": "San Francisco", "TB": "Tampa Bay", "TEN": "Tennessee", "WAS": "Washington",
}

# Neon-ified approximations of team colors (never exact): primary, secondary, accent.
_COLORS = {
    "ARI": ("#ff2e4d", "#ffd23a", "#ffe0e6"), "ATL": ("#ff2e4d", "#c9d6e3", "#ffb3bf"),
    "BAL": ("#a24bff", "#ffcf3a", "#e3c8ff"), "BUF": ("#2e6bff", "#ff3b4e", "#cfe0ff"),
    "CAR": ("#1fb6ff", "#c9d6e3", "#bdf2ff"), "CHI": ("#3a5bff", "#ff8a2e", "#d0d8ff"),
    "CIN": ("#ff8a2e", "#c9d6e3", "#ffd8b8"), "CLE": ("#ff7a2e", "#c98a4a", "#ffe0c8"),
    "DAL": ("#3a7bff", "#c9d6e3", "#d8e2ff"), "DEN": ("#ff7a2e", "#3a5bff", "#ffe0c8"),
    "DET": ("#1fb6ff", "#c9d6e3", "#9fe7ff"), "GB": ("#2ee07a", "#ffd23a", "#c8ffd8"),
    "HOU": ("#3a5bff", "#ff3b4e", "#d0d8ff"), "IND": ("#3a7bff", "#e8f7ff", "#cfe0ff"),
    "JAX": ("#1fd6d6", "#ffd23a", "#c8fff8"), "KC": ("#ff3030", "#ffcc2e", "#fff3b0"),
    "LA": ("#2e6bff", "#ffd23a", "#cfe0ff"), "LAC": ("#2ec4ff", "#ffd23a", "#c8f0ff"),
    "LV": ("#c9d6e3", "#7d7d9a", "#ffffff"), "MIA": ("#1fd6c4", "#ff8a2e", "#c8fff4"),
    "MIN": ("#a24bff", "#ffd23a", "#e3c8ff"), "NE": ("#3a7bff", "#ff3b4e", "#d8e2ff"),
    "NO": ("#e0c46a", "#c9d6e3", "#fff3c8"), "NYG": ("#3a5bff", "#ff3b4e", "#d0d8ff"),
    "NYJ": ("#2ee07a", "#e8f7ff", "#c8ffd8"), "PHI": ("#1fc4a0", "#c9d6e3", "#c8fff0"),
    "PIT": ("#ffd23a", "#c9d6e3", "#fff3b0"), "SEA": ("#2e8bff", "#7dff8a", "#d0e8ff"),
    "SF": ("#ff3030", "#e0c46a", "#ffd8d8"), "TB": ("#ff3b4e", "#ff8a2e", "#ffd8dc"),
    "TEN": ("#4ab8ff", "#ff3b4e", "#d0eeff"), "WAS": ("#d6334f", "#ffd23a", "#ffd8e0"),
}

FRANCHISES = tuple(sorted(_COLORS))


def normalize_team(code: str) -> str:
    return HISTORICAL_TO_CURRENT.get(code, code)


def city_label(team: str, season: int) -> str:
    if team == "LA":
        return "St. Louis" if season <= 2015 else "Los Angeles (NFC)"
    if team == "LAC":
        return "San Diego" if season <= 2016 else "Los Angeles (AFC)"
    if team == "LV":
        return "Oakland" if season <= 2019 else "Las Vegas"
    try:
        return _FIXED_CITY[team]
    except KeyError:
        raise ValueError(f"Unknown team code {team!r}") from None


def short_year(season: int) -> str:
    return f"'{season % 100:02d}"


def team_colors(team: str) -> dict[str, str]:
    primary, secondary, accent = _COLORS[team]
    return {"primary": primary, "secondary": secondary, "accent": accent}
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_teams.py`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/teams.py tests/test_teams.py
git commit -m "Add team codes, city labels and neon colors"
```

---

### Task 3: Short names

**Files:**
- Create: `data/playdynasty_data/names.py`
- Test: `data/tests/test_names.py`

- [ ] **Step 1: Write the failing test**

`data/tests/test_names.py`:
```python
from playdynasty_data.names import short_name


def test_first_initial_and_rest():
    assert short_name("Tom Brady") == "T. Brady"
    assert short_name("Odell Beckham Jr.") == "O. Beckham Jr."
    assert short_name("A.J. Green") == "A. Green"


def test_single_word_and_blank():
    assert short_name("Nene") == "Nene"
    assert short_name("  Brian   Billick ") == "B. Billick"
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_names.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/names.py`:
```python
def short_name(full_name: str) -> str:
    """'Tom Brady' -> 'T. Brady'. Single names are returned unchanged."""
    parts = full_name.split()
    if len(parts) < 2:
        return " ".join(parts)
    return f"{parts[0][0]}. {' '.join(parts[1:])}"
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_names.py`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/names.py tests/test_names.py
git commit -m "Add short display names"
```

---

### Task 4: Era-adjusted ratings

**Files:**
- Create: `data/playdynasty_data/ratings.py`
- Test: `data/tests/test_ratings.py`

`rate()` scores every row against the mean and spread of the **eligible** rows in the same season, combines the weighted z-scores, re-standardizes the combination per season, and maps it to `70 + 9 × z`, rounded and clamped to 40–99. Because every season is standardized on its own, a 2004 season and a 2023 season are judged against their own eras.

- [ ] **Step 1: Write the failing test**

`data/tests/test_ratings.py`:
```python
import polars as pl

from playdynasty_data.ratings import rate


def frame(rows):
    return pl.DataFrame(rows, schema={"season": pl.Int64, "x": pl.Float64, "eligible": pl.Boolean}, orient="row")


def test_each_season_is_rated_against_itself():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2001, 10, True), (2001, 20, True), (2001, 30, True)])
    out = rate(df, {"x": 1.0}).sort(["season", "x"])
    assert out["rating"].to_list() == [59, 70, 81, 59, 70, 81]


def test_negative_weight_means_lower_is_better():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True)])
    out = rate(df, {"x": -1.0}).sort("x")
    assert out["rating"].to_list() == [81, 70, 59]


def test_ineligible_rows_are_scored_but_do_not_move_the_baseline():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2000, 4, False)])
    out = rate(df, {"x": 1.0}).sort("x")
    assert out["rating"].to_list() == [59, 70, 81, 92]


def test_ratings_are_clamped():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2000, 40, False), (2000, -40, False)])
    out = rate(df, {"x": 1.0})
    assert out["rating"].max() == 99
    assert out["rating"].min() == 40


def test_zero_spread_does_not_crash():
    df = frame([(2000, 5, True), (2000, 5, True)])
    out = rate(df, {"x": 1.0})
    assert out["rating"].to_list() == [70, 70]


def test_keeps_input_columns_and_adds_z():
    df = frame([(2000, 1, True), (2000, 3, True)])
    out = rate(df, {"x": 1.0})
    assert set(out.columns) == {"season", "x", "eligible", "z", "rating"}
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_ratings.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/ratings.py`:
```python
import polars as pl

RATING_CENTER = 70
RATING_SCALE = 9
RATING_MIN = 40
RATING_MAX = 99


def _safe(spread: pl.Expr) -> pl.Expr:
    return pl.when(spread > 0).then(spread).otherwise(1.0)


def rate(df: pl.DataFrame, metrics: dict[str, float], eligible_col: str = "eligible") -> pl.DataFrame:
    """Adds `z` (composite, standardized per season) and `rating` (40-99).

    metrics maps column -> weight; a negative weight means lower is better.
    Means and spreads come only from eligible rows of the same season, but every row is scored.
    """
    stats = (
        df.filter(pl.col(eligible_col))
        .group_by("season")
        .agg(
            [pl.col(m).mean().alias(f"{m}__mean") for m in metrics]
            + [pl.col(m).std(ddof=0).alias(f"{m}__std") for m in metrics]
        )
    )
    out = df.join(stats, on="season", how="left")
    composite = sum(
        weight * ((pl.col(m) - pl.col(f"{m}__mean")) / _safe(pl.col(f"{m}__std"))) for m, weight in metrics.items()
    )
    out = out.with_columns(composite.alias("_raw"))
    raw_stats = (
        out.filter(pl.col(eligible_col))
        .group_by("season")
        .agg(pl.col("_raw").mean().alias("_raw_mean"), pl.col("_raw").std(ddof=0).alias("_raw_std"))
    )
    out = out.join(raw_stats, on="season", how="left").with_columns(
        ((pl.col("_raw") - pl.col("_raw_mean")) / _safe(pl.col("_raw_std"))).alias("z")
    )
    out = out.with_columns(
        (RATING_CENTER + RATING_SCALE * pl.col("z")).round(0).clip(RATING_MIN, RATING_MAX).cast(pl.Int64).alias("rating")
    )
    helper_cols = [c for c in out.columns if "__" in c] + ["_raw", "_raw_mean", "_raw_std"]
    return out.drop(helper_cols)
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_ratings.py`
Expected: PASS (6 tests). If `test_each_season_is_rated_against_itself` is off by one on a value, check that `std(ddof=0)` (population spread) is used in both places.

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/ratings.py tests/test_ratings.py
git commit -m "Add era-adjusted rating function"
```

---

### Task 5: Synthetic test season

**Files:**
- Create: `data/playdynasty_data/fetch.py` (the `RawData` container only; the download comes in Task 11)
- Create: `data/tests/conftest.py`

The synthetic 2000 season has four teams. Stats tables use current codes (`BAL`, `NYG`, `LA`, `LV`); the schedule uses historical codes (`BAL`, `NYG`, `STL`, `OAK`), exactly like nflverse. Baltimore has the best defense and wins the Super Bowl over the Giants. Baltimore's tight end has only 40 targets (below the 60 minimum), so the champion-roster exemption is exercised, and Baltimore's backup QB must never appear.

- [ ] **Step 1: RawData container**

`data/playdynasty_data/fetch.py`:
```python
from dataclasses import dataclass

import polars as pl


@dataclass(frozen=True)
class RawData:
    player_stats: pl.DataFrame  # load_player_stats(summary_level="reg")
    team_stats: pl.DataFrame  # load_team_stats(summary_level="reg")
    team_weekly: pl.DataFrame  # load_team_stats(summary_level="week")
    schedules: pl.DataFrame  # load_schedules()
```

- [ ] **Step 2: Fixture**

`data/tests/conftest.py`:
```python
from itertools import permutations

import polars as pl
import pytest

from playdynasty_data.fetch import RawData

SEASON = 2000
PLAYER_NUMERIC = [
    "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "passing_epa",
    "carries", "rushing_yards", "rushing_tds", "rushing_epa",
    "targets", "receptions", "receiving_yards", "receiving_tds", "receiving_epa",
]


def player(pid, name, pos, team, **stats):
    row = {"player_id": pid, "player_display_name": name, "position": pos, "season": SEASON,
           "season_type": "REG", "recent_team": team}
    for col in PLAYER_NUMERIC:
        row[col] = float(stats.get(col, 0))
    return row


PLAYERS = [
    player("BALQB", "Trent Dilfer", "QB", "BAL", attempts=400, passing_yards=2800, passing_tds=18, passing_interceptions=10, sacks_suffered=30, passing_epa=20),
    player("BALQB2", "Tony Banks", "QB", "BAL", attempts=50, passing_yards=300, passing_tds=1, passing_interceptions=3, sacks_suffered=5, passing_epa=-10),
    player("NYGQB", "Kerry Collins", "QB", "NYG", attempts=520, passing_yards=3600, passing_tds=22, passing_interceptions=13, sacks_suffered=25, passing_epa=40),
    player("LAQB", "Kurt Warner", "QB", "LA", attempts=450, passing_yards=4000, passing_tds=35, passing_interceptions=12, sacks_suffered=20, passing_epa=110),
    player("LVQB", "Rich Gannon", "QB", "LV", attempts=470, passing_yards=3400, passing_tds=28, passing_interceptions=11, sacks_suffered=28, passing_epa=80),
    player("BALRB", "Jamal Lewis", "RB", "BAL", carries=300, rushing_yards=1360, rushing_tds=6, rushing_epa=5, receiving_yards=300),
    player("NYGRB", "Tiki Barber", "RB", "NYG", carries=210, rushing_yards=1000, rushing_tds=8, rushing_epa=10, receiving_yards=700, receiving_tds=1),
    player("LARB", "Marshall Faulk", "RB", "LA", carries=250, rushing_yards=1360, rushing_tds=18, rushing_epa=40, receiving_yards=830, receiving_tds=8),
    player("LVRB", "Tyrone Wheatley", "RB", "LV", carries=230, rushing_yards=1040, rushing_tds=9, rushing_epa=0, receiving_yards=150, receiving_tds=1),
    player("BALWR", "Qadry Ismail", "WR", "BAL", targets=100, receptions=49, receiving_yards=650, receiving_tds=2, receiving_epa=5),
    player("NYGWR", "Amani Toomer", "WR", "NYG", targets=130, receptions=78, receiving_yards=1094, receiving_tds=7, receiving_epa=15),
    player("LAWR", "Torry Holt", "WR", "LA", targets=120, receptions=82, receiving_yards=1635, receiving_tds=6, receiving_epa=45),
    player("LVWR", "Tim Brown", "WR", "LV", targets=140, receptions=76, receiving_yards=1128, receiving_tds=11, receiving_epa=30),
    player("BALTE", "Shannon Sharpe", "TE", "BAL", targets=40, receptions=30, receiving_yards=400, receiving_tds=3, receiving_epa=3),
    player("NYGTE", "Pete Mitchell", "TE", "NYG", targets=70, receptions=40, receiving_yards=300, receiving_tds=1, receiving_epa=0),
    player("LATE", "Roland Williams", "TE", "LA", targets=65, receptions=30, receiving_yards=250, receiving_tds=2, receiving_epa=2),
    player("LVTE", "Ricky Dudley", "TE", "LV", targets=80, receptions=29, receiving_yards=350, receiving_tds=4, receiving_epa=4),
]

# team: attempts, carries, sacks_suffered, rushing_yards, rushing_epa, def_interceptions, fumble_recovery_opp, def_sacks, special_teams_tds
TEAM_STATS = {
    "BAL": (450, 480, 35, 2100, -5, 23, 26, 35, 2),
    "NYG": (560, 450, 28, 1900, 5, 15, 12, 40, 1),
    "LA": (520, 400, 22, 1800, 20, 12, 10, 30, 0),
    "LV": (500, 520, 30, 2400, 15, 14, 14, 33, 1),
}
SCHEDULE_CODE = {"BAL": "BAL", "NYG": "NYG", "LA": "STL", "LV": "OAK"}
COACH = {"BAL": "Brian Billick", "NYG": "Jim Fassel", "LA": "Mike Martz", "LV": "Jon Gruden"}
OFFENSE_POINTS = {"BAL": 20, "NYG": 21, "LA": 30, "LV": 27}
DEFENSE_ADJ = {"BAL": -8, "NYG": 0, "LA": 3, "LV": 0}
OFFENSE_EPA = {"BAL": 0.5, "NYG": 1.0, "LA": 4.0, "LV": 2.5}  # per game, pass and rush each


def _team_stats():
    rows = []
    for team, (att, car, sk, ry, repa, dint, frec, dsk, sttd) in TEAM_STATS.items():
        rows.append({"season": SEASON, "season_type": "REG", "team": team, "games": 6, "attempts": att,
                     "carries": car, "sacks_suffered": sk, "rushing_yards": ry, "rushing_epa": float(repa),
                     "def_interceptions": dint, "fumble_recovery_opp": frec, "def_sacks": float(dsk),
                     "special_teams_tds": sttd})
    rows.append({"season": SEASON, "season_type": "REG", "team": None, "games": 0, "attempts": 0, "carries": 0,
                 "sacks_suffered": 0, "rushing_yards": 0, "rushing_epa": 0.0, "def_interceptions": 0,
                 "fumble_recovery_opp": 0, "def_sacks": 0.0, "special_teams_tds": 0})
    return pl.DataFrame(rows)


def _schedules():
    rows = []
    for home, away in permutations(TEAM_STATS, 2):
        rows.append({"season": SEASON, "game_type": "REG",
                     "home_team": SCHEDULE_CODE[home], "away_team": SCHEDULE_CODE[away],
                     "home_score": OFFENSE_POINTS[home] + DEFENSE_ADJ[away],
                     "away_score": OFFENSE_POINTS[away] + DEFENSE_ADJ[home],
                     "home_coach": COACH[home], "away_coach": COACH[away]})
    rows.append({"season": SEASON, "game_type": "SB", "home_team": "NYG", "away_team": "BAL", "home_score": 7,
                 "away_score": 34, "home_coach": "Jim Fassel", "away_coach": "Brian Billick"})
    return pl.DataFrame(rows)


def _team_weekly():
    rows = []
    week = 0
    for home, away in permutations(TEAM_STATS, 2):
        week += 1
        for team, opp in ((home, away), (away, home)):
            rows.append({"season": SEASON, "season_type": "REG", "week": week, "team": team, "opponent_team": opp,
                         "passing_epa": OFFENSE_EPA[team], "rushing_epa": OFFENSE_EPA[team],
                         "attempts": 30, "carries": 25, "sacks_suffered": 2})
    rows.append({"season": SEASON, "season_type": "POST", "week": 21, "team": "NYG", "opponent_team": "BAL",
                 "passing_epa": 99.0, "rushing_epa": 99.0, "attempts": 30, "carries": 25, "sacks_suffered": 2})
    return pl.DataFrame(rows)


@pytest.fixture
def raw() -> RawData:
    return RawData(
        player_stats=pl.DataFrame(PLAYERS),
        team_stats=_team_stats(),
        team_weekly=_team_weekly(),
        schedules=_schedules(),
    )
```

- [ ] **Step 3: Check the fixture loads**

Add to `data/tests/test_smoke.py`:
```python
def test_fixture_builds(raw):
    assert raw.player_stats.height == 17
    assert raw.schedules.filter(raw.schedules["game_type"] == "SB").height == 1
```
Run: `./.venv/Scripts/python -m pytest tests/test_smoke.py`
Expected: PASS (2 tests).

- [ ] **Step 4: Commit**

```bash
git add playdynasty_data/fetch.py tests/conftest.py tests/test_smoke.py
git commit -m "Add RawData container and synthetic test season"
```

---

### Task 6: Player ratings (QB, RB, WR, TE)

**Files:**
- Create: `data/playdynasty_data/players.py`
- Test: `data/tests/test_players.py`

Each function returns one rated row per player-season at that position (any volume above zero), with an `eligible` flag from the spec's minimums: QB 300+ attempts, RB 150+ carries, WR and TE 60+ targets. Ineligible rows are kept because a champion's starter may fall below a minimum; `build.py` drops the rest.

- [ ] **Step 1: Write the failing test**

`data/tests/test_players.py`:
```python
from playdynasty_data.players import rate_qbs, rate_rbs, rate_tes, rate_wrs


def by_name(df):
    return {row["full_name"]: row for row in df.to_dicts()}


def test_qbs_are_rated_with_eligibility(raw):
    qbs = by_name(rate_qbs(raw.player_stats))
    assert qbs["Kurt Warner"]["rating"] > qbs["Trent Dilfer"]["rating"]
    assert qbs["Kurt Warner"]["eligible"] is True
    assert qbs["Tony Banks"]["eligible"] is False
    assert qbs["Kurt Warner"]["id"] == "QB-2000-LAQB"
    assert qbs["Kurt Warner"]["name"] == "K. Warner"
    assert qbs["Kurt Warner"]["slot"] == "QB"
    assert qbs["Kurt Warner"]["team"] == "LA"


def test_rbs_include_total_touchdowns(raw):
    rbs = by_name(rate_rbs(raw.player_stats))
    assert rbs["Marshall Faulk"]["total_tds"] == 26
    assert rbs["Marshall Faulk"]["rating"] == max(r["rating"] for r in rbs.values())


def test_wr_and_te_pools_are_separate(raw):
    wrs = by_name(rate_wrs(raw.player_stats))
    tes = by_name(rate_tes(raw.player_stats))
    assert set(wrs) == {"Qadry Ismail", "Amani Toomer", "Torry Holt", "Tim Brown"}
    assert set(tes) == {"Shannon Sharpe", "Pete Mitchell", "Roland Williams", "Ricky Dudley"}
    assert tes["Shannon Sharpe"]["eligible"] is False
    assert wrs["Torry Holt"]["rating"] == max(r["rating"] for r in wrs.values())


def test_rows_with_missing_team_or_position_are_dropped(raw):
    import polars as pl

    extra = raw.player_stats.head(1).with_columns(pl.lit(None, dtype=pl.String).alias("recent_team"), pl.lit("X1").alias("player_id"))
    qbs = rate_qbs(pl.concat([raw.player_stats, extra]))
    assert "QB-2000-X1" not in qbs["id"].to_list()
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_players.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/players.py`:
```python
import polars as pl

from .names import short_name
from .ratings import rate
from .teams import normalize_team

QB_MIN_ATTEMPTS = 300
RB_MIN_CARRIES = 150
REC_MIN_TARGETS = 60

QB_METRICS = {"epa_per_dropback": 0.4, "yards_per_attempt": 0.2, "td_rate": 0.2, "int_rate": -0.2}
RB_METRICS = {"rush_epa_per_carry": 0.3, "rushing_yards": 0.3, "total_tds": 0.2, "receiving_yards": 0.2}
REC_METRICS = {"yards_per_target": 0.3, "receiving_yards": 0.35, "receiving_tds": 0.2, "rec_epa_per_target": 0.15}

NUMERIC = [
    "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "passing_epa",
    "carries", "rushing_yards", "rushing_tds", "rushing_epa",
    "targets", "receptions", "receiving_yards", "receiving_tds", "receiving_epa",
]


def _base(player_stats: pl.DataFrame) -> pl.DataFrame:
    return (
        player_stats.filter(
            pl.col("season_type") == "REG",
            pl.col("recent_team").is_not_null(),
            pl.col("position").is_not_null(),
            pl.col("player_display_name").is_not_null(),
        )
        .with_columns([pl.col(c).fill_null(0).cast(pl.Float64) for c in NUMERIC])
        .with_columns(pl.col("recent_team").map_elements(normalize_team, return_dtype=pl.String).alias("team"))
    )


def _finish(df: pl.DataFrame, slot: str) -> pl.DataFrame:
    return df.with_columns(
        pl.lit(slot).alias("slot"),
        (pl.lit(f"{slot}-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("player_id")).alias("id"),
        pl.col("player_display_name").map_elements(short_name, return_dtype=pl.String).alias("name"),
        pl.col("player_display_name").alias("full_name"),
    )


def rate_qbs(player_stats: pl.DataFrame) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position") == "QB", pl.col("attempts") > 0)
        .with_columns(
            (pl.col("passing_epa") / (pl.col("attempts") + pl.col("sacks_suffered"))).alias("epa_per_dropback"),
            (pl.col("passing_yards") / pl.col("attempts")).alias("yards_per_attempt"),
            (pl.col("passing_tds") / pl.col("attempts")).alias("td_rate"),
            (pl.col("passing_interceptions") / pl.col("attempts")).alias("int_rate"),
            (pl.col("attempts") >= QB_MIN_ATTEMPTS).alias("eligible"),
        )
    )
    return _finish(rate(df, QB_METRICS), "QB")


def rate_rbs(player_stats: pl.DataFrame) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position").is_in(["RB", "FB"]), pl.col("carries") > 0)
        .with_columns(
            (pl.col("rushing_epa") / pl.col("carries")).alias("rush_epa_per_carry"),
            (pl.col("rushing_tds") + pl.col("receiving_tds")).alias("total_tds"),
            (pl.col("carries") >= RB_MIN_CARRIES).alias("eligible"),
        )
    )
    return _finish(rate(df, RB_METRICS), "RB")


def _rate_receivers(player_stats: pl.DataFrame, position: str) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position") == position, pl.col("targets") > 0)
        .with_columns(
            (pl.col("receiving_yards") / pl.col("targets")).alias("yards_per_target"),
            (pl.col("receiving_epa") / pl.col("targets")).alias("rec_epa_per_target"),
            (pl.col("targets") >= REC_MIN_TARGETS).alias("eligible"),
        )
    )
    return _finish(rate(df, REC_METRICS), position)


def rate_wrs(player_stats: pl.DataFrame) -> pl.DataFrame:
    return _rate_receivers(player_stats, "WR")


def rate_tes(player_stats: pl.DataFrame) -> pl.DataFrame:
    return _rate_receivers(player_stats, "TE")
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_players.py`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/players.py tests/test_players.py
git commit -m "Add QB, RB, WR and TE ratings"
```

---

### Task 7: Team seasons

**Files:**
- Create: `data/playdynasty_data/teamseasons.py`
- Test: `data/tests/test_teamseasons.py`

One row per team season: regular-season results and head coach from the schedule, offense and defense counts from team stats, and EPA allowed per play from the weekly table (each row's `opponent_team` is the defense that faced it).

- [ ] **Step 1: Write the failing test**

`data/tests/test_teamseasons.py`:
```python
import pytest

from playdynasty_data.teamseasons import team_results, team_seasons


def test_results_use_current_codes_and_regular_season_only(raw):
    res = {r["team"]: r for r in team_results(raw.schedules).to_dicts()}
    assert set(res) == {"BAL", "NYG", "LA", "LV"}
    bal = res["BAL"]
    assert (bal["games"], bal["wins"], bal["losses"], bal["ties"]) == (6, 6, 0, 0)
    assert (bal["points_for"], bal["points_against"]) == (126, 108)
    assert bal["coach"] == "Brian Billick"
    assert res["LA"]["coach"] == "Mike Martz"


def test_team_seasons_joins_everything(raw):
    ts = {r["team"]: r for r in team_seasons(raw.team_stats, raw.team_weekly, raw.schedules).to_dicts()}
    assert set(ts) == {"BAL", "NYG", "LA", "LV"}
    bal = ts["BAL"]
    assert bal["takeaways"] == 49
    assert bal["pa_per_game"] == pytest.approx(18.0)
    assert bal["pass_rate"] == pytest.approx(450 / 930)
    assert bal["sack_rate"] == pytest.approx(35 / 485)
    # BAL faced NYG, LA and LV twice each; postseason rows are ignored.
    expected = (2 * (1.0 + 4.0 + 2.5) * 2) / (6 * 57)
    assert bal["epa_allowed_per_play"] == pytest.approx(expected)
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_teamseasons.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/teamseasons.py`:
```python
import polars as pl

from .teams import normalize_team


def _norm(col: str) -> pl.Expr:
    return pl.col(col).map_elements(normalize_team, return_dtype=pl.String)


def team_results(schedules: pl.DataFrame) -> pl.DataFrame:
    """Regular-season record, points and most frequent head coach per team season."""
    reg = schedules.filter(pl.col("game_type") == "REG", pl.col("home_score").is_not_null())
    home = reg.select(
        "season", pl.col("home_team").alias("team"), pl.col("home_score").alias("pf"),
        pl.col("away_score").alias("pa"), pl.col("home_coach").alias("coach"),
    )
    away = reg.select(
        "season", pl.col("away_team").alias("team"), pl.col("away_score").alias("pf"),
        pl.col("home_score").alias("pa"), pl.col("away_coach").alias("coach"),
    )
    games = pl.concat([home, away]).with_columns(_norm("team"))
    results = games.group_by(["season", "team"]).agg(
        pl.len().alias("games"),
        (pl.col("pf") > pl.col("pa")).sum().alias("wins"),
        (pl.col("pf") < pl.col("pa")).sum().alias("losses"),
        (pl.col("pf") == pl.col("pa")).sum().alias("ties"),
        pl.col("pf").sum().alias("points_for"),
        pl.col("pa").sum().alias("points_against"),
    )
    coaches = (
        games.group_by(["season", "team", "coach"])
        .agg(pl.len().alias("n"))
        .sort(["season", "team", "n", "coach"], descending=[False, False, True, False])
        .group_by(["season", "team"], maintain_order=True)
        .first()
        .select(["season", "team", "coach"])
    )
    return results.join(coaches, on=["season", "team"], how="left").sort(["season", "team"])


def _epa_allowed(team_weekly: pl.DataFrame) -> pl.DataFrame:
    weekly = team_weekly.filter(pl.col("season_type") == "REG", pl.col("opponent_team").is_not_null())
    return (
        weekly.with_columns(_norm("opponent_team").alias("defense"))
        .group_by(["season", "defense"])
        .agg(
            (pl.col("passing_epa").fill_null(0) + pl.col("rushing_epa").fill_null(0)).sum().alias("epa_sum"),
            (pl.col("attempts").fill_null(0) + pl.col("carries").fill_null(0) + pl.col("sacks_suffered").fill_null(0))
            .sum()
            .alias("plays"),
        )
        .select("season", pl.col("defense").alias("team"), (pl.col("epa_sum") / pl.col("plays")).alias("epa_allowed_per_play"))
    )


TEAM_STAT_COLS = [
    "attempts", "carries", "sacks_suffered", "rushing_yards", "rushing_epa",
    "def_interceptions", "fumble_recovery_opp", "def_sacks", "special_teams_tds",
]


def team_seasons(team_stats: pl.DataFrame, team_weekly: pl.DataFrame, schedules: pl.DataFrame) -> pl.DataFrame:
    stats = (
        team_stats.filter(pl.col("season_type") == "REG", pl.col("team").is_not_null())
        .with_columns(_norm("team"))
        .select(["season", "team"] + TEAM_STAT_COLS)
        .with_columns([pl.col(c).fill_null(0).cast(pl.Float64) for c in TEAM_STAT_COLS])
    )
    df = stats.join(team_results(schedules), on=["season", "team"], how="inner").join(
        _epa_allowed(team_weekly), on=["season", "team"], how="left"
    )
    return df.with_columns(
        (pl.col("attempts") / (pl.col("attempts") + pl.col("carries"))).alias("pass_rate"),
        (pl.col("sacks_suffered") / (pl.col("attempts") + pl.col("sacks_suffered"))).alias("sack_rate"),
        (pl.col("rushing_epa") / pl.col("carries")).alias("rush_epa_per_carry"),
        (pl.col("rushing_yards") / pl.col("carries")).alias("yards_per_carry"),
        (pl.col("points_against") / pl.col("games")).alias("pa_per_game"),
        (pl.col("points_for") / pl.col("games")).alias("pf_per_game"),
        (pl.col("def_interceptions") + pl.col("fumble_recovery_opp")).alias("takeaways"),
        ((pl.col("def_interceptions") + pl.col("fumble_recovery_opp")) / pl.col("games")).alias("takeaways_per_game"),
        (pl.col("def_sacks") / pl.col("games")).alias("sacks_per_game"),
        (pl.col("special_teams_tds") / pl.col("games")).alias("st_tds_per_game"),
        ((pl.col("wins") + 0.5 * pl.col("ties")) / pl.col("games")).alias("win_pct"),
        ((pl.col("points_for") - pl.col("points_against")) / pl.col("games")).alias("pd_per_game"),
    ).sort(["season", "team"])
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_teamseasons.py`
Expected: PASS (2 tests). (`takeaways` is a float because the counts are cast to Float64; `49 == 49.0` in Python, so the assertion holds.)

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/teamseasons.py tests/test_teamseasons.py
git commit -m "Add team-season table from stats and schedules"
```

---

### Task 8: OL, D/ST and coach cards with schemes

**Files:**
- Create: `data/playdynasty_data/units.py`
- Test: `data/tests/test_units.py`

Scheme rule (spec section 4, "from the team's tendencies"): within each season, if the team's points allowed per game ranks in the top 6 and its points scored per game ranks worse than 10th, the scheme is DEFENSIVE; otherwise a pass rate at least 0.75 standard deviations above the season mean is AIR_RAID, at least 0.75 below is GROUND_POUND, and anything else is BALANCED.

- [ ] **Step 1: Write the failing test**

`data/tests/test_units.py`:
```python
import polars as pl

from playdynasty_data.teamseasons import team_seasons
from playdynasty_data.units import SCHEMES, assign_schemes, coach_cards, dst_cards, ol_cards


def test_unit_cards_have_ids_names_and_ratings(raw):
    ts = team_seasons(raw.team_stats, raw.team_weekly, raw.schedules)
    ol = {r["team"]: r for r in ol_cards(ts).to_dicts()}
    dst = {r["team"]: r for r in dst_cards(ts).to_dicts()}
    coach = {r["team"]: r for r in coach_cards(ts).to_dicts()}
    assert ol["BAL"]["id"] == "OL-2000-BAL"
    assert ol["LA"]["name"] == "St. Louis '00 OL"
    assert dst["BAL"]["name"] == "Baltimore '00 D/ST"
    assert dst["BAL"]["rating"] == max(r["rating"] for r in dst.values())
    assert coach["BAL"]["id"] == "COACH-2000-BAL"
    assert coach["BAL"]["name"] == "B. Billick"
    assert coach["BAL"]["full_name"] == "Brian Billick"
    assert coach["BAL"]["rating"] == max(r["rating"] for r in coach.values())
    assert all(r["eligible"] for r in ol.values())
    assert all(r["scheme"] in SCHEMES for r in coach.values())


def test_scheme_rule():
    teams = [f"T{i}" for i in range(12)]
    rows = []
    for t in teams:
        rows.append({"season": 2000, "team": t, "pa_per_game": 20.0, "pf_per_game": 20.0, "pass_rate": 0.5})
    rows[0].update(team="DEF", pa_per_game=10.0, pf_per_game=10.0)
    rows[1].update(team="AIR", pass_rate=0.7)
    rows[2].update(team="RUN", pass_rate=0.3)
    out = {r["team"]: r["scheme"] for r in assign_schemes(pl.DataFrame(rows)).to_dicts()}
    assert out["DEF"] == "DEFENSIVE"
    assert out["AIR"] == "AIR_RAID"
    assert out["RUN"] == "GROUND_POUND"
    assert out["T3"] == "BALANCED"
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_units.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/units.py`:
```python
import polars as pl

from .names import short_name
from .ratings import rate
from .teams import city_label, short_year

SCHEMES = ("AIR_RAID", "GROUND_POUND", "BALANCED", "DEFENSIVE")

OL_METRICS = {"sack_rate": -0.4, "rush_epa_per_carry": 0.35, "yards_per_carry": 0.25}
DST_METRICS = {
    "pa_per_game": -0.4, "epa_allowed_per_play": -0.3, "takeaways_per_game": 0.2,
    "sacks_per_game": 0.05, "st_tds_per_game": 0.05,
}
COACH_METRICS = {"win_pct": 0.6, "pd_per_game": 0.4}

PASS_Z_CUTOFF = 0.75
DEFENSIVE_MAX_DEF_RANK = 6
DEFENSIVE_MIN_OFF_RANK = 11


def _unit_label(team: str, season: int, suffix: str) -> str:
    return f"{city_label(team, season)} {short_year(season)} {suffix}"


def _team_unit(ts: pl.DataFrame, slot: str, suffix: str, metrics: dict[str, float]) -> pl.DataFrame:
    df = ts.with_columns(pl.lit(True).alias("eligible"))
    rated = rate(df, metrics)
    return rated.with_columns(
        pl.lit(slot).alias("slot"),
        (pl.lit(f"{slot}-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("team")).alias("id"),
        pl.struct(["team", "season"])
        .map_elements(lambda s: _unit_label(s["team"], s["season"], suffix), return_dtype=pl.String)
        .alias("name"),
    ).with_columns(pl.col("name").alias("full_name"))


def ol_cards(ts: pl.DataFrame) -> pl.DataFrame:
    return _team_unit(ts, "OL", "OL", OL_METRICS)


def dst_cards(ts: pl.DataFrame) -> pl.DataFrame:
    return _team_unit(ts, "DST", "D/ST", DST_METRICS)


def assign_schemes(ts: pl.DataFrame) -> pl.DataFrame:
    pass_mean = pl.col("pass_rate").mean().over("season")
    pass_std = pl.col("pass_rate").std(ddof=0).over("season")
    df = ts.with_columns(
        ((pl.col("pass_rate") - pass_mean) / pl.when(pass_std > 0).then(pass_std).otherwise(1.0)).alias("pass_z"),
        pl.col("pa_per_game").rank("min").over("season").alias("def_rank"),
        pl.col("pf_per_game").rank("min", descending=True).over("season").alias("off_rank"),
    )
    return df.with_columns(
        pl.when((pl.col("def_rank") <= DEFENSIVE_MAX_DEF_RANK) & (pl.col("off_rank") >= DEFENSIVE_MIN_OFF_RANK))
        .then(pl.lit("DEFENSIVE"))
        .when(pl.col("pass_z") >= PASS_Z_CUTOFF)
        .then(pl.lit("AIR_RAID"))
        .when(pl.col("pass_z") <= -PASS_Z_CUTOFF)
        .then(pl.lit("GROUND_POUND"))
        .otherwise(pl.lit("BALANCED"))
        .alias("scheme")
    ).drop(["pass_z", "def_rank", "off_rank"])


def coach_cards(ts: pl.DataFrame) -> pl.DataFrame:
    df = assign_schemes(ts.filter(pl.col("coach").is_not_null())).with_columns(pl.lit(True).alias("eligible"))
    rated = rate(df, COACH_METRICS)
    return rated.with_columns(
        pl.lit("COACH").alias("slot"),
        (pl.lit("COACH-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("team")).alias("id"),
        pl.col("coach").map_elements(short_name, return_dtype=pl.String).alias("name"),
        pl.col("coach").alias("full_name"),
    )
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_units.py`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/units.py tests/test_units.py
git commit -m "Add OL, D/ST and coach cards with schemes"
```

---

### Task 9: Stat lines

**Files:**
- Create: `data/playdynasty_data/statline.py`
- Test: `data/tests/test_statline.py`

Stat lines use ASCII `|` separators so they display in the pixel font and never hit encoding trouble.

- [ ] **Step 1: Write the failing test**

`data/tests/test_statline.py`:
```python
import pytest

from playdynasty_data.statline import stat_line


def test_player_lines():
    assert stat_line("QB", {"passing_yards": 4806.0, "passing_tds": 50.0, "passing_interceptions": 8.0}) == "4,806 YDS | 50 TD | 8 INT"
    assert stat_line("RB", {"rushing_yards": 1359.0, "total_tds": 26.0}) == "1,359 RUSH YDS | 26 TD"
    assert stat_line("WR", {"receptions": 122.0, "receiving_yards": 1964.0, "receiving_tds": 5.0}) == "122 REC | 1,964 YDS | 5 TD"
    assert stat_line("TE", {"receptions": 90.0, "receiving_yards": 1327.0, "receiving_tds": 17.0}) == "90 REC | 1,327 YDS | 17 TD"


def test_unit_and_coach_lines():
    assert stat_line("OL", {"yards_per_carry": 4.56, "sack_rate": 0.051}) == "4.6 YPC | 5.1% SACK RATE"
    assert stat_line("DST", {"points_against": 165, "takeaways": 49.0}) == "165 PTS ALLOWED | 49 TAKEAWAYS"
    assert stat_line("COACH", {"wins": 12, "losses": 4, "ties": 0, "points_for": 333, "points_against": 141}) == "12-4 | +192 PT DIFF"
    assert stat_line("COACH", {"wins": 8, "losses": 7, "ties": 1, "points_for": 300, "points_against": 310}) == "8-7-1 | -10 PT DIFF"


def test_unknown_slot_raises():
    with pytest.raises(ValueError):
        stat_line("K", {})
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_statline.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/statline.py`:
```python
def _n(value: float) -> str:
    return f"{int(round(value)):,}"


def stat_line(slot: str, row: dict) -> str:
    if slot == "QB":
        return f"{_n(row['passing_yards'])} YDS | {_n(row['passing_tds'])} TD | {_n(row['passing_interceptions'])} INT"
    if slot == "RB":
        return f"{_n(row['rushing_yards'])} RUSH YDS | {_n(row['total_tds'])} TD"
    if slot in ("WR", "TE"):
        return f"{_n(row['receptions'])} REC | {_n(row['receiving_yards'])} YDS | {_n(row['receiving_tds'])} TD"
    if slot == "OL":
        return f"{row['yards_per_carry']:.1f} YPC | {row['sack_rate'] * 100:.1f}% SACK RATE"
    if slot == "DST":
        return f"{_n(row['points_against'])} PTS ALLOWED | {_n(row['takeaways'])} TAKEAWAYS"
    if slot == "COACH":
        record = f"{row['wins']}-{row['losses']}" + (f"-{row['ties']}" if row["ties"] else "")
        diff = int(round(row["points_for"] - row["points_against"]))
        return f"{record} | {diff:+d} PT DIFF"
    raise ValueError(f"Unknown slot {slot!r}")
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_statline.py`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/statline.py tests/test_statline.py
git commit -m "Add card stat lines"
```

---

### Task 10: Tiers and base prices

**Files:**
- Create: `data/playdynasty_data/tiers.py`
- Test: `data/tests/test_tiers.py`

Tiers are assigned per slot across all seasons, among draftable cards, by rank (rating, then the unrounded `z`, then id): top 3% S, next 12% A, next 35% B, the rest C. A non-draftable card (a champion's below-minimum starter) gets the highest tier whose lowest draftable rating it meets. Base price is linear in rating within the tier's band (spec section 4), rounded and clamped to the band.

- [ ] **Step 1: Write the failing test**

`data/tests/test_tiers.py`:
```python
from playdynasty_data.tiers import assign_tiers_and_prices, price_in_band


def card(i, rating, slot="QB", draftable=True):
    return {"id": f"{slot}-{i:03d}", "slot": slot, "rating": rating, "z": float(rating), "draftable": draftable}


def test_tier_shares_and_prices():
    cards = [card(i, 100 - i) for i in range(100)]
    out = {c["id"]: c for c in assign_tiers_and_prices(cards)}
    tiers = [out[f"QB-{i:03d}"]["tier"] for i in range(100)]
    assert tiers.count("S") == 3
    assert tiers.count("A") == 12
    assert tiers.count("B") == 35
    assert tiers.count("C") == 50
    assert out["QB-000"]["basePrice"] == 35
    assert out["QB-002"]["basePrice"] == 28
    assert out["QB-099"]["basePrice"] == 5


def test_non_draftable_cards_take_the_tier_their_rating_meets():
    cards = [card(i, 100 - i) for i in range(100)] + [card(500, 99, draftable=False), card(501, 50, draftable=False)]
    out = {c["id"]: c for c in assign_tiers_and_prices(cards)}
    assert out["QB-500"]["tier"] == "S"
    assert out["QB-501"]["tier"] == "C"
    assert 28 <= out["QB-500"]["basePrice"] <= 35


def test_coach_bands_and_single_card_tier():
    out = assign_tiers_and_prices([card(1, 80, slot="COACH")])
    assert out[0]["tier"] == "S"
    assert out[0]["basePrice"] == 22


def test_price_in_band_clamps():
    assert price_in_band(120, 90, 100, (28, 35)) == 35
    assert price_in_band(10, 90, 100, (28, 35)) == 28


def test_input_is_not_mutated():
    cards = [card(1, 80)]
    assign_tiers_and_prices(cards)
    assert "tier" not in cards[0]
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_tiers.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/tiers.py`:
```python
from collections import defaultdict

TIER_ORDER = ("S", "A", "B", "C")
# Cumulative share of each slot's draftable cards that ends each tier.
TIER_CUTOFFS = (("S", 0.03), ("A", 0.15), ("B", 0.50), ("C", 1.0))
PLAYER_BANDS = {"S": (28, 35), "A": (18, 24), "B": (11, 16), "C": (5, 9)}
COACH_BANDS = {"S": (20, 25), "A": (14, 18), "B": (9, 12), "C": (4, 7)}


def _tier_for_fraction(frac: float) -> str:
    for tier, cutoff in TIER_CUTOFFS:
        if frac < cutoff:
            return tier
    return "C"


def price_in_band(rating: int, lo_rating: int, hi_rating: int, band: tuple[int, int]) -> int:
    lo, hi = band
    if hi_rating == lo_rating:
        return round((lo + hi) / 2)
    t = (rating - lo_rating) / (hi_rating - lo_rating)
    return max(lo, min(hi, round(lo + (hi - lo) * t)))


def assign_tiers_and_prices(cards: list[dict]) -> list[dict]:
    """Returns copies of the cards with `tier` and `basePrice` added. Cards need id, slot, rating, z, draftable."""
    out = [dict(c) for c in cards]
    by_slot: dict[str, list[dict]] = defaultdict(list)
    for c in out:
        by_slot[c["slot"]].append(c)

    for slot, group in by_slot.items():
        draftable = sorted((c for c in group if c["draftable"]), key=lambda c: (-c["rating"], -c["z"], c["id"]))
        lowest_rating: dict[str, int] = {}
        for i, c in enumerate(draftable):
            c["tier"] = _tier_for_fraction(i / len(draftable))
            lowest_rating[c["tier"]] = c["rating"]  # sorted high to low, so the last one is the lowest
        for c in group:
            if not c["draftable"]:
                c["tier"] = next((t for t in TIER_ORDER if t in lowest_rating and c["rating"] >= lowest_rating[t]), "C")

        bands = COACH_BANDS if slot == "COACH" else PLAYER_BANDS
        for tier in TIER_ORDER:
            members = [c for c in group if c["tier"] == tier]
            ratings = [c["rating"] for c in members if c["draftable"]] or [c["rating"] for c in members]
            if not ratings:
                continue
            lo_rating, hi_rating = min(ratings), max(ratings)
            for c in members:
                c["basePrice"] = price_in_band(c["rating"], lo_rating, hi_rating, bands[tier])
    return out
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_tiers.py`
Expected: PASS (5 tests). In `test_tier_shares_and_prices`, S ratings are 100, 99, 98, so the top price is 35 and the S floor is 28; C ratings run 50 down to 1, so the last card is 5.

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/tiers.py tests/test_tiers.py
git commit -m "Add tiers and base prices"
```

---

### Task 11: Champions

**Files:**
- Create: `data/playdynasty_data/champions.py`
- Test: `data/tests/test_champions.py`

- [ ] **Step 1: Write the failing test**

`data/tests/test_champions.py`:
```python
import polars as pl
import pytest

from playdynasty_data.champions import champion_teams, pick_player, roman, title_label
from playdynasty_data.players import rate_qbs, rate_tes


def test_roman_and_titles():
    assert roman(34) == "XXXIV"
    assert roman(44) == "XLIV"
    assert roman(59) == "LIX"
    assert title_label(1999) == "Super Bowl XXXIV champions"
    assert title_label(2015) == "Super Bowl 50 champions"
    assert title_label(2016) == "Super Bowl LI champions"
    assert title_label(2025) == "Super Bowl LX champions"


def test_champion_teams_normalize_codes(raw):
    assert champion_teams(raw.schedules) == [(2000, "BAL")]
    sb = pl.DataFrame([{"season": 1999, "game_type": "SB", "home_team": "TEN", "away_team": "STL", "home_score": 16, "away_score": 23}])
    assert champion_teams(sb) == [(1999, "LA")]


def test_pick_player_takes_the_volume_leader_even_if_ineligible(raw):
    assert pick_player(rate_qbs(raw.player_stats), 2000, "BAL", "attempts") == "QB-2000-BALQB"
    assert pick_player(rate_tes(raw.player_stats), 2000, "BAL", "targets") == "TE-2000-BALTE"


def test_pick_player_raises_when_missing(raw):
    with pytest.raises(ValueError):
        pick_player(rate_qbs(raw.player_stats), 2000, "XXX", "attempts")
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_champions.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/champions.py`:
```python
import polars as pl

from .teams import normalize_team

_ROMAN = ((50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I"))
FIRST_SUPER_BOWL_SEASON = 1966  # Super Bowl I followed the 1966 season


def roman(n: int) -> str:
    out = []
    for value, numeral in _ROMAN:
        while n >= value:
            out.append(numeral)
            n -= value
    return "".join(out)


def title_label(season: int) -> str:
    number = season - FIRST_SUPER_BOWL_SEASON + 1
    name = "50" if number == 50 else roman(number)
    return f"Super Bowl {name} champions"


def champion_teams(schedules: pl.DataFrame) -> list[tuple[int, str]]:
    games = schedules.filter(pl.col("game_type") == "SB", pl.col("home_score").is_not_null()).sort("season")
    winners = []
    for g in games.to_dicts():
        winner = g["home_team"] if g["home_score"] > g["away_score"] else g["away_team"]
        winners.append((g["season"], normalize_team(winner)))
    return winners


def pick_player(rated: pl.DataFrame, season: int, team: str, volume_col: str) -> str:
    """The id of the team's volume leader at this slot (eligible or not)."""
    rows = (
        rated.filter(pl.col("season") == season, pl.col("team") == team)
        .sort([volume_col, "id"], descending=[True, False])
        .head(1)
    )
    if rows.height == 0:
        raise ValueError(f"No player for {team} {season} by {volume_col}")
    return rows["id"][0]
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_champions.py`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/champions.py tests/test_champions.py
git commit -m "Add champion titles and roster picks"
```

---

### Task 12: Build — cards, champions and fixtures

**Files:**
- Create: `data/playdynasty_data/build.py`
- Test: `data/tests/test_build.py`

- [ ] **Step 1: Write the failing test**

`data/tests/test_build.py`:
```python
import json

from playdynasty_data.build import SLOT_ORDER, build, make_fixture, write_json
from playdynasty_data.units import SCHEMES

REQUIRED = {"id", "slot", "name", "fullName", "season", "team", "cityLabel", "rating", "tier",
            "basePrice", "statLine", "colors", "draftable"}


def test_cards_have_the_full_shape(raw):
    cards, _ = build(raw)
    assert cards
    ids = [c["id"] for c in cards]
    assert len(ids) == len(set(ids))
    for c in cards:
        assert REQUIRED <= set(c), c["id"]
        assert "z" not in c
        assert c["slot"] in SLOT_ORDER
        assert 40 <= c["rating"] <= 99
        assert c["tier"] in ("S", "A", "B", "C")
        if c["slot"] == "COACH":
            assert c["scheme"] in SCHEMES
        else:
            assert "scheme" not in c


def test_ineligible_players_only_appear_on_champion_rosters(raw):
    cards, champions = build(raw)
    by_id = {c["id"]: c for c in cards}
    assert "QB-2000-BALQB2" not in by_id  # backup QB, not a champion starter
    sharpe = by_id["TE-2000-BALTE"]
    assert sharpe["draftable"] is False
    assert champions[0]["cards"]["TE"] == "TE-2000-BALTE"


def test_champion_record(raw):
    cards, champions = build(raw)
    assert len(champions) == 1
    champ = champions[0]
    assert champ["id"] == "CHAMP-2000-BAL"
    assert champ["name"] == "Baltimore '00"
    assert champ["title"] == "Super Bowl XXXV champions"
    assert set(champ["cards"]) == set(SLOT_ORDER)
    assert champ["cards"]["DST"] == "DST-2000-BAL"
    ids = {c["id"] for c in cards}
    assert set(champ["cards"].values()) <= ids
    assert 40 <= champ["teamRating"] <= 99


def test_labels_and_order(raw):
    cards, _ = build(raw)
    by_id = {c["id"]: c for c in cards}
    assert by_id["QB-2000-LAQB"]["cityLabel"] == "St. Louis"
    assert by_id["OL-2000-LV"]["cityLabel"] == "Oakland"
    slots = [c["slot"] for c in cards]
    assert slots == sorted(slots, key=SLOT_ORDER.index)


def test_fixture_keeps_champion_cards(raw):
    cards, champions = build(raw)
    fx_cards, fx_champs = make_fixture(cards, champions, seasons=(2000,), per_slot=2)
    ids = {c["id"] for c in fx_cards}
    assert set(fx_champs[0]["cards"].values()) <= ids


def test_write_json_round_trips(tmp_path, raw):
    cards, _ = build(raw)
    path = tmp_path / "cards.json"
    write_json(path, cards)
    assert json.loads(path.read_text(encoding="utf-8")) == cards
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `./.venv/Scripts/python -m pytest tests/test_build.py`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`data/playdynasty_data/build.py`:
```python
import argparse
import json
from pathlib import Path

import polars as pl

from .champions import champion_teams, pick_player, title_label
from .fetch import RawData
from .players import rate_qbs, rate_rbs, rate_tes, rate_wrs
from .statline import stat_line
from .teams import city_label, short_year, team_colors
from .teamseasons import team_seasons
from .tiers import assign_tiers_and_prices
from .units import coach_cards, dst_cards, ol_cards

SLOT_ORDER = ["QB", "RB", "WR", "TE", "OL", "DST", "COACH"]
DATA_DIR = Path(__file__).resolve().parents[1]
ROSTER_VOLUME = {"QB": "attempts", "RB": "carries", "WR": "targets", "TE": "targets"}
OFFENSE_WEIGHTS = {"QB": 0.35, "OL": 0.2, "WR": 0.2, "RB": 0.15, "TE": 0.1}


def _to_card(row: dict) -> dict:
    slot, team, season = row["slot"], row["team"], row["season"]
    card = {
        "id": row["id"],
        "slot": slot,
        "name": row["name"],
        "fullName": row["full_name"],
        "season": season,
        "team": team,
        "cityLabel": city_label(team, season),
        "rating": int(row["rating"]),
        "z": float(row["z"]),
        "statLine": stat_line(slot, row),
        "colors": team_colors(team),
        "draftable": bool(row["eligible"]),
    }
    if slot == "COACH":
        card["scheme"] = row["scheme"]
    return card


def _team_rating(card_ids: dict[str, str], by_id: dict[str, dict]) -> float:
    rating = {slot: by_id[cid]["rating"] for slot, cid in card_ids.items()}
    offense = sum(weight * rating[slot] for slot, weight in OFFENSE_WEIGHTS.items())
    return round((offense + rating["DST"]) / 2 + (rating["COACH"] - 70) / 10, 1)


def build(raw: RawData) -> tuple[list[dict], list[dict]]:
    players = {
        "QB": rate_qbs(raw.player_stats),
        "RB": rate_rbs(raw.player_stats),
        "WR": rate_wrs(raw.player_stats),
        "TE": rate_tes(raw.player_stats),
    }
    ts = team_seasons(raw.team_stats, raw.team_weekly, raw.schedules)
    units = {"OL": ol_cards(ts), "DST": dst_cards(ts), "COACH": coach_cards(ts)}

    rosters = []
    for season, team in champion_teams(raw.schedules):
        cards = {slot: pick_player(players[slot], season, team, ROSTER_VOLUME[slot]) for slot in ROSTER_VOLUME}
        cards.update({slot: f"{slot}-{season}-{team}" for slot in ("OL", "DST", "COACH")})
        rosters.append((season, team, cards))
    picked = {cid for _, _, cards in rosters for cid in cards.values()}

    rows: list[dict] = []
    for slot in ROSTER_VOLUME:
        df = players[slot].filter(pl.col("eligible") | pl.col("id").is_in(list(picked)))
        rows.extend(df.to_dicts())
    for df in units.values():
        rows.extend(df.to_dicts())
    rows = [r for r in rows if r["rating"] is not None]

    cards = assign_tiers_and_prices([_to_card(r) for r in rows])
    for c in cards:
        del c["z"]
    cards.sort(key=lambda c: (SLOT_ORDER.index(c["slot"]), c["season"], -c["rating"], c["id"]))

    by_id = {c["id"]: c for c in cards}
    champions = []
    for season, team, card_ids in rosters:
        missing = [cid for cid in card_ids.values() if cid not in by_id]
        if missing:
            raise ValueError(f"Champion {team} {season} is missing cards {missing}")
        champions.append({
            "id": f"CHAMP-{season}-{team}",
            "season": season,
            "team": team,
            "cityLabel": city_label(team, season),
            "name": f"{city_label(team, season)} {short_year(season)}",
            "title": title_label(season),
            "cards": {slot: card_ids[slot] for slot in SLOT_ORDER},
            "teamRating": _team_rating(card_ids, by_id),
        })
    return cards, champions


def make_fixture(cards: list[dict], champions: list[dict], seasons=(2000, 2007), per_slot: int = 15):
    """A small, spread-out sample for tests in other parts of the repo, plus those seasons' champions."""
    champs = [ch for ch in champions if ch["season"] in seasons]
    keep = {cid for ch in champs for cid in ch["cards"].values()}
    for season in seasons:
        for slot in SLOT_ORDER:
            pool = sorted(
                (c for c in cards if c["season"] == season and c["slot"] == slot and c["draftable"]),
                key=lambda c: (-c["rating"], c["id"]),
            )
            if len(pool) <= per_slot:
                chosen = pool
            else:
                step = (len(pool) - 1) / (per_slot - 1)
                chosen = [pool[round(i * step)] for i in range(per_slot)]
            keep.update(c["id"] for c in chosen)
    return [c for c in cards if c["id"] in keep], champs


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def main(argv: list[str] | None = None) -> None:
    from .fetch import load_raw  # imported here so tests never need the network library at import time

    parser = argparse.ArgumentParser(description="Build PlayDynasty cards and champion rosters from nflverse.")
    parser.add_argument("--first", type=int, default=1999)
    parser.add_argument("--last", type=int, default=2025)
    parser.add_argument("--out", type=Path, default=DATA_DIR / "out")
    parser.add_argument("--cache", type=Path, default=DATA_DIR / "raw")
    args = parser.parse_args(argv)

    raw = load_raw(list(range(args.first, args.last + 1)), args.cache)
    cards, champions = build(raw)
    write_json(args.out / "cards.json", cards)
    write_json(args.out / "champions.json", champions)
    fx_cards, fx_champs = make_fixture(cards, champions)
    write_json(args.out / "cards.fixture.json", fx_cards)
    write_json(args.out / "champions.fixture.json", fx_champs)

    for slot in SLOT_ORDER:
        slot_cards = [c for c in cards if c["slot"] == slot]
        tiers = {t: sum(1 for c in slot_cards if c["tier"] == t and c["draftable"]) for t in ("S", "A", "B", "C")}
        print(f"{slot:6} {len(slot_cards):5} cards  tiers {tiers}")
    print(f"{len(champions)} champions")
    top = sorted((c for c in cards if c["slot"] == "QB"), key=lambda c: -c["rating"])[:5]
    print("Top QBs:", ", ".join(f"{c['name']} {c['season']} ({c['rating']})" for c in top))


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Run the tests**

Run: `./.venv/Scripts/python -m pytest tests/test_build.py`
Expected: PASS (6 tests). Then the whole suite: `./.venv/Scripts/python -m pytest` — all pass.

- [ ] **Step 5: Commit**

```bash
git add playdynasty_data/build.py tests/test_build.py
git commit -m "Assemble cards and champion rosters"
```

---

### Task 13: Download, real build and sanity checks

**Files:**
- Modify: `data/playdynasty_data/fetch.py`
- Create: `data/tests/test_real_data.py`
- Create (generated): `data/out/cards.json`, `data/out/champions.json`, `data/out/cards.fixture.json`, `data/out/champions.fixture.json`

- [ ] **Step 1: Add the download with a parquet cache**

Append to `data/playdynasty_data/fetch.py`:
```python
from pathlib import Path


def load_raw(seasons: list[int], cache_dir: Path) -> RawData:
    """Downloads the four nflverse tables, caching each as parquet so reruns are offline."""
    import nflreadpy as nfl

    cache_dir.mkdir(parents=True, exist_ok=True)
    span = f"{seasons[0]}-{seasons[-1]}"

    def cached(name: str, loader) -> pl.DataFrame:
        path = cache_dir / f"{name}-{span}.parquet"
        if path.exists():
            return pl.read_parquet(path)
        df = loader()
        df.write_parquet(path)
        return df

    return RawData(
        player_stats=cached("player_stats", lambda: nfl.load_player_stats(seasons, summary_level="reg")),
        team_stats=cached("team_stats", lambda: nfl.load_team_stats(seasons, summary_level="reg")),
        team_weekly=cached("team_weekly", lambda: nfl.load_team_stats(seasons, summary_level="week")),
        schedules=cached("schedules", lambda: nfl.load_schedules(seasons)),
    )
```
Move `from pathlib import Path` to the top of the file with the other imports.

- [ ] **Step 2: Network sanity test**

`data/tests/test_real_data.py`:
```python
from pathlib import Path

import pytest

from playdynasty_data.build import build
from playdynasty_data.fetch import load_raw

pytestmark = pytest.mark.network
CACHE = Path(__file__).resolve().parents[1] / "raw"


@pytest.fixture(scope="module")
def built():
    return build(load_raw(list(range(1999, 2026)), CACHE))


def card(cards, slot, name, season):
    matches = [c for c in cards if c["slot"] == slot and c["fullName"] == name and c["season"] == season]
    assert matches, f"no {slot} card for {name} {season}"
    return matches[0]


def test_famous_seasons_rate_near_the_top(built):
    cards, _ = built
    assert card(cards, "QB", "Tom Brady", 2007)["tier"] == "S"
    assert card(cards, "QB", "Peyton Manning", 2004)["rating"] >= 93
    assert card(cards, "WR", "Randy Moss", 2007)["rating"] >= 90
    assert card(cards, "DST", "Baltimore '00 D/ST", 2000)["rating"] >= 90


def test_all_champions_present(built):
    _, champions = built
    assert len(champions) == 27
    by_season = {c["season"]: c for c in champions}
    assert by_season[2000]["team"] == "BAL"
    assert by_season[2007]["team"] == "NYG"
    assert by_season[2007]["title"] == "Super Bowl XLII champions"
    assert by_season[1999]["cityLabel"] == "St. Louis"


def test_tier_shares_per_slot(built):
    cards, _ = built
    for slot in ("QB", "RB", "WR", "TE", "OL", "DST", "COACH"):
        pool = [c for c in cards if c["slot"] == slot and c["draftable"]]
        s_share = sum(c["tier"] == "S" for c in pool) / len(pool)
        assert 0.02 <= s_share <= 0.04, (slot, s_share)
```

- [ ] **Step 3: Run the real build**

From `data/` (needs internet; first run downloads about 30–60 MB and caches it in `data/raw/`):
```bash
PYTHONIOENCODING=utf-8 ./.venv/Scripts/python -m playdynasty_data.build
```
Expected output shape (numbers will vary):
```
QB       ~900 cards  tiers {'S': ~27, 'A': ~100, ...}
...
COACH    ~860 cards  tiers {...}
27 champions
Top QBs: P. Manning 2004 (9x), T. Brady 2007 (9x), ...
```
Read the top-QB line: if it is not dominated by well-known great seasons (Manning 2004, Brady 2007, Rodgers 2011, Mahomes 2018 and the like), stop and report the output before changing weights.

- [ ] **Step 4: Run the network tests**

`PYTHONIOENCODING=utf-8 ./.venv/Scripts/python -m pytest -m network`
Expected: PASS (3 tests). If a famous-season assertion fails, report the actual ratings; do not loosen the test without approval. Then `./.venv/Scripts/python -m pytest` (offline suite) still passes.

- [ ] **Step 5: Check output sizes and encoding**

```bash
ls -la out/
python -c "import json;d=json.load(open('out/cards.json',encoding='utf-8'));print(len(d))"
```
Expected: `cards.json` under about 6 MB; the fixture about 200–250 cards.

- [ ] **Step 6: Commit**

```bash
git add playdynasty_data/fetch.py tests/test_real_data.py out/
git commit -m "Download nflverse data and commit built card pool"
```

---

### Task 14: Spec touch-up, push and pull request

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-all-time-draft-game-design.md`

- [ ] **Step 1: Record the data decisions**

In section 4, under "Rating", replace the bullets for OL, D/ST and Coach with:
```markdown
- OL: sack rate allowed (lower is better), rushing EPA per carry, yards per carry.
- D/ST: points allowed per game (lower is better), EPA allowed per play (lower is better), takeaways per game, sacks per game, special-teams touchdowns per game.
- Coach: win percentage and point differential per game.
- The combined score is standardized per season and mapped to 70 + 9 × z, clamped to 40–99. Stats are nflverse play-by-play totals and can differ slightly from official stats.
```
In section 4, under "Coach schemes and powers", add before the table:
```markdown
Scheme rule, within each season: points allowed per game in the top 6 and points scored per game outside the top 10 is Defensive; otherwise a pass rate at least 0.75 standard deviations above the season mean is Air Raid, at least 0.75 below is Ground & Pound, and anything else is Balanced.
```
In section 10, under "Build", replace step 7 with:
```markdown
7. Write `data/out/cards.json` and `data/out/champions.json` (committed to the repo), plus `cards.fixture.json` and `champions.fixture.json` (about 200 cards from 2000 and 2007 with those seasons' champions) for tests. Plan 3 loads the JSON into Postgres.
```

- [ ] **Step 2: Push and open the pull request**

From the repo root:
```bash
git add docs
git commit -m "Spec: record data build decisions"
git push -u origin plan-2-data
gh pr create --base main --title "PlayDynasty Plan 2: data build" --body "Implements docs/superpowers/plans/2026-11-29-plan-2-data-build.md: nflverse -> rated cards (players, OL, D/ST, coaches with schemes), tiers and prices, 27 champion rosters, committed JSON output and fixtures, CI job for the Python tests."
```
Expected: PR URL printed; both CI jobs (`web`, `data`) pass.
