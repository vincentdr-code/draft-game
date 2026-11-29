import polars as pl

RATING_CENTER = 70
RATING_SCALE = 9
RATING_MIN = 40
RATING_MAX = 99


def _safe(spread: pl.Expr) -> pl.Expr:
    return pl.when(spread > 0).then(spread).otherwise(1.0)


def rate(df: pl.DataFrame, metrics: dict[str, float], eligible_col: str = "eligible") -> pl.DataFrame:
    """Adds `z` (composite, standardized per season) and `rating` (40-99).

    metrics maps column -> weight; a negative weight means lower is better.
    Means and spreads come only from eligible rows of the same season, but every row is scored.
    """
    stats = (
        df.filter(pl.col(eligible_col))
        .group_by("season")
        .agg(
            [pl.col(m).mean().alias(f"{m}__mean") for m in metrics]
            + [pl.col(m).std(ddof=0).alias(f"{m}__std") for m in metrics]
        )
    )
    out = df.join(stats, on="season", how="left")
    composite = sum(
        weight * ((pl.col(m) - pl.col(f"{m}__mean")) / _safe(pl.col(f"{m}__std"))) for m, weight in metrics.items()
    )
    out = out.with_columns(composite.alias("_raw"))
    raw_stats = (
        out.filter(pl.col(eligible_col))
        .group_by("season")
        .agg(pl.col("_raw").mean().alias("_raw_mean"), pl.col("_raw").std(ddof=0).alias("_raw_std"))
    )
    out = out.join(raw_stats, on="season", how="left").with_columns(
        ((pl.col("_raw") - pl.col("_raw_mean")) / _safe(pl.col("_raw_std"))).alias("z")
    )
    out = out.with_columns(
        (RATING_CENTER + RATING_SCALE * pl.col("z")).round(0).clip(RATING_MIN, RATING_MAX).cast(pl.Int64).alias("rating")
    )
    helper_cols = [c for c in out.columns if "__" in c] + ["_raw", "_raw_mean", "_raw_std"]
    return out.drop(helper_cols)
