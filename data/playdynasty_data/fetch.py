from dataclasses import dataclass

import polars as pl


@dataclass(frozen=True)
class RawData:
    player_stats: pl.DataFrame  # load_player_stats(summary_level="reg")
    team_stats: pl.DataFrame  # load_team_stats(summary_level="reg")
    team_weekly: pl.DataFrame  # load_team_stats(summary_level="week")
    schedules: pl.DataFrame  # load_schedules()
