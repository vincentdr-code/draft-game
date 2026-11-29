import polars as pl
import pytest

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


def test_fullback_counts_as_rb(raw):
    row = raw.player_stats.filter(pl.col("player_display_name") == "Jamal Lewis").with_columns(
        position=pl.lit("FB"), player_id=pl.lit("BALFB"), player_display_name=pl.lit("Test Fullback"))
    stats = pl.concat([raw.player_stats, row], how="diagonal_relaxed")
    assert "RB-2000-BALFB" in rate_rbs(stats)["id"].to_list()


def test_dropbacks_include_sacks(raw):
    qbs = by_name(rate_qbs(raw.player_stats))
    assert qbs["Trent Dilfer"]["epa_per_dropback"] == pytest.approx(20 / (400 + 30))


def test_receivers_are_rated_without_targets_or_receiving_epa(raw):
    stats = raw.player_stats.with_columns(
        pl.lit(0.0).alias("targets"), pl.lit(0.0).alias("receiving_epa")
    )
    wrs = rate_wrs(stats)
    assert wrs["rating"].null_count() == 0
    assert wrs.filter(pl.col("id") == "WR-2000-LAWR")["rating"][0] == rate_wrs(raw.player_stats).filter(pl.col("id") == "WR-2000-LAWR")["rating"][0]
