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


def test_coach_columns_use_only_the_coachs_own_games(raw):
    import polars as pl

    # Mid-season change: Billick coaches BAL for the first 4 BAL games, a replacement for the last 2.
    sched = raw.schedules.filter(pl.col("game_type") == "REG").with_row_index("i")
    bal_idx = sched.filter((pl.col("home_team") == "BAL") | (pl.col("away_team") == "BAL"))["i"].to_list()
    late = set(bal_idx[4:])
    sched = sched.with_columns(
        pl.when(pl.col("i").is_in(late) & (pl.col("home_team") == "BAL")).then(pl.lit("Interim Guy")).otherwise(pl.col("home_coach")).alias("home_coach"),
        pl.when(pl.col("i").is_in(late) & (pl.col("away_team") == "BAL")).then(pl.lit("Interim Guy")).otherwise(pl.col("away_coach")).alias("away_coach"),
    ).drop("i")
    bal = {r["team"]: r for r in team_results(sched).to_dicts()}["BAL"]
    assert bal["coach"] == "Brian Billick"
    assert bal["games"] == 6 and bal["coach_games"] == 4
    # Hand check of the coach's four games.
    games = [g for g in raw.schedules.filter(pl.col("game_type") == "REG").to_dicts() if "BAL" in (g["home_team"], g["away_team"])][:4]
    pf = sum(g["home_score"] if g["home_team"] == "BAL" else g["away_score"] for g in games)
    pa = sum(g["away_score"] if g["home_team"] == "BAL" else g["home_score"] for g in games)
    assert (bal["coach_points_for"], bal["coach_points_against"]) == (pf, pa)
    assert bal["coach_wins"] + bal["coach_losses"] + bal["coach_ties"] == 4
    assert (bal["coach_points_for"], bal["coach_points_against"]) != (bal["points_for"], bal["points_against"])


def test_coach_rate_columns(raw):
    ts = {r["team"]: r for r in team_seasons(raw.team_stats, raw.team_weekly, raw.schedules).to_dicts()}
    bal = ts["BAL"]
    assert bal["coach_games"] == bal["games"] == 6
    assert bal["coach_win_pct"] == pytest.approx(bal["win_pct"])
    assert bal["coach_pd_per_game"] == pytest.approx(bal["pd_per_game"])
