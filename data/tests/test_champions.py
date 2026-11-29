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
    assert pick_player(rate_tes(raw.player_stats), 2000, "BAL", "receptions") == "TE-2000-BALTE"


def test_pick_player_raises_when_missing(raw):
    with pytest.raises(ValueError):
        pick_player(rate_qbs(raw.player_stats), 2000, "XXX", "attempts")
