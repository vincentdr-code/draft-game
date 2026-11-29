from pathlib import Path

import pytest

from playdynasty_data.build import build
from playdynasty_data.fetch import load_raw

pytestmark = pytest.mark.network
CACHE = Path(__file__).resolve().parents[1] / "raw"


@pytest.fixture(scope="module")
def built():
    return build(load_raw(list(range(1999, 2026)), CACHE))


def card(cards, slot, name, season):
    matches = [c for c in cards if c["slot"] == slot and c["fullName"] == name and c["season"] == season]
    assert matches, f"no {slot} card for {name} {season}"
    return matches[0]


def test_famous_seasons_rate_near_the_top(built):
    cards, _ = built
    assert card(cards, "QB", "Tom Brady", 2007)["tier"] == "S"
    assert card(cards, "QB", "Peyton Manning", 2004)["rating"] >= 93
    assert card(cards, "WR", "Randy Moss", 2007)["rating"] >= 90
    assert card(cards, "DST", "Baltimore '00 D/ST", 2000)["rating"] >= 90


def test_all_champions_present(built):
    _, champions = built
    assert len(champions) == 27
    by_season = {c["season"]: c for c in champions}
    assert by_season[2000]["team"] == "BAL"
    assert by_season[2007]["team"] == "NYG"
    assert by_season[2007]["title"] == "Super Bowl XLII champions"
    assert by_season[1999]["cityLabel"] == "St. Louis"


def test_every_season_has_one_unit_card_per_team(built):
    cards, _ = built
    for season in range(1999, 2026):
        expected = 31 if season < 2002 else 32
        for slot in ("OL", "DST", "COACH"):
            teams = [c["team"] for c in cards if c["slot"] == slot and c["season"] == season]
            assert len(teams) == expected, (slot, season, len(teams))
            assert len(set(teams)) == expected, (slot, season)


def test_tier_shares_per_slot(built):
    cards, _ = built
    for slot in ("QB", "RB", "WR", "TE", "OL", "DST", "COACH"):
        pool = [c for c in cards if c["slot"] == slot and c["draftable"]]
        s_share = sum(c["tier"] == "S" for c in pool) / len(pool)
        assert 0.02 <= s_share <= 0.04, (slot, s_share)
