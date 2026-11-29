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


def test_dropped_unit_fails_loudly(raw):
    import dataclasses

    import polars as pl
    import pytest

    weekly = raw.team_weekly.filter(pl.col("opponent_team") != "LV")
    with pytest.raises(ValueError, match="DST-2000-LV"):
        build(dataclasses.replace(raw, team_weekly=weekly))


def test_duplicate_card_ids_fail_loudly(raw):
    import dataclasses

    import polars as pl
    import pytest

    warner = raw.player_stats.filter(pl.col("player_display_name") == "Kurt Warner")
    stats = pl.concat([raw.player_stats, warner])
    with pytest.raises(ValueError, match="not unique"):
        build(dataclasses.replace(raw, player_stats=stats))


def test_write_json_rejects_nan(tmp_path):
    import pytest

    with pytest.raises(ValueError):
        write_json(tmp_path / "x.json", [{"v": float("nan")}])


def test_champion_qb_is_the_starter_not_the_attempts_leader(raw):
    import dataclasses

    import polars as pl

    sched = raw.schedules.with_columns(
        pl.when(pl.col("home_team") == "BAL").then(pl.lit("BALQB2")).otherwise(pl.col("home_qb_id")).alias("home_qb_id")
    ).with_columns(
        pl.when(pl.col("away_team") == "BAL").then(pl.lit("BALQB2")).otherwise(pl.col("away_qb_id")).alias("away_qb_id")
    )
    _, champions = build(dataclasses.replace(raw, schedules=sched))
    assert champions[0]["cards"]["QB"] == "QB-2000-BALQB2"


def test_unknown_starting_qb_fails_loudly(raw):
    import dataclasses

    import polars as pl
    import pytest

    sched = raw.schedules.with_columns(
        pl.when(pl.col("home_team") == "BAL").then(pl.lit("NOPE")).otherwise(pl.col("home_qb_id")).alias("home_qb_id")
    ).with_columns(
        pl.when(pl.col("away_team") == "BAL").then(pl.lit("NOPE")).otherwise(pl.col("away_qb_id")).alias("away_qb_id")
    )
    with pytest.raises(ValueError, match="NOPE of BAL 2000"):
        build(dataclasses.replace(raw, schedules=sched))
