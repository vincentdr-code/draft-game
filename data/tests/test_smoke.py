import playdynasty_data


def test_package_imports():
    assert playdynasty_data.__doc__


def test_fixture_builds(raw):
    assert raw.player_stats.height == 17
    assert raw.schedules.filter(raw.schedules["game_type"] == "SB").height == 1
