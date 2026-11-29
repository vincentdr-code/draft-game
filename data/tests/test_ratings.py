import polars as pl

from playdynasty_data.ratings import rate


def frame(rows):
    return pl.DataFrame(rows, schema={"season": pl.Int64, "x": pl.Float64, "eligible": pl.Boolean}, orient="row")


def test_each_season_is_rated_against_itself():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2001, 10, True), (2001, 20, True), (2001, 30, True)])
    out = rate(df, {"x": 1.0}).sort(["season", "x"])
    assert out["rating"].to_list() == [59, 70, 81, 59, 70, 81]


def test_negative_weight_means_lower_is_better():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True)])
    out = rate(df, {"x": -1.0}).sort("x")
    assert out["rating"].to_list() == [81, 70, 59]


def test_ineligible_rows_are_scored_but_do_not_move_the_baseline():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2000, 4, False)])
    out = rate(df, {"x": 1.0}).sort("x")
    assert out["rating"].to_list() == [59, 70, 81, 92]


def test_ratings_are_clamped():
    df = frame([(2000, 1, True), (2000, 2, True), (2000, 3, True), (2000, 40, False), (2000, -40, False)])
    out = rate(df, {"x": 1.0})
    assert out["rating"].max() == 99
    assert out["rating"].min() == 40


def test_zero_spread_does_not_crash():
    df = frame([(2000, 5, True), (2000, 5, True)])
    out = rate(df, {"x": 1.0})
    assert out["rating"].to_list() == [70, 70]


def test_keeps_input_columns_and_adds_z():
    df = frame([(2000, 1, True), (2000, 3, True)])
    out = rate(df, {"x": 1.0})
    assert set(out.columns) == {"season", "x", "eligible", "z", "rating"}
