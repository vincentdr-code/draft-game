import argparse
import json
from pathlib import Path

import polars as pl

from .champions import champion_teams, pick_player, starting_qb, title_label
from .fetch import RawData
from .players import rate_qbs, rate_rbs, rate_tes, rate_wrs
from .statline import stat_line
from .teams import city_label, short_year, team_colors
from .teamseasons import team_seasons
from .tiers import assign_tiers_and_prices
from .units import coach_cards, dst_cards, ol_cards

SLOT_ORDER = ["QB", "RB", "WR", "TE", "OL", "DST", "COACH"]
DATA_DIR = Path(__file__).resolve().parents[1]
ROSTER_VOLUME = {"QB": "attempts", "RB": "carries", "WR": "receptions", "TE": "receptions"}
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

    qb_ids = set(players["QB"]["id"].to_list())
    rosters = []
    for season, team in champion_teams(raw.schedules):
        cards = {slot: pick_player(players[slot], season, team, ROSTER_VOLUME[slot]) for slot in ROSTER_VOLUME}
        starter = starting_qb(raw.schedules, season, team)
        if starter is not None:
            if f"QB-{season}-{starter}" not in qb_ids:
                raise ValueError(f"Starting QB {starter} of {team} {season} has no rated QB card")
            cards["QB"] = f"QB-{season}-{starter}"
        cards.update({slot: f"{slot}-{season}-{team}" for slot in ("OL", "DST", "COACH")})
        rosters.append((season, team, cards))
    picked = {cid for _, _, cards in rosters for cid in cards.values()}

    rows: list[dict] = []
    for slot in ROSTER_VOLUME:
        df = players[slot].filter(pl.col("eligible") | pl.col("id").is_in(list(picked)))
        rows.extend(df.to_dicts())
    for df in units.values():
        rows.extend(df.to_dicts())
    unit_slots = set(units)
    unrated = sorted(r["id"] for r in rows if r["rating"] is None and r["slot"] in unit_slots)
    if unrated:
        raise ValueError(f"Unit cards with null ratings: {unrated}")
    rows = [r for r in rows if r["rating"] is not None]

    cards = assign_tiers_and_prices([_to_card(r) for r in rows])
    ids = [c["id"] for c in cards]
    if len(ids) != len(set(ids)):
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        raise ValueError(f"Card ids are not unique: {dupes}")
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
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8", newline="\n")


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
