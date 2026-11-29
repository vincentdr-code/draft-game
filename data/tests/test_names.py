from playdynasty_data.names import short_name


def test_first_initial_and_rest():
    assert short_name("Tom Brady") == "T. Brady"
    assert short_name("Odell Beckham Jr.") == "O. Beckham Jr."
    assert short_name("A.J. Green") == "A. Green"


def test_single_word_and_blank():
    assert short_name("Nene") == "Nene"
    assert short_name("  Brian   Billick ") == "B. Billick"
