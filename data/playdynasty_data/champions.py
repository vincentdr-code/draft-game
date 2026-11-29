import polars as pl

from .teams import normalize_team

_ROMAN = ((50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I"))
FIRST_SUPER_BOWL_SEASON = 1966  # Super Bowl I followed the 1966 season


def roman(n: int) -> str:
    out = []
    for value, numeral in _ROMAN:
        while n >= value:
            out.append(numeral)
            n -= value
    return "".join(out)


def title_label(season: int) -> str:
    number = season - FIRST_SUPER_BOWL_SEASON + 1
    name = "50" if number == 50 else roman(number)
    return f"Super Bowl {name} champions"


def champion_teams(schedules: pl.DataFrame) -> list[tuple[int, str]]:
    games = schedules.filter(pl.col("game_type") == "SB", pl.col("home_score").is_not_null()).sort("season")
    winners = []
    for g in games.to_dicts():
        winner = g["home_team"] if g["home_score"] > g["away_score"] else g["away_team"]
        winners.append((g["season"], normalize_team(winner)))
    return winners


def pick_player(rated: pl.DataFrame, season: int, team: str, volume_col: str) -> str:
    """The id of the team's volume leader at this slot (eligible or not)."""
    rows = (
        rated.filter(pl.col("season") == season, pl.col("team") == team)
        .sort([volume_col, "id"], descending=[True, False])
        .head(1)
    )
    if rows.height == 0:
        raise ValueError(f"No player for {team} {season} by {volume_col}")
    return rows["id"][0]


def starting_qb(schedules: pl.DataFrame, season: int, team: str) -> str | None:
    """The gsis id of the QB with the most starts for the team in a season (regular season and playoffs)."""
    if not {"home_qb_id", "away_qb_id"} <= set(schedules.columns):
        raise ValueError("schedules frame lacks home_qb_id/away_qb_id columns")
    starts: dict[str, int] = {}
    for g in schedules.filter(pl.col("season") == season).to_dicts():
        for side in ("home", "away"):
            qb = g[f"{side}_qb_id"]
            if qb is not None and normalize_team(g[f"{side}_team"]) == team:
                starts[qb] = starts.get(qb, 0) + 1
    if not starts:
        return None
    return sorted(starts, key=lambda qb: (-starts[qb], qb))[0]
