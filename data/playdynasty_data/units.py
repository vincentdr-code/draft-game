import polars as pl

from .names import short_name
from .ratings import rate
from .teams import city_label, short_year

SCHEMES = ("AIR_RAID", "GROUND_POUND", "BALANCED", "DEFENSIVE")

OL_METRICS = {"sack_rate": -0.4, "rush_epa_per_carry": 0.35, "yards_per_carry": 0.25}
DST_METRICS = {
    "pa_per_game": -0.4, "epa_allowed_per_play": -0.3, "takeaways_per_game": 0.2,
    "sacks_per_game": 0.05, "st_tds_per_game": 0.05,
}
# Coach-only columns: the coach's own games, not the whole team season.
COACH_METRICS = {"coach_win_pct": 0.6, "coach_pd_per_game": 0.4}

COACH_MIN_GAMES = 9  # more than half of a 16/17-game season
PASS_Z_CUTOFF = 0.75
DEFENSIVE_MAX_DEF_RANK = 6
DEFENSIVE_MIN_OFF_RANK = 11


def _unit_label(team: str, season: int, suffix: str) -> str:
    return f"{city_label(team, season)} {short_year(season)} {suffix}"


def _team_unit(ts: pl.DataFrame, slot: str, suffix: str, metrics: dict[str, float]) -> pl.DataFrame:
    df = ts.with_columns(pl.lit(True).alias("eligible"))
    rated = rate(df, metrics)
    return rated.with_columns(
        pl.lit(slot).alias("slot"),
        (pl.lit(f"{slot}-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("team")).alias("id"),
        pl.struct(["team", "season"])
        .map_elements(lambda s: _unit_label(s["team"], s["season"], suffix), return_dtype=pl.String)
        .alias("name"),
    ).with_columns(pl.col("name").alias("full_name"))


def ol_cards(ts: pl.DataFrame) -> pl.DataFrame:
    return _team_unit(ts, "OL", "OL", OL_METRICS)


def dst_cards(ts: pl.DataFrame) -> pl.DataFrame:
    return _team_unit(ts, "DST", "D/ST", DST_METRICS)


def assign_schemes(ts: pl.DataFrame) -> pl.DataFrame:
    pass_mean = pl.col("pass_rate").mean().over("season")
    pass_std = pl.col("pass_rate").std(ddof=0).over("season")
    df = ts.with_columns(
        ((pl.col("pass_rate") - pass_mean) / pl.when(pass_std > 0).then(pass_std).otherwise(1.0)).alias("pass_z"),
        pl.col("pa_per_game").rank("min").over("season").alias("def_rank"),
        pl.col("pf_per_game").rank("min", descending=True).over("season").alias("off_rank"),
    )
    return df.with_columns(
        pl.when((pl.col("def_rank") <= DEFENSIVE_MAX_DEF_RANK) & (pl.col("off_rank") >= DEFENSIVE_MIN_OFF_RANK))
        .then(pl.lit("DEFENSIVE"))
        .when(pl.col("pass_z") >= PASS_Z_CUTOFF)
        .then(pl.lit("AIR_RAID"))
        .when(pl.col("pass_z") <= -PASS_Z_CUTOFF)
        .then(pl.lit("GROUND_POUND"))
        .otherwise(pl.lit("BALANCED"))
        .alias("scheme")
    ).drop(["pass_z", "def_rank", "off_rank"])


def coach_cards(ts: pl.DataFrame) -> pl.DataFrame:
    # min() with a majority of the team's games keeps tiny synthetic seasons workable; real seasons use 9.
    min_games = pl.min_horizontal(pl.lit(COACH_MIN_GAMES), pl.col("games") // 2 + 1)
    df = assign_schemes(ts.filter(pl.col("coach").is_not_null())).with_columns(
        (pl.col("coach_games") >= min_games).alias("eligible")
    )
    rated = rate(df, COACH_METRICS)
    return rated.with_columns(
        pl.lit("COACH").alias("slot"),
        (pl.lit("COACH-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("team")).alias("id"),
        pl.col("coach").map_elements(short_name, return_dtype=pl.String).alias("name"),
        pl.col("coach").alias("full_name"),
    )
