import polars as pl

from .teams import normalize_team


def _norm(col: str) -> pl.Expr:
    return pl.col(col).map_elements(normalize_team, return_dtype=pl.String)


def team_results(schedules: pl.DataFrame) -> pl.DataFrame:
    """Regular-season record, points and most frequent head coach per team season."""
    reg = schedules.filter(pl.col("game_type") == "REG", pl.col("home_score").is_not_null())
    home = reg.select(
        "season", pl.col("home_team").alias("team"), pl.col("home_score").alias("pf"),
        pl.col("away_score").alias("pa"), pl.col("home_coach").alias("coach"),
    )
    away = reg.select(
        "season", pl.col("away_team").alias("team"), pl.col("away_score").alias("pf"),
        pl.col("home_score").alias("pa"), pl.col("away_coach").alias("coach"),
    )
    games = pl.concat([home, away]).with_columns(_norm("team"))
    results = games.group_by(["season", "team"]).agg(
        pl.len().alias("games"),
        (pl.col("pf") > pl.col("pa")).sum().alias("wins"),
        (pl.col("pf") < pl.col("pa")).sum().alias("losses"),
        (pl.col("pf") == pl.col("pa")).sum().alias("ties"),
        pl.col("pf").sum().alias("points_for"),
        pl.col("pa").sum().alias("points_against"),
    )
    coaches = (
        games.group_by(["season", "team", "coach"])
        .agg(pl.len().alias("n"))
        .sort(["season", "team", "n", "coach"], descending=[False, False, True, False])
        .group_by(["season", "team"], maintain_order=True)
        .first()
        .select(["season", "team", "coach"])
    )
    coach_results = (
        games.join(coaches, on=["season", "team", "coach"], how="inner")
        .group_by(["season", "team"])
        .agg(
            pl.len().alias("coach_games"),
            (pl.col("pf") > pl.col("pa")).sum().alias("coach_wins"),
            (pl.col("pf") < pl.col("pa")).sum().alias("coach_losses"),
            (pl.col("pf") == pl.col("pa")).sum().alias("coach_ties"),
            pl.col("pf").sum().alias("coach_points_for"),
            pl.col("pa").sum().alias("coach_points_against"),
        )
    )
    return (
        results.join(coaches, on=["season", "team"], how="left")
        .join(coach_results, on=["season", "team"], how="left")
        .sort(["season", "team"])
    )


def _epa_allowed(team_weekly: pl.DataFrame) -> pl.DataFrame:
    weekly = team_weekly.filter(pl.col("season_type") == "REG", pl.col("opponent_team").is_not_null())
    return (
        weekly.with_columns(_norm("opponent_team").alias("defense"))
        .group_by(["season", "defense"])
        .agg(
            (pl.col("passing_epa").fill_null(0) + pl.col("rushing_epa").fill_null(0)).sum().alias("epa_sum"),
            (pl.col("attempts").fill_null(0) + pl.col("carries").fill_null(0) + pl.col("sacks_suffered").fill_null(0))
            .sum()
            .alias("plays"),
        )
        .select("season", pl.col("defense").alias("team"), (pl.col("epa_sum") / pl.col("plays")).alias("epa_allowed_per_play"))
    )


TEAM_STAT_COLS = [
    "attempts", "carries", "sacks_suffered", "rushing_yards", "rushing_epa",
    "def_interceptions", "fumble_recovery_opp", "def_sacks", "special_teams_tds",
]


def team_seasons(team_stats: pl.DataFrame, team_weekly: pl.DataFrame, schedules: pl.DataFrame) -> pl.DataFrame:
    stats = (
        team_stats.filter(pl.col("season_type") == "REG", pl.col("team").is_not_null())
        .with_columns(_norm("team"))
        .select(["season", "team"] + TEAM_STAT_COLS)
        .with_columns([pl.col(c).fill_null(0).cast(pl.Float64) for c in TEAM_STAT_COLS])
    )
    df = stats.join(team_results(schedules), on=["season", "team"], how="inner").join(
        _epa_allowed(team_weekly), on=["season", "team"], how="left"
    )
    return df.with_columns(
        (pl.col("attempts") / (pl.col("attempts") + pl.col("carries"))).alias("pass_rate"),
        (pl.col("sacks_suffered") / (pl.col("attempts") + pl.col("sacks_suffered"))).alias("sack_rate"),
        (pl.col("rushing_epa") / pl.col("carries")).alias("rush_epa_per_carry"),
        (pl.col("rushing_yards") / pl.col("carries")).alias("yards_per_carry"),
        (pl.col("points_against") / pl.col("games")).alias("pa_per_game"),
        (pl.col("points_for") / pl.col("games")).alias("pf_per_game"),
        (pl.col("def_interceptions") + pl.col("fumble_recovery_opp")).alias("takeaways"),
        ((pl.col("def_interceptions") + pl.col("fumble_recovery_opp")) / pl.col("games")).alias("takeaways_per_game"),
        (pl.col("def_sacks") / pl.col("games")).alias("sacks_per_game"),
        (pl.col("special_teams_tds") / pl.col("games")).alias("st_tds_per_game"),
        ((pl.col("wins") + 0.5 * pl.col("ties")) / pl.col("games")).alias("win_pct"),
        ((pl.col("points_for") - pl.col("points_against")) / pl.col("games")).alias("pd_per_game"),
        ((pl.col("coach_wins") + 0.5 * pl.col("coach_ties")) / pl.col("coach_games")).alias("coach_win_pct"),
        ((pl.col("coach_points_for") - pl.col("coach_points_against")) / pl.col("coach_games")).alias("coach_pd_per_game"),
    ).sort(["season", "team"])
