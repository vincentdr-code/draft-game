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
