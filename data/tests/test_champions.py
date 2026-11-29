import polars as pl
import pytest

from playdynasty_data.champions import champion_teams, pick_player, roman, starting_qb, title_label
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
    assert pick_player(rate_tes(raw.player_stats), 2000, "BAL", "receptions") == "TE-2000-BALTE"


def test_pick_player_raises_when_missing(raw):
    with pytest.raises(ValueError):
        pick_player(rate_qbs(raw.player_stats), 2000, "XXX", "attempts")


def _games(rows):
    return pl.DataFrame([
        {"season": 2000, "game_type": gt, "home_team": h, "away_team": a, "home_qb_id": hq, "away_qb_id": aq}
        for gt, h, a, hq, aq in rows
    ])


def test_starting_qb_counts_starts_including_playoffs():
    games = _games([
        ("REG", "BAL", "CLE", "BALQB2", "x"), ("REG", "CLE", "BAL", "x", "BALQB2"),
        ("REG", "BAL", "CLE", "BALQB", "x"), ("REG", "CLE", "BAL", "x", "BALQB"),
        ("POST", "BAL", "CLE", "BALQB", "x"),
    ])
    assert starting_qb(games, 2000, "BAL") == "BALQB"


def test_starting_qb_ties_break_by_id_and_handles_missing():
    games = _games([("REG", "BAL", "CLE", "B", "x"), ("REG", "CLE", "BAL", "x", "A")])
    assert starting_qb(games, 2000, "BAL") == "A"
    assert starting_qb(games, 2000, "ZZZ") is None
    with pytest.raises(ValueError, match="home_qb_id"):
        starting_qb(games.drop("home_qb_id", "away_qb_id"), 2000, "BAL")


def test_starting_qb_normalizes_historical_codes():
    games = _games([("REG", "STL", "CLE", "LAQB", "x")])
    assert starting_qb(games, 2000, "LA") == "LAQB"
