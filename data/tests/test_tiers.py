from playdynasty_data.tiers import assign_tiers_and_prices, price_in_band


def card(i, rating, slot="QB", draftable=True):
    return {"id": f"{slot}-{i:03d}", "slot": slot, "rating": rating, "z": float(rating), "draftable": draftable}


def test_tier_shares_and_prices():
    cards = [card(i, 100 - i) for i in range(100)]
    out = {c["id"]: c for c in assign_tiers_and_prices(cards)}
    tiers = [out[f"QB-{i:03d}"]["tier"] for i in range(100)]
    assert tiers.count("S") == 3
    assert tiers.count("A") == 12
    assert tiers.count("B") == 35
    assert tiers.count("C") == 50
    assert out["QB-000"]["basePrice"] == 35
    assert out["QB-002"]["basePrice"] == 28
    assert out["QB-099"]["basePrice"] == 5


def test_non_draftable_cards_take_the_tier_their_rating_meets():
    cards = [card(i, 100 - i) for i in range(100)] + [card(500, 99, draftable=False), card(501, 50, draftable=False)]
    out = {c["id"]: c for c in assign_tiers_and_prices(cards)}
    assert out["QB-500"]["tier"] == "S"
    assert out["QB-501"]["tier"] == "C"
    assert 28 <= out["QB-500"]["basePrice"] <= 35


def test_coach_bands_and_single_card_tier():
    out = assign_tiers_and_prices([card(1, 80, slot="COACH")])
    assert out[0]["tier"] == "S"
    assert out[0]["basePrice"] == 22


def test_price_in_band_clamps():
    assert price_in_band(120, 90, 100, (28, 35)) == 35
    assert price_in_band(10, 90, 100, (28, 35)) == 28


def test_input_is_not_mutated():
    cards = [card(1, 80)]
    assign_tiers_and_prices(cards)
    assert "tier" not in cards[0]
