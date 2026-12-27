"""watch-app/tools/store_kit.py: the files and the checks for the Zepp store form (watch-app/store/README.md)."""

from __future__ import annotations

import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile

from PIL import Image
import pytest

from custom_components.ha_menu.const import WATCHES_MAX_AGE_S

REPO = Path(__file__).resolve().parent.parent
STORE = REPO / "watch-app" / "store"
APP = json.loads((REPO / "watch-app" / "app" / "app.json").read_text(encoding="utf-8"))
LANGUAGES = ("en-US", "sk-SK")


def _kit(*args: str) -> subprocess.CompletedProcess[str]:
    tool = REPO / "watch-app" / "tools" / "store_kit.py"
    return subprocess.run([sys.executable, "-I", str(tool), *args], capture_output=True, text=True, check=False)


def _package(path: Path, code: int, sources: list[int]) -> Path:
    """The parts of a .zab that the tool reads: manifest.json of `zeus build`."""
    zpk = {"version": {"code": code, "name": APP["app"]["version"]["name"]}, "platforms": [{"deviceSource": s} for s in sources]}
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("manifest.json", json.dumps({"configVersion": "v3", "zpks": [zpk]}))
    return path


def test_the_privacy_statement_names_the_api_version_and_the_age_of_a_record() -> None:
    text = (REPO / "docs" / "privacy.md").read_text(encoding="utf-8")
    assert "API version" in text
    assert f"{WATCHES_MAX_AGE_S // 86400} days" in text


def test_the_kit_has_each_file_of_the_form_in_its_format(tmp_path: Path) -> None:
    old = tmp_path / "screenshots" / "8-old.png"
    old.parent.mkdir()
    old.write_bytes(b"a picture of an older run")
    r = _kit("--out", str(tmp_path))
    assert r.returncode == 0, r.stderr
    icon = Image.open(tmp_path / "icon-240.png")
    shots = sorted((tmp_path / "screenshots").glob("*.png"))
    assert old not in shots
    assert icon.size == (240, 240)
    assert len(shots) >= 3
    for im in [icon, *(Image.open(p) for p in shots)]:
        assert im.format == "PNG" and im.mode == "RGBA"
        w, h = im.size
        corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
        assert [im.getpixel(c)[3] for c in corners] == [0, 0, 0, 0]
        assert im.getchannel("A").getbbox() == (0, 0, w, h), "no margin around the circle"
    assert {Image.open(p).size for p in shots} == {(360, 360)}
    for lang in LANGUAGES:
        for part in ("name", "profile", "details", "whats-new"):
            assert (tmp_path / lang / f"{part}.txt").read_text(encoding="utf-8").strip()
    privacy = (tmp_path / "privacy.txt").read_text(encoding="utf-8")
    assert "#" not in privacy and "90 days" in privacy


def test_the_page_has_each_text_and_each_picture_of_the_kit(tmp_path: Path) -> None:
    """index.html has a Copy button for each text, so the maintainer opens no other file."""
    assert _kit("--out", str(tmp_path)).returncode == 0
    page = (tmp_path / "index.html").read_text(encoding="utf-8")
    texts = sorted(tmp_path.rglob("*.txt"))
    assert len(texts) == 2 * 4 + 3
    for path in texts:
        assert f"<pre>{html.escape(path.read_text(encoding='utf-8').strip())}</pre>" in page, path.name
    assert page.count('class="copy"') == len(texts)
    for path in tmp_path.rglob("*.png"):
        assert f'src="{path.relative_to(tmp_path).as_posix()}"' in page
    assert APP["app"]["version"]["name"] in page and not re.search(r"@[A-Z]+@", page)


def test_the_page_of_all_releases_keeps_the_older_ones(tmp_path: Path) -> None:
    """--page adds the release of app.json. Each folder X.Y.Z is a tab, the newest first."""
    version = APP["app"]["version"]["name"]
    assert _kit("--out", str(tmp_path / "0.9.0")).returncode == 0
    (tmp_path / "0.9.0" / "en-US" / "whats-new.txt").write_text("The text of 0.9.0.\n", encoding="utf-8")
    (tmp_path / "0.9.0" / "review-notes.txt").unlink()
    shutil.copytree(tmp_path / "0.9.0", tmp_path / "0.10.0")
    r = _kit("--page", str(tmp_path))
    assert r.returncode == 0, r.stderr
    page = (tmp_path / "index.html").read_text(encoding="utf-8")
    assert re.findall(r'role="tab" [^>]*>([^<]+)<', page) == [version, "0.10.0", "0.9.0"]
    assert re.findall(r'role="tabpanel" id="([^"]+)"[^>]*?( hidden)?>', page) == [
        (f"v{version.replace('.', '-')}", ""), ("v0-10-0", " hidden"), ("v0-9-0", " hidden")]
    assert page.count("The text of 0.9.0.") == 2
    for src in re.findall(r'<img src="([^"]+)"', page):
        assert (tmp_path / src).is_file(), src
    assert page.count('class="save"') == page.count("<img ")


def test_the_text_of_an_older_version_is_refused(tmp_path: Path) -> None:
    """Each store version needs its own "New in X.Y.Z"."""
    app = tmp_path / "watch-app"
    shutil.copytree(STORE, app / "store")
    (app / "tools").mkdir()
    (app / "app").mkdir()
    tool = shutil.copy(REPO / "watch-app" / "tools" / "store_kit.py", app / "tools")
    newer = json.loads(json.dumps(APP))
    newer["app"]["version"]["name"] = "99.0.0"
    (app / "app" / "app.json").write_text(json.dumps(newer), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", tool, "--out", str(tmp_path / "kit")], capture_output=True, text=True, check=False)
    assert r.returncode == 1 and "Write what is new in 99.0.0" in r.stderr
    assert not (tmp_path / "kit").exists()


def test_the_review_notes_name_each_permission_and_the_demo() -> None:
    text = (STORE / "review-notes.md").read_text(encoding="utf-8")
    assert all(f"- {p}: " in text for p in APP["permissions"])
    assert "Try the demo" in text


@pytest.mark.parametrize("lang", LANGUAGES)
def test_the_text_gives_the_way_to_install_that_the_manual_gives(lang: str) -> None:
    text = (STORE / f"{lang}.md").read_text(encoding="utf-8")
    assert "Marketplace" in text
    assert text.count("github.com/") == 1, "only the support link, no custom repository: HA Menu is in the catalog"
    assert f"## App name\n\n{APP['i18n'][lang]['appName']}\n" in text


def test_a_change_in_one_language_only_is_refused(tmp_path: Path) -> None:
    app = tmp_path / "watch-app"
    shutil.copytree(STORE, app / "store")
    (app / "tools").mkdir()
    tool = shutil.copy(REPO / "watch-app" / "tools" / "store_kit.py", app / "tools")
    text = app / "store" / "sk-SK.md"
    text.write_text(text.read_text(encoding="utf-8") + "\nEšte jeden riadok.\n", encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", tool, "--out", str(tmp_path / "kit")], capture_output=True, text=True, check=False)
    assert r.returncode == 1 and 'do not have the same lines in "whats-new"' in r.stderr
    assert not (tmp_path / "kit").exists()


def test_a_text_over_the_limit_of_the_form_is_refused(tmp_path: Path) -> None:
    """The form of the Zepp Console cuts a longer text and shows no error."""
    app = tmp_path / "watch-app"
    shutil.copytree(STORE, app / "store")
    (app / "tools").mkdir()
    tool = shutil.copy(REPO / "watch-app" / "tools" / "store_kit.py", app / "tools")
    for lang in LANGUAGES:
        text = app / "store" / f"{lang}.md"
        text.write_text(text.read_text(encoding="utf-8").rstrip() + "x" * 200 + "\n", encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", tool, "--out", str(tmp_path / "kit")], capture_output=True, text=True, check=False)
    assert r.returncode == 1 and "the Zepp form takes 200" in r.stderr
    assert not (tmp_path / "kit").exists()


def test_the_permissions_are_those_of_the_app() -> None:
    text = (STORE / "README.md").read_text(encoding="utf-8")
    row = next(line for line in text.splitlines() if line.startswith("| Calling permissions"))
    assert all(f"`{p}`" in row for p in APP["permissions"])
    assert row.count("`") == 2 * len(APP["permissions"])


def test_a_package_of_another_version_or_with_other_watches_is_refused(tmp_path: Path) -> None:
    code = APP["app"]["version"]["code"]
    sources = [p["deviceSource"] for p in APP["targets"]["default.r"]["platforms"]]
    out = ["--out", str(tmp_path / "kit")]
    good = _kit(*out, "--package", str(_package(tmp_path / "good.zab", code, sources)))
    assert good.returncode == 0, good.stderr
    old = _kit(*out, "--package", str(_package(tmp_path / "old.zab", code - 1, sources)))
    assert old.returncode == 1 and "version" in old.stderr
    less = _kit(*out, "--package", str(_package(tmp_path / "less.zab", code, sources[1:])))
    assert less.returncode == 1 and "watches" in less.stderr
