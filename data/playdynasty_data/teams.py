"""Franchise codes, display labels and neon colors.

nflverse stats tables use today's franchise codes for every season; schedules use the
historical codes STL, SD and OAK. Everything here works on the current codes.
"""

HISTORICAL_TO_CURRENT = {"STL": "LA", "SD": "LAC", "OAK": "LV"}

_FIXED_CITY = {
    "ARI": "Arizona", "ATL": "Atlanta", "BAL": "Baltimore", "BUF": "Buffalo", "CAR": "Carolina",
    "CHI": "Chicago", "CIN": "Cincinnati", "CLE": "Cleveland", "DAL": "Dallas", "DEN": "Denver",
    "DET": "Detroit", "GB": "Green Bay", "HOU": "Houston", "IND": "Indianapolis", "JAX": "Jacksonville",
    "KC": "Kansas City", "MIA": "Miami", "MIN": "Minnesota", "NE": "New England", "NO": "New Orleans",
    "NYG": "New York (NFC)", "NYJ": "New York (AFC)", "PHI": "Philadelphia", "PIT": "Pittsburgh",
    "SEA": "Seattle", "SF": "San Francisco", "TB": "Tampa Bay", "TEN": "Tennessee", "WAS": "Washington",
}

# Neon-ified approximations of team colors (never exact): primary, secondary, accent.
_COLORS = {
    "ARI": ("#ff2e4d", "#ffd23a", "#ffe0e6"), "ATL": ("#ff2e4d", "#c9d6e3", "#ffb3bf"),
    "BAL": ("#a24bff", "#ffcf3a", "#e3c8ff"), "BUF": ("#2e6bff", "#ff3b4e", "#cfe0ff"),
    "CAR": ("#1fb6ff", "#c9d6e3", "#bdf2ff"), "CHI": ("#3a5bff", "#ff8a2e", "#d0d8ff"),
    "CIN": ("#ff8a2e", "#c9d6e3", "#ffd8b8"), "CLE": ("#ff7a2e", "#c98a4a", "#ffe0c8"),
    "DAL": ("#3a7bff", "#c9d6e3", "#d8e2ff"), "DEN": ("#ff7a2e", "#3a5bff", "#ffe0c8"),
    "DET": ("#1fb6ff", "#c9d6e3", "#9fe7ff"), "GB": ("#2ee07a", "#ffd23a", "#c8ffd8"),
    "HOU": ("#4a3bff", "#ff5a4e", "#c8c0ff"), "IND": ("#3a7bff", "#e8f7ff", "#cfe0ff"),
    "JAX": ("#1fd6d6", "#ffd23a", "#c8fff8"), "KC": ("#ff3030", "#ffcc2e", "#fff3b0"),
    "LA": ("#2e6bff", "#ffd23a", "#cfe0ff"), "LAC": ("#2ec4ff", "#ffd23a", "#c8f0ff"),
    "LV": ("#c9d6e3", "#7d7d9a", "#ffffff"), "MIA": ("#1fd6c4", "#ff8a2e", "#c8fff4"),
    "MIN": ("#a24bff", "#ffd23a", "#e3c8ff"), "NE": ("#3a7bff", "#ff3b4e", "#d8e2ff"),
    "NO": ("#e0c46a", "#c9d6e3", "#fff3c8"), "NYG": ("#3a5bff", "#ff3b4e", "#d0d8ff"),
    "NYJ": ("#2ee07a", "#e8f7ff", "#c8ffd8"), "PHI": ("#1fc4a0", "#c9d6e3", "#c8fff0"),
    "PIT": ("#ffd23a", "#c9d6e3", "#fff3b0"), "SEA": ("#2e8bff", "#7dff8a", "#d0e8ff"),
    "SF": ("#ff3030", "#e0c46a", "#ffd8d8"), "TB": ("#ff3b4e", "#ff8a2e", "#ffd8dc"),
    "TEN": ("#4ab8ff", "#ff3b4e", "#d0eeff"), "WAS": ("#d6334f", "#ffd23a", "#ffd8e0"),
}

FRANCHISES = tuple(sorted(_COLORS))


def normalize_team(code: str) -> str:
    return HISTORICAL_TO_CURRENT.get(code, code)


def city_label(team: str, season: int) -> str:
    if team == "LA":
        return "St. Louis" if season <= 2015 else "Los Angeles (NFC)"
    if team == "LAC":
        return "San Diego" if season <= 2016 else "Los Angeles (AFC)"
    if team == "LV":
        return "Oakland" if season <= 2019 else "Las Vegas"
    try:
        return _FIXED_CITY[team]
    except KeyError:
        raise ValueError(f"Unknown team code {team!r}") from None


def short_year(season: int) -> str:
    return f"'{season % 100:02d}"


def team_colors(team: str) -> dict[str, str]:
    primary, secondary, accent = _COLORS[team]
    return {"primary": primary, "secondary": secondary, "accent": accent}
