from playdynasty_data.strength import team_rating

RATINGS = {"QB": 90, "RB": 80, "WR": 85, "TE": 70, "OL": 75, "DST": 88, "COACH": 80}


def test_air_raid_hand_computed():
    # eff QB 95, WR 90, RB 80, TE 70, OL 75; adjustment +1.0
    # offense = .35*95 + .2*75 + .2*90 + .15*80 + .1*70 + 1 = 33.25+15+18+12+7+1 = 86.25
    # defense = 88 + 1 = 89 ; rating = (86.25 + 89) / 2 = 87.625 -> 87.6
    assert team_rating(RATINGS, "AIR_RAID") == 87.6


def test_balanced_defensive_and_ground_pound():
    # BALANCED: eff 92,82,87,72,77, DST 90 -> .35*92+.2*77+.2*87+.15*82+.1*72+1 = 32.2+15.4+17.4+12.3+7.2+1 = 85.5; defense 90+1 = 91
    assert team_rating(RATINGS, "BALANCED") == round((85.5 + 91) / 2, 1)
    # DEFENSIVE: offense = 31.5+15+17+12+7+1 = 83.5 ; defense = 93+1 = 94 -> 88.75
    assert team_rating(RATINGS, "DEFENSIVE") == round((83.5 + 94) / 2, 1)
    # GROUND_POUND: RB 85 and OL 80 get +5, DST unchanged (88 + 1 = 89)
    off = 0.35 * 90 + 0.2 * 80 + 0.2 * 85 + 0.15 * 85 + 0.1 * 70 + 1
    assert team_rating(RATINGS, "GROUND_POUND") == round((off + 89) / 2, 1)
