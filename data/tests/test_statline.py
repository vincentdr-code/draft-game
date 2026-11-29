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
    assert stat_line("COACH", {"coach_wins": 12, "coach_losses": 4, "coach_ties": 0, "coach_points_for": 333, "coach_points_against": 141}) == "12-4 | +192 PT DIFF"
    assert stat_line("COACH", {"coach_wins": 8, "coach_losses": 7, "coach_ties": 1, "coach_points_for": 300, "coach_points_against": 310}) == "8-7-1 | -10 PT DIFF"


def test_unknown_slot_raises():
    with pytest.raises(ValueError):
        stat_line("K", {})
