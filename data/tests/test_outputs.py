"""Contract tests over the committed JSON outputs (offline; no build)."""
import json
from pathlib import Path

import pytest

OUT = Path(__file__).resolve().parents[1] / "out"
SLOTS = {"QB", "RB", "WR", "TE", "OL", "DST", "COACH"}
SCHEMES = {"AIR_RAID", "GROUND_POUND", "BALANCED", "DEFENSIVE"}
STR_FIELDS = ("id", "name", "fullName", "team", "cityLabel", "statLine")


def load(name):
    return json.loads((OUT / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def cards():
    return load("cards.json")


@pytest.fixture(scope="module")
def champions():
    return load("champions.json")


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def test_card_shape(cards):
    assert cards
    for c in cards:
        cid = c.get("id")
        for f in STR_FIELDS:
            assert isinstance(c.get(f), str) and c[f], (cid, f)
        assert c["slot"] in SLOTS, cid
        assert is_int(c["season"]) and 1999 <= c["season"] <= 2025, cid
        assert is_int(c["rating"]) and 40 <= c["rating"] <= 99, cid
        assert c["tier"] in ("S", "A", "B", "C"), cid
        assert is_int(c["basePrice"]) and c["basePrice"] > 0, cid
        assert isinstance(c["draftable"], bool), cid
        assert isinstance(c["colors"], dict), cid
        assert {"primary", "secondary", "accent"} <= set(c["colors"]), cid


def test_scheme_only_on_coaches(cards):
    for c in cards:
        if c["slot"] == "COACH":
            assert c.get("scheme") in SCHEMES, c["id"]
        else:
            assert "scheme" not in c, c["id"]


def test_ids_unique(cards):
    ids = [c["id"] for c in cards]
    assert len(ids) == len(set(ids))


def test_champions_resolve(cards, champions):
    by_id = {c["id"]: c for c in cards}
    assert len(champions) == 27
    for ch in champions:
        assert set(ch["cards"]) == SLOTS, ch["id"]
        for slot, cid in ch["cards"].items():
            card = by_id[cid]
            assert card["slot"] == slot, (ch["id"], cid)
            assert card["team"] == ch["team"] and card["season"] == ch["season"], (ch["id"], cid)


@pytest.mark.parametrize("kind", ["cards", "champions"])
def test_fixtures_are_subsets_of_full_files(kind):
    full = {x["id"]: x for x in load(f"{kind}.json")}
    fixture = load(f"{kind}.fixture.json")
    assert fixture
    for x in fixture:
        assert full[x["id"]] == x


def test_super_bowl_only_in_champion_titles(cards, champions):
    assert not any("Super Bowl" in json.dumps(c) for c in cards)
    for ch in champions:
        assert "Super Bowl" in ch["title"]
        assert "Super Bowl" not in json.dumps({k: v for k, v in ch.items() if k != "title"})
