"""The CI workflows run the same commands and versions as a developer (dev/README.md, dev/setup.sh)."""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any

import pytest
import yaml

REPO = Path(__file__).resolve().parent.parent
WORKFLOWS = REPO / ".github" / "workflows"


def _read(path: str) -> str:
    return (REPO / path).read_text(encoding="utf-8")


def _workflow(name: str) -> dict[str, Any]:
    data = yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))
    data["on"] = data.pop(True)  # YAML 1.1 reads the key "on" as a boolean
    return data


def _runs(workflow: dict[str, Any], job: str) -> str:
    return "\n".join(s["run"] for s in workflow["jobs"][job]["steps"] if "run" in s)


def _setup_default(name: str) -> str:
    """The default of NAME=${NAME:-value} in dev/setup.sh."""
    match = re.search(rf"^{name}=\$\{{{name}:-([^}}]+)\}}$", _read("dev/setup.sh"), re.M)
    assert match, name
    return match[1]


def test_the_three_suites_run_on_a_push_and_a_pull_request() -> None:
    workflow = _workflow("tests.yaml")
    assert workflow["on"]["push"] == {"branches": ["main"]}
    assert "pull_request" in workflow["on"]
    assert "-m pytest -q -rs tests" in _runs(workflow, "backend")
    assert "node --test tests_js/*.test.mjs" in _runs(workflow, "panel")
    assert "npm test" in _runs(workflow, "watch-app")
    # A later push to main must not stop the run of an earlier commit.
    assert workflow["concurrency"]["group"].endswith("|| github.sha }}")


def test_the_versions_are_the_versions_of_the_dev_setup() -> None:
    env = _workflow("tests.yaml")["env"]
    assert env["HA_VERSION"] == _setup_default("HA_VERSION")
    assert re.fullmatch(re.escape(_setup_default("PY")) + r"\.\d+", env["PYTHON_VERSION"])
    assert all(re.fullmatch(r"\d+\.\d+\.\d+", v) for v in env.values()), env


def test_the_run_on_the_next_ha_is_a_workflow_of_its_own() -> None:
    """A failure there must not turn a pull request or the badge of validate.yaml red."""
    workflow = _workflow("ha-next.yaml")
    assert set(workflow["on"]) == {"schedule", "workflow_dispatch"}
    runs = _runs(workflow, "backend")
    assert "--prerelease-package homeassistant=allow" in runs
    assert "--prerelease-package pytest-homeassistant=allow" in runs
    assert "installed != newest" in runs, "an old HA must not give a green run"
    assert "-m pytest -q -rs tests" in runs


@pytest.mark.parametrize("name", ["tests.yaml", "ha-next.yaml"])
def test_a_job_has_only_read_access_and_a_time_limit(name: str) -> None:
    workflow = _workflow(name)
    assert workflow["permissions"] == {}
    for job in workflow["jobs"].values():
        assert job["permissions"] == {"contents": "read"}
        assert job["timeout-minutes"] <= 15


@pytest.mark.parametrize(
    "path",
    [
        "custom_components/ha_menu/manifest.json",
        "custom_components/ha_menu/const.py",
        "watch-app/app/app.json",
        "watch-app/app/shared/ctx.js",
    ],
)
def test_the_release_steps_name_each_file_with_a_version(path: str) -> None:
    steps = _read("dev/README.md").split("\n## Release\n", 1)[1]
    assert f"(../{path})" in steps


@pytest.mark.parametrize("name", ["tests.yaml", "ha-next.yaml"])
def test_the_requirements_of_the_demo_integration_are_installed(name: str) -> None:
    """tests/test_call.py loads the demo integration, and pytest does not install its requirements."""
    steps = [s for s in _workflow(name)["jobs"][next(iter(_workflow(name)["jobs"]))]["steps"] if "run" in s]
    run = next(s["run"] for s in steps if s.get("name") == "Install the requirements of the demo integration")
    assert '["demo"]' in run and "dependencies" in run


def test_the_store_package_is_attached_to_each_release() -> None:
    """The Zepp store has no upload API: CI makes the files, the maintainer uploads them."""
    workflow = _workflow("store.yaml")
    assert workflow["on"]["release"] == {"types": ["published"]}
    assert "workflow_dispatch" in workflow["on"]
    assert workflow["permissions"] == {}
    job = workflow["jobs"]["package"]
    assert job["permissions"] == {"contents": "write"}
    assert job["timeout-minutes"] <= 15
    runs = _runs(workflow, "package")
    assert "npx zeus build" in runs
    assert "watch-app/tools/store_kit.py" in runs and "--package" in runs
    assert "gh release upload" in runs
    # The tag reaches the shell only as an environment variable, never as ${{ }} in a run line.
    assert "${{" not in runs
    env = workflow["env"]
    assert env["NODE_VERSION"] == _workflow("tests.yaml")["env"]["NODE_VERSION"]
    assert env["PYTHON_VERSION"] == _workflow("tests.yaml")["env"]["PYTHON_VERSION"]


def test_the_release_steps_name_the_store_package() -> None:
    steps = _read("dev/README.md").split("\n## Release\n", 1)[1]
    assert "Store package" in steps
