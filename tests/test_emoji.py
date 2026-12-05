"""The port of the splitEmoji tests of ha-app/tests/emoji.test.mjs (DESIGN.md 7.2 step 4).

emoji.js gives color "muted" when no emoji maps; emoji.py gives "" (the
default color comes later, in render.py). Code points are escapes.
"""

from custom_components.ha_menu.emoji import is_emoji_code_point, split_emoji

LOCK = "\U0001f512"
OPEN = "\U0001f513"
PAUSE = "⏸"
VS16 = "️"
ZWJ = "‍"
KEYCAP = "⃣"


def split(text):
    r = split_emoji(text)
    return {"state": r.state, "color": r.color, "mark": r.mark}


def test_closed_lock():
    assert split(LOCK + " zatvorená") == {"state": "zatvorená", "color": "ok", "mark": "lock"}
    assert split(LOCK + " zamknuté") == {"state": "zamknuté", "color": "ok", "mark": "lock"}


def test_open_lock():
    assert split(OPEN + " otvorená") == {"state": "otvorená", "color": "bad", "mark": "lock-open"}


def test_pause_with_and_without_vs16():
    assert split(PAUSE + VS16 + " opening") == {"state": "opening", "color": "muted", "mark": "pause"}
    assert split(PAUSE + " stopped") == {"state": "stopped", "color": "muted", "mark": "pause"}


def test_other_emoji_removed_no_mark():
    assert split("\U0001f4a1 svieti ☀" + VS16) == {"state": "svieti", "color": "", "mark": ""}
    assert split("a \U0001f468" + ZWJ + "\U0001f469\U0001f3fd b") == {"state": "a b", "color": "", "mark": ""}
    assert split("\U0001f1f8\U0001f1f0 SK") == {"state": "SK", "color": "", "mark": ""}


def test_no_emoji_text_stays():
    assert split("  Ťažké  ľúbiť  ") == {"state": "Ťažké ľúbiť", "color": "", "mark": ""}
    assert split("") == {"state": "", "color": "", "mark": ""}
    assert split(None) == {"state": "", "color": "", "mark": ""}
    assert split(42) == {"state": "42", "color": "", "mark": ""}


def test_first_mapped_emoji_wins():
    assert split(OPEN + LOCK + " x") == {"state": "x", "color": "bad", "mark": "lock-open"}


def test_code_point_ranges():
    assert is_emoji_code_point(0x1F512)
    assert is_emoji_code_point(0x23F8)
    assert is_emoji_code_point(0xFE0F)
    assert not is_emoji_code_point(ord("á"))
    assert not is_emoji_code_point(ord("Ť"))
    assert not is_emoji_code_point(0x20)


def test_review_f5_emoji_with_no_own_range():
    assert split_emoji("▶" + VS16 + " hrá").state == "hrá"
    assert split_emoji("↗ hore").state == "hore"
    assert split_emoji("ℹ" + VS16 + " info").state == "info"
    assert split_emoji("™ x 〰 〽 ㊗ ㊙ y").state == "x y"
    assert split_emoji("©" + VS16 + " x ®" + VS16).state == "x"
    assert split_emoji("1" + VS16 + KEYCAP + " prvý 2" + KEYCAP).state == "prvý"
    for cp in (0x2190, 0x21FF, 0x25A0, 0x25FF, 0x2122, 0x2139, 0x3030, 0x303D, 0x3297, 0x3299):
        assert is_emoji_code_point(cp), hex(cp)


def test_review_f5_mapped_emoji_with_vs16_keeps_text_before():
    assert split("a " + LOCK + VS16 + " b") == {"state": "a b", "color": "ok", "mark": "lock"}
    assert split("a" + LOCK + VS16 + "b") == {"state": "ab", "color": "ok", "mark": "lock"}
    assert split(PAUSE + VS16 + " stop") == {"state": "stop", "color": "muted", "mark": "pause"}
    assert split_emoji("x " + VS16 + "y").state == "x y"
    assert split_emoji(VS16 + "y").state == "y"
    assert split_emoji("žltá ďaleko").state == "žltá ďaleko"
