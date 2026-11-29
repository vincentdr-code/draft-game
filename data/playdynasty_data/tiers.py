from collections import defaultdict

TIER_ORDER = ("S", "A", "B", "C")
# Cumulative share of each slot's draftable cards that ends each tier.
TIER_CUTOFFS = (("S", 0.03), ("A", 0.15), ("B", 0.50), ("C", 1.0))
PLAYER_BANDS = {"S": (28, 35), "A": (18, 24), "B": (11, 16), "C": (5, 9)}
COACH_BANDS = {"S": (20, 25), "A": (14, 18), "B": (9, 12), "C": (4, 7)}


def _tier_for_fraction(frac: float) -> str:
    for tier, cutoff in TIER_CUTOFFS:
        if frac < cutoff:
            return tier
    return "C"


def price_in_band(rating: int, lo_rating: int, hi_rating: int, band: tuple[int, int]) -> int:
    lo, hi = band
    if hi_rating == lo_rating:
        return round((lo + hi) / 2)
    t = (rating - lo_rating) / (hi_rating - lo_rating)
    return max(lo, min(hi, round(lo + (hi - lo) * t)))


def assign_tiers_and_prices(cards: list[dict]) -> list[dict]:
    """Returns copies of the cards with `tier` and `basePrice` added. Cards need id, slot, rating, z, draftable."""
    out = [dict(c) for c in cards]
    by_slot: dict[str, list[dict]] = defaultdict(list)
    for c in out:
        by_slot[c["slot"]].append(c)

    for slot, group in by_slot.items():
        draftable = sorted((c for c in group if c["draftable"]), key=lambda c: (-c["rating"], -c["z"], c["id"]))
        lowest_rating: dict[str, int] = {}
        for i, c in enumerate(draftable):
            c["tier"] = _tier_for_fraction(i / len(draftable))
            lowest_rating[c["tier"]] = c["rating"]  # sorted high to low, so the last one is the lowest
        for c in group:
            if not c["draftable"]:
                c["tier"] = next((t for t in TIER_ORDER if t in lowest_rating and c["rating"] >= lowest_rating[t]), "C")

        bands = COACH_BANDS if slot == "COACH" else PLAYER_BANDS
        for tier in TIER_ORDER:
            members = [c for c in group if c["tier"] == tier]
            ratings = [c["rating"] for c in members if c["draftable"]] or [c["rating"] for c in members]
            if not ratings:
                continue
            lo_rating, hi_rating = min(ratings), max(ratings)
            for c in members:
                c["basePrice"] = price_in_band(c["rating"], lo_rating, hi_rating, bands[tier])
    return out
