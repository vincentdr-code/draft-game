"""Team strength math. Mirrors web/lib/engine/strength.ts; keep the two in sync."""

# mirrors web/lib/engine/strength.ts
SCHEME_BONUS = {
    "AIR_RAID": {"QB": 5, "WR": 5},
    "GROUND_POUND": {"RB": 5, "OL": 5},
    "BALANCED": {"QB": 2, "RB": 2, "WR": 2, "TE": 2, "OL": 2, "DST": 2},
    "DEFENSIVE": {"DST": 5},
}
OFFENSE_WEIGHTS = {"QB": 0.35, "OL": 0.2, "WR": 0.2, "RB": 0.15, "TE": 0.1}


def team_rating(ratings: dict[str, int], scheme: str) -> float:
    """round((offenseStrength + defenseStrength) / 2, 1) as the engine computes them."""
    bonus = SCHEME_BONUS[scheme]

    def eff(slot: str) -> float:
        return ratings[slot] + bonus.get(slot, 0)

    adjustment = (ratings["COACH"] - 70) / 10
    offense = sum(weight * eff(slot) for slot, weight in OFFENSE_WEIGHTS.items()) + adjustment
    defense = eff("DST") + adjustment
    return round((offense + defense) / 2, 1)
