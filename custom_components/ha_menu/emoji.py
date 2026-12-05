"""The emoji rule (DESIGN.md 7.2 step 4): a port of ha-app/app/shared/emoji.js.

Only items with `emoji_marks: true` use it (imported items). The first
mapped emoji gives the mark and the color:
  U+1F512 (closed lock)                    -> mark "lock",      color "ok"
  U+1F513 (open lock)                      -> mark "lock-open", color "bad"
  U+23F8 (pause), with or without U+FE0F   -> mark "pause",     color "muted"
All code points in EMOJI_RANGES are removed. A character with U+FE0F (emoji
style) or U+20E3 (keycap) after it is an emoji too, so it goes with them.
The text is trimmed and each run of white space becomes one space.
"""

from __future__ import annotations

import re
from typing import NamedTuple

EMOJI_LEADS: dict[int, tuple[str, str]] = {
    0x1F512: ("lock", "ok"),
    0x1F513: ("lock-open", "bad"),
    0x23F8: ("pause", "muted"),
}

# Closed intervals, the same as EMOJI_RANGES of emoji.js.
EMOJI_RANGES: tuple[tuple[int, int], ...] = (
    (0x200D, 0x200D),  # zero width joiner
    (0x20E3, 0x20E3),  # combining enclosing keycap
    (0x2122, 0x2122),  # trade mark
    (0x2139, 0x2139),  # information source
    (0x2190, 0x21FF),  # arrows
    (0x2300, 0x23FF),  # miscellaneous technical
    (0x25A0, 0x25FF),  # geometric shapes
    (0x2600, 0x27BF),  # miscellaneous symbols, dingbats
    (0x2B00, 0x2BFF),  # arrows and stars
    (0x3030, 0x3030),  # wavy dash
    (0x303D, 0x303D),  # part alternation mark
    (0x3297, 0x3297),  # circled ideograph congratulation
    (0x3299, 0x3299),  # circled ideograph secret
    (0xFE00, 0xFE0F),  # variation selectors
    (0x1F000, 0x1FAFF),  # mahjong ... symbols and pictographs extended-A
    (0xE0020, 0xE007F),  # tag characters
)

# U+FE0F and U+20E3 make the character before them an emoji.
EMOJI_MAKERS = (0xFE0F, 0x20E3)

_SPACES = re.compile(r"\s+")


class EmojiSplit(NamedTuple):
    """The result of split_emoji. mark and color are "" with no mapped emoji."""

    state: str
    mark: str
    color: str


def is_emoji_code_point(cp: int) -> bool:
    """Return True when the code point is in EMOJI_RANGES."""
    return any(lo <= cp <= hi for lo, hi in EMOJI_RANGES)


def has_emoji(text: str) -> bool:
    """Return True when the text has a code point of EMOJI_RANGES."""
    return any(is_emoji_code_point(ord(ch)) for ch in text)


def split_emoji(text: object) -> EmojiSplit:
    """Remove the emoji of a text and map the first mapped one to a mark.

    emoji.js gives color "muted" when no emoji maps. Here color is "" then,
    so that render.py can go on to the default color (DESIGN.md 7.2 step 7).
    """
    src = "" if text is None else str(text)
    mark = ""
    color = ""
    out: list[str] = []
    last_kept = False
    for ch in src:
        cp = ord(ch)
        if is_emoji_code_point(cp):
            hit = EMOJI_LEADS.get(cp)
            if hit and not mark:
                mark, color = hit
            if cp in EMOJI_MAKERS and last_kept and out and not out[-1].isspace():
                out.pop()
            last_kept = False
            continue
        out.append(ch)
        last_kept = True
    state = _SPACES.sub(" ", "".join(out)).strip()
    return EmojiSplit(state, mark, color)
