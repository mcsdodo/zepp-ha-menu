"""Write custom_components/ha_menu/frontend/icons.json (DESIGN.md 7.4).

The file is the list of the MDI names of the watch app font, from
ha-app/app/shared/mdi-glyphs.js. The backend and the panel read it.
Run it again after a new font build:

    python3 ha-integration/tools/make_icons_json.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
GLYPHS = ROOT.parent / "ha-app" / "app" / "shared" / "mdi-glyphs.js"
OUT = ROOT / "custom_components" / "ha_menu" / "frontend" / "icons.json"

# One entry of MDI_GLYPHS: 'name': 0xe000,
ENTRY = re.compile(r"^\s*'([a-z0-9-]+)'\s*:\s*0x[0-9a-fA-F]+\s*,?\s*$")


def read_names(path: Path) -> list[str]:
    """Return the names of MDI_GLYPHS, in file order, with no duplicate."""
    names: list[str] = []
    inside = False
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("export const MDI_GLYPHS"):
            inside = True
            continue
        if inside and line.startswith("}"):
            break
        if inside:
            match = ENTRY.match(line)
            if match and match.group(1) not in names:
                names.append(match.group(1))
    return names


def main() -> int:
    names = read_names(GLYPHS)
    if not names:
        print(f"no names found in {GLYPHS}", file=sys.stderr)
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(names, indent=0, ensure_ascii=True) + "\n", encoding="utf-8")
    print(f"{len(names)} names -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
