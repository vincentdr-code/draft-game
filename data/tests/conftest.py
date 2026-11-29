from itertools import permutations

import polars as pl
import pytest

from playdynasty_data.fetch import RawData

SEASON = 2000
PLAYER_NUMERIC = [
    "attempts", "passing_yards", "passing_tds", "passing_interceptions", "sacks_suffered", "passing_epa",
    "carries", "rushing_yards", "rushing_tds", "rushing_epa",
    "targets", "receptions", "receiving_yards", "receiving_tds", "receiving_epa",
]


def player(pid, name, pos, team, **stats):
    row = {"player_id": pid, "player_display_name": name, "position": pos, "season": SEASON,
           "season_type": "REG", "recent_team": team}
    for col in PLAYER_NUMERIC:
        row[col] = float(stats.get(col, 0))
    return row


PLAYERS = [
    player("BALQB", "Trent Dilfer", "QB", "BAL", attempts=400, passing_yards=2800, passing_tds=18, passing_interceptions=10, sacks_suffered=30, passing_epa=20),
    player("BALQB2", "Tony Banks", "QB", "BAL", attempts=50, passing_yards=300, passing_tds=1, passing_interceptions=3, sacks_suffered=5, passing_epa=-10),
    player("NYGQB", "Kerry Collins", "QB", "NYG", attempts=520, passing_yards=3600, passing_tds=22, passing_interceptions=13, sacks_suffered=25, passing_epa=40),
    player("LAQB", "Kurt Warner", "QB", "LA", attempts=450, passing_yards=4000, passing_tds=35, passing_interceptions=12, sacks_suffered=20, passing_epa=110),
    player("LVQB", "Rich Gannon", "QB", "LV", attempts=470, passing_yards=3400, passing_tds=28, passing_interceptions=11, sacks_suffered=28, passing_epa=80),
    player("BALRB", "Jamal Lewis", "RB", "BAL", carries=300, rushing_yards=1360, rushing_tds=6, rushing_epa=5, receiving_yards=300),
    player("NYGRB", "Tiki Barber", "RB", "NYG", carries=210, rushing_yards=1000, rushing_tds=8, rushing_epa=10, receiving_yards=700, receiving_tds=1),
    player("LARB", "Marshall Faulk", "RB", "LA", carries=250, rushing_yards=1360, rushing_tds=18, rushing_epa=40, receiving_yards=830, receiving_tds=8),
    player("LVRB", "Tyrone Wheatley", "RB", "LV", carries=230, rushing_yards=1040, rushing_tds=9, rushing_epa=0, receiving_yards=150, receiving_tds=1),
    player("BALWR", "Qadry Ismail", "WR", "BAL", targets=100, receptions=49, receiving_yards=650, receiving_tds=2, receiving_epa=5),
    player("NYGWR", "Amani Toomer", "WR", "NYG", targets=130, receptions=78, receiving_yards=1094, receiving_tds=7, receiving_epa=15),
    player("LAWR", "Torry Holt", "WR", "LA", targets=120, receptions=82, receiving_yards=1635, receiving_tds=6, receiving_epa=45),
    player("LVWR", "Tim Brown", "WR", "LV", targets=140, receptions=76, receiving_yards=1128, receiving_tds=11, receiving_epa=30),
    player("BALTE", "Shannon Sharpe", "TE", "BAL", targets=40, receptions=30, receiving_yards=400, receiving_tds=3, receiving_epa=3),
    player("NYGTE", "Pete Mitchell", "TE", "NYG", targets=70, receptions=40, receiving_yards=300, receiving_tds=1, receiving_epa=0),
    player("LATE", "Roland Williams", "TE", "LA", targets=65, receptions=45, receiving_yards=250, receiving_tds=2, receiving_epa=2),
    player("LVTE", "Ricky Dudley", "TE", "LV", targets=80, receptions=44, receiving_yards=350, receiving_tds=4, receiving_epa=4),
]

# team: attempts, carries, sacks_suffered, rushing_yards, rushing_epa, def_interceptions, fumble_recovery_opp, def_sacks, special_teams_tds
TEAM_STATS = {
    "BAL": (450, 480, 35, 2100, -5, 23, 26, 35, 2),
    "NYG": (560, 450, 28, 1900, 5, 15, 12, 40, 1),
    "LA": (520, 400, 22, 1800, 20, 12, 10, 30, 0),
    "LV": (500, 520, 30, 2400, 15, 14, 14, 33, 1),
}
SCHEDULE_CODE = {"BAL": "BAL", "NYG": "NYG", "LA": "STL", "LV": "OAK"}
COACH = {"BAL": "Brian Billick", "NYG": "Jim Fassel", "LA": "Mike Martz", "LV": "Jon Gruden"}
OFFENSE_POINTS = {"BAL": 20, "NYG": 21, "LA": 30, "LV": 27}
DEFENSE_ADJ = {"BAL": -8, "NYG": 0, "LA": 3, "LV": 0}
OFFENSE_EPA = {"BAL": 0.5, "NYG": 1.0, "LA": 4.0, "LV": 2.5}  # per game, pass and rush each


def _team_stats():
    rows = []
    for team, (att, car, sk, ry, repa, dint, frec, dsk, sttd) in TEAM_STATS.items():
        rows.append({"season": SEASON, "season_type": "REG", "team": team, "games": 6, "attempts": att,
                     "carries": car, "sacks_suffered": sk, "rushing_yards": ry, "rushing_epa": float(repa),
                     "def_interceptions": dint, "fumble_recovery_opp": frec, "def_sacks": float(dsk),
                     "special_teams_tds": sttd})
    rows.append({"season": SEASON, "season_type": "REG", "team": None, "games": 0, "attempts": 0, "carries": 0,
                 "sacks_suffered": 0, "rushing_yards": 0, "rushing_epa": 0.0, "def_interceptions": 0,
                 "fumble_recovery_opp": 0, "def_sacks": 0.0, "special_teams_tds": 0})
    return pl.DataFrame(rows)


def _schedules():
    rows = []
    for home, away in permutations(TEAM_STATS, 2):
        rows.append({"season": SEASON, "game_type": "REG",
                     "home_team": SCHEDULE_CODE[home], "away_team": SCHEDULE_CODE[away],
                     "home_score": OFFENSE_POINTS[home] + DEFENSE_ADJ[away],
                     "away_score": OFFENSE_POINTS[away] + DEFENSE_ADJ[home],
                     "home_coach": COACH[home], "away_coach": COACH[away],
                     "home_qb_id": f"{home}QB", "away_qb_id": f"{away}QB"})
    rows.append({"season": SEASON, "game_type": "SB", "home_team": "NYG", "away_team": "BAL", "home_score": 7,
                 "away_score": 34, "home_coach": "Jim Fassel", "away_coach": "Brian Billick",
                 "home_qb_id": "NYGQB", "away_qb_id": "BALQB"})
    return pl.DataFrame(rows)


def _team_weekly():
    rows = []
    week = 0
    for home, away in permutations(TEAM_STATS, 2):
        week += 1
        for team, opp in ((home, away), (away, home)):
            rows.append({"season": SEASON, "season_type": "REG", "week": week, "team": team, "opponent_team": opp,
                         "passing_epa": OFFENSE_EPA[team], "rushing_epa": OFFENSE_EPA[team],
                         "attempts": 30, "carries": 25, "sacks_suffered": 2})
    rows.append({"season": SEASON, "season_type": "POST", "week": 21, "team": "NYG", "opponent_team": "BAL",
                 "passing_epa": 99.0, "rushing_epa": 99.0, "attempts": 30, "carries": 25, "sacks_suffered": 2})
    return pl.DataFrame(rows)


@pytest.fixture
def raw() -> RawData:
    return RawData(
        player_stats=pl.DataFrame(PLAYERS),
        team_stats=_team_stats(),
        team_weekly=_team_weekly(),
        schedules=_schedules(),
    )
