import re

import pytest

from playdynasty_data.teams import FRANCHISES, city_label, normalize_team, short_year, team_colors


def test_normalizes_historical_codes():
    assert normalize_team("STL") == "LA"
    assert normalize_team("SD") == "LAC"
    assert normalize_team("OAK") == "LV"
    assert normalize_team("NE") == "NE"


def test_relocated_franchises_get_era_labels():
    assert city_label("LA", 1999) == "St. Louis"
    assert city_label("LA", 2016) == "Los Angeles (NFC)"
    assert city_label("LAC", 2016) == "San Diego"
    assert city_label("LAC", 2017) == "Los Angeles (AFC)"
    assert city_label("LV", 2019) == "Oakland"
    assert city_label("LV", 2020) == "Las Vegas"


def test_new_york_teams_carry_conference():
    assert city_label("NYG", 2007) == "New York (NFC)"
    assert city_label("NYJ", 2007) == "New York (AFC)"


def test_unknown_code_raises():
    with pytest.raises(ValueError):
        city_label("XXX", 2000)


def test_short_year():
    assert short_year(2000) == "'00"
    assert short_year(2007) == "'07"
    assert short_year(1999) == "'99"


def test_every_franchise_has_three_hex_colors():
    assert len(FRANCHISES) == 32
    for code in FRANCHISES:
        colors = team_colors(code)
        assert set(colors) == {"primary", "secondary", "accent"}
        for value in colors.values():
            assert re.fullmatch(r"#[0-9a-f]{6}", value), (code, value)
