from dataclasses import dataclass
from pathlib import Path

import polars as pl


@dataclass(frozen=True)
class RawData:
    player_stats: pl.DataFrame  # load_player_stats(summary_level="reg")
    team_stats: pl.DataFrame  # load_team_stats(summary_level="reg")
    team_weekly: pl.DataFrame  # load_team_stats(summary_level="week")
    schedules: pl.DataFrame  # load_schedules()


def load_raw(seasons: list[int], cache_dir: Path) -> RawData:
    """Downloads the four nflverse tables, caching each as parquet so reruns are offline."""
    import nflreadpy as nfl

    cache_dir.mkdir(parents=True, exist_ok=True)
    span = f"{seasons[0]}-{seasons[-1]}"

    def cached(name: str, loader) -> pl.DataFrame:
        path = cache_dir / f"{name}-{span}.parquet"
        if path.exists():
            return pl.read_parquet(path)
        df = loader()
        df.write_parquet(path)
        return df

    return RawData(
        player_stats=cached("player_stats", lambda: nfl.load_player_stats(seasons, summary_level="reg")),
        team_stats=cached("team_stats", lambda: nfl.load_team_stats(seasons, summary_level="reg")),
        team_weekly=cached("team_weekly", lambda: nfl.load_team_stats(seasons, summary_level="week")),
        schedules=cached("schedules", lambda: nfl.load_schedules(seasons)),
    )
