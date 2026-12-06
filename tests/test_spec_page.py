"""watch-app/tools/spec_page.py --compare with a ref that is not there (a fresh clone has no local tag)."""

from __future__ import annotations

from pathlib import Path
import shutil
import subprocess

import pytest

REPO = Path(__file__).resolve().parent.parent
PYTHON = shutil.which("python3")


def _tool_python_ok() -> bool:
    if PYTHON is None:
        return False
    r = subprocess.run([PYTHON, "-I", "-c", "import markdown, fontTools"], capture_output=True, check=False)
    return r.returncode == 0


pytestmark = pytest.mark.skipif(not _tool_python_ok(), reason="python3 with markdown and fontTools is needed")


def _copy_app(tmp_path: Path) -> Path:
    """watch-app in a new git repository with no tags, as in a fresh clone."""
    dst = tmp_path / "repo"
    shutil.copytree(
        REPO / "watch-app", dst / "watch-app", ignore=shutil.ignore_patterns("node_modules", "dist", "__pycache__")
    )
    for args in (["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x"]):
        subprocess.run(["git", "-C", str(dst), *args], check=True, capture_output=True)
    return dst


@pytest.mark.parametrize(
    ("ref", "text"),
    [
        ("ha-app-approved", "the tag ha-app-approved does not exist"),
        ("no-such-ref", "--compare no-such-ref: no such commit"),
    ],
)
def test_missing_ref_gives_a_clear_message(tmp_path: Path, ref: str, text: str) -> None:
    dst = _copy_app(tmp_path)
    r = subprocess.run(
        [PYTHON, "-I", str(dst / "watch-app" / "tools" / "spec_page.py"), "--check", "--compare", ref],
        capture_output=True, text=True, check=False, cwd=dst,
    )
    assert r.returncode == 1
    assert text in r.stderr
    assert "Traceback" not in r.stderr
    if ref == "ha-app-approved":
        assert "git tag -a ha-app-approved" in r.stderr
    # Without --compare the page builds.
    r = subprocess.run(
        [PYTHON, "-I", str(dst / "watch-app" / "tools" / "spec_page.py"), "--check"],
        capture_output=True, text=True, check=False, cwd=dst,
    )
    assert r.returncode == 0, r.stderr
