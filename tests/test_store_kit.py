"""The files and the texts for the Zepp store form."""

from __future__ import annotations

from pathlib import Path

from custom_components.ha_menu.const import WATCHES_MAX_AGE_S

REPO = Path(__file__).resolve().parent.parent


def test_the_privacy_statement_names_the_api_version_and_the_age_of_a_record() -> None:
    text = (REPO / "docs" / "privacy.md").read_text(encoding="utf-8")
    assert "API version" in text
    assert f"{WATCHES_MAX_AGE_S // 86400} days" in text
