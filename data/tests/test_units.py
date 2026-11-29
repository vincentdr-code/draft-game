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


def test_short_tenure_coaches_are_not_eligible_and_not_baseline(raw):
    ts = team_seasons(raw.team_stats, raw.team_weekly, raw.schedules)
    ts = ts.with_columns(
        pl.lit(17).alias("games"),
        pl.when(pl.col("team") == "LV").then(5).otherwise(12).alias("coach_games"),
    )
    coach = {r["team"]: r for r in coach_cards(ts).to_dicts()}
    assert coach["LV"]["eligible"] is False
    assert all(coach[t]["eligible"] for t in ("BAL", "NYG", "LA"))
    assert coach["LV"]["rating"] is not None
