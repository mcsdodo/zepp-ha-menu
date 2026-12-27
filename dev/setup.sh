#!/usr/bin/env bash
# Build the HA Menu development environment from zero, on this machine.
# Idempotent: run it again to repair or update. Never touches the live HA.
#
# State (venv, test HA config and data, tokens, logs, screenshots) goes to
# $HA_MENU_DEV, default ~/.cache/zepp-ha-menu. Only code is in the repo.
#
#   HA_VERSION    the HA version of the test HA. Default below: the tested HA
#                 version (an HA host has it in /config/.HA_VERSION).
#   HA_MENU_PORT  the port of the test HA, default 8123. Another port lets a
#                 second test HA (with another HA_MENU_DEV) run next to the first one.
#   HA_MENU_MIN_FREE_GB  the free disk (GB) that a first setup needs in the state
#                 folder, default 3. A setup with no HA in the venv yet stops below it. 0: no check.
#
# Steps:
#   1. uv and a Python that the HA version needs (HA 2026.11 needs >= 3.14.2)
#   2. the venv: pytest-homeassistant==$HA_VERSION (it pins homeassistant),
#      the frontend, numpy (the demo camera), playwright (uses /usr/bin/google-chrome),
#      and the requirements of the HA camera integration (PyTurboJPEG, the demo camera)
#   3. the test HA config: dev/hass-config/configuration.yaml, ha_menu linked
#      from this repository, the onboarding done except its user step
#   4. start the test HA on 127.0.0.1:$HA_MENU_PORT, make the owner admin /
#      admin-test-pass, get the admin token, add the ha_menu config entry,
#      wait for ha_menu and for the demo entities
#   5. node packages of the watch app (watch-app/app), with npm ci
set -euo pipefail
HA_VERSION=${HA_VERSION:-2026.11.2}
PY=${PY:-3.14}
STATE=${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}
PORT=${HA_MENU_PORT:-8123}
DEV=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$DEV/.." && pwd)
case "$STATE" in
  /absolute/path/*) echo "HA_MENU_DEV has the value of .claude/settings.local.json.example: put your own path there"; exit 1 ;;
esac
export HA_MENU_DEV=$STATE HA_MENU_PORT=$PORT
mkdir -p "$STATE"

# A first setup uses about 2 GB: the venv about 1.2 GB, the uv cache and Python about
# 0.6 GB, the test HA data. On a full disk uv stops in the middle with "No space left
# on device". A repair run (the venv has HA) needs much less, so it is not checked. A venv
# of a setup that stopped in the middle has no HA: the check applies again.
MIN_GB=${HA_MENU_MIN_FREE_GB:-3}
case "$MIN_GB" in ''|*[!0-9]*) echo "HA_MENU_MIN_FREE_GB must be a whole number of GB (0: no check)"; exit 1 ;; esac
if [ "$MIN_GB" -gt 0 ] && ! "$STATE/venv/bin/python" -c 'import homeassistant' 2>/dev/null; then
  FREE_KB=$(df -Pk "$STATE" | awk 'NR == 2 { print $4 }')
  if [ "$FREE_KB" -lt $((MIN_GB * 1024 * 1024)) ]; then
    echo "Stop: the disk of $STATE has $((FREE_KB / 1024)) MB free. A first setup needs about $MIN_GB GB."
    echo "Free disk space, or set HA_MENU_DEV to a folder on another disk. If the uv cache on this disk has"
    echo "the packages (an earlier setup on this machine), uv links them and needs less: HA_MENU_MIN_FREE_GB=0."
    exit 1
  fi
fi

echo "== 1. uv and Python $PY"
if ! command -v uv >/dev/null; then
  pip install -q uv || { echo "Install uv first: https://docs.astral.sh/uv/getting-started/installation/"; exit 1; }
fi
uv python install "$PY" >/dev/null

echo "== 2. venv with pytest-homeassistant==$HA_VERSION"
[ -x "$STATE/venv/bin/python" ] || uv venv -q --python "$PY" "$STATE/venv"
VIRTUAL_ENV="$STATE/venv" uv pip install -q "pytest-homeassistant[bluetooth]==$HA_VERSION" home-assistant-frontend numpy playwright
"$STATE/venv/bin/python" -c "import homeassistant.const as c; print('   homeassistant', c.__version__)"
PYV=$STATE/venv/bin/python
# The demo camera imports turbojpeg when the demo integration loads. HA installs the camera
# requirements itself when it starts, and can be too late: then the demo integration fails
# and the demo entities of the e2e checks are missing. Install them now, at the version of
# this HA. HA logs "Error loading libturbojpeg" when the OS library is not there: that only
# makes camera snapshots slower, the test HA needs no OS package.
CAMERA_REQ=$("$PYV" -c 'import json, os, homeassistant as h; print(" ".join(json.load(open(os.path.join(os.path.dirname(h.__file__), "components", "camera", "manifest.json")))["requirements"]))')
VIRTUAL_ENV="$STATE/venv" uv pip install -q $CAMERA_REQ
echo "   camera requirements: $CAMERA_REQ"

echo "== 3. test HA config in $STATE/hass-config"
C=$STATE/hass-config
mkdir -p "$C/.storage" "$C/custom_components"
cp "$DEV/hass-config/configuration.yaml" "$C/configuration.yaml"
# A new config folder: all onboarding steps done except "user". Step 4 does the user
# step through the onboarding API, so that the user admin is the owner of the test HA.
[ -f "$C/.storage/onboarding" ] || printf '%s\n' '{"version":4,"minor_version":1,"key":"onboarding","data":{"done":["core_config","analytics","integration"]}}' > "$C/.storage/onboarding"
# A config folder of an older setup.sh: the user step is done, and the user admin
# comes from the auth script (step 4 then makes it the owner).
if grep -q '"user"' "$C/.storage/onboarding" && ! grep -q '"username": "admin"' "$C/.storage/auth_provider.homeassistant" 2>/dev/null; then
  "$STATE/venv/bin/hass" --script auth -c "$C" add admin admin-test-pass
fi
ln -sfn "$REPO/custom_components/ha_menu" "$C/custom_components/ha_menu"

echo "== 4. start the test HA on port $PORT, owner, admin token, ha_menu entry"
"$DEV/hass.sh" restart
"$PYV" "$DEV/ha_setup.py" onboard
if [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $(cat "$STATE/test-token" 2>/dev/null)" "http://127.0.0.1:$PORT/api/")" != "200" ]; then
  "$PYV" "$DEV/test_token.py"
else
  echo "   admin token in $STATE/test-token still works"
fi
"$PYV" "$DEV/ha_setup.py" guard
if ! "$PYV" "$DEV/ha_setup.py" owner; then
  "$DEV/hass.sh" stop
  "$PYV" "$DEV/ha_setup.py" owner-repair
  "$DEV/hass.sh" start
  "$PYV" "$DEV/ha_setup.py" owner
fi
"$PYV" "$DEV/ha_setup.py" entry
# HA answers its API before the integrations are set up: a 404 until ha_menu is up.
"$PYV" "$DEV/ha_setup.py" info
"$PYV" "$DEV/ha_setup.py" demo

echo "== 5. node packages of the watch app"
cd "$REPO/watch-app/app"
if npm ls --depth=0 >/dev/null 2>&1; then
  echo "   node_modules match package.json"
else
  npm ci --no-audit --no-fund >/dev/null
  echo "   npm ci done"
fi

echo "Ready: the test HA runs on 127.0.0.1:$PORT. Check: python3 -I dev/check_setup.py"
