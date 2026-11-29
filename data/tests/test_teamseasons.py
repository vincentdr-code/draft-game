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
