import polars as pl

from .names import short_name
from .ratings import rate
from .teams import normalize_team

QB_MIN_ATTEMPTS = 300
RB_MIN_CARRIES = 150
REC_MIN_TARGETS = 60

QB_METRICS = {"epa_per_dropback": 0.4, "yards_per_attempt": 0.2, "td_rate": 0.2, "int_rate": -0.2}
RB_METRICS = {"rush_epa_per_carry": 0.3, "rushing_yards": 0.3, "total_tds": 0.2, "receiving_yards": 0.2}
REC_METRICS = {"yards_per_target": 0.3, "receiving_yards": 0.35, "receiving_tds": 0.2, "rec_epa_per_target": 0.15}

NUMERIC = [
    "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "passing_epa",
    "carries", "rushing_yards", "rushing_tds", "rushing_epa",
    "targets", "receptions", "receiving_yards", "receiving_tds", "receiving_epa",
]


def _base(player_stats: pl.DataFrame) -> pl.DataFrame:
    return (
        player_stats.filter(
            pl.col("season_type") == "REG",
            pl.col("recent_team").is_not_null(),
            pl.col("position").is_not_null(),
            pl.col("player_display_name").is_not_null(),
        )
        .with_columns([pl.col(c).fill_null(0).cast(pl.Float64) for c in NUMERIC])
        .with_columns(pl.col("recent_team").map_elements(normalize_team, return_dtype=pl.String).alias("team"))
    )


def _finish(df: pl.DataFrame, slot: str) -> pl.DataFrame:
    return df.with_columns(
        pl.lit(slot).alias("slot"),
        (pl.lit(f"{slot}-") + pl.col("season").cast(pl.String) + pl.lit("-") + pl.col("player_id")).alias("id"),
        pl.col("player_display_name").map_elements(short_name, return_dtype=pl.String).alias("name"),
        pl.col("player_display_name").alias("full_name"),
    )


def rate_qbs(player_stats: pl.DataFrame) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position") == "QB", pl.col("attempts") > 0)
        .with_columns(
            (pl.col("passing_epa") / (pl.col("attempts") + pl.col("sacks_suffered"))).alias("epa_per_dropback"),
            (pl.col("passing_yards") / pl.col("attempts")).alias("yards_per_attempt"),
            (pl.col("passing_tds") / pl.col("attempts")).alias("td_rate"),
            (pl.col("passing_interceptions") / pl.col("attempts")).alias("int_rate"),
            (pl.col("attempts") >= QB_MIN_ATTEMPTS).alias("eligible"),
        )
    )
    return _finish(rate(df, QB_METRICS), "QB")


def rate_rbs(player_stats: pl.DataFrame) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position").is_in(["RB", "FB"]), pl.col("carries") > 0)
        .with_columns(
            (pl.col("rushing_epa") / pl.col("carries")).alias("rush_epa_per_carry"),
            (pl.col("rushing_tds") + pl.col("receiving_tds")).alias("total_tds"),
            (pl.col("carries") >= RB_MIN_CARRIES).alias("eligible"),
        )
    )
    return _finish(rate(df, RB_METRICS), "RB")


def _rate_receivers(player_stats: pl.DataFrame, position: str) -> pl.DataFrame:
    df = (
        _base(player_stats)
        .filter(pl.col("position") == position, pl.col("targets") > 0)
        .with_columns(
            (pl.col("receiving_yards") / pl.col("targets")).alias("yards_per_target"),
            (pl.col("receiving_epa") / pl.col("targets")).alias("rec_epa_per_target"),
            (pl.col("targets") >= REC_MIN_TARGETS).alias("eligible"),
        )
    )
    return _finish(rate(df, REC_METRICS), position)


def rate_wrs(player_stats: pl.DataFrame) -> pl.DataFrame:
    return _rate_receivers(player_stats, "WR")


def rate_tes(player_stats: pl.DataFrame) -> pl.DataFrame:
    return _rate_receivers(player_stats, "TE")
