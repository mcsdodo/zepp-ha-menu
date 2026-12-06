#!/usr/bin/env bash
# Build the HA Menu development environment from zero, on this machine.
# Idempotent: run it again to repair or update. Never touches the live HA.
#
# State (venv, test HA config and data, tokens, logs, screenshots) goes to
# $HA_MENU_DEV, default ~/.cache/ha-integration. Only code is in the repo.
#
#   HA_VERSION   the HA version of the test HA. Keep it the version of the live
#                HA (ssh root@<ha host> cat /config/.HA_VERSION). Default below.
#
# Steps:
#   1. uv and a Python that the HA version needs (HA 2026.11 needs >= 3.14.2)
#   2. the venv: pytest-homeassistant==$HA_VERSION (it pins homeassistant),
#      the frontend, numpy (the demo camera), playwright (uses /usr/bin/google-chrome)
#   3. the test HA config: dev/hass-config/configuration.yaml, onboarding done,
#      ha_menu linked from this repository, user admin / admin-test-pass
#   4. start the test HA on 127.0.0.1:8123, get the admin token, add the
#      ha_menu config entry
#   5. node packages of the watch app (ha-app/app)
set -euo pipefail
HA_VERSION=${HA_VERSION:-2026.11.2}
PY=${PY:-3.14}
STATE=${HA_MENU_DEV:-~/.cache/ha-integration}
DEV=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$DEV/../.." && pwd)
export HA_MENU_DEV=$STATE
mkdir -p "$STATE"

echo "== 1. uv and Python $PY"
command -v uv >/dev/null || pip install -q uv
uv python install "$PY" >/dev/null

echo "== 2. venv with pytest-homeassistant==$HA_VERSION"
[ -x "$STATE/venv/bin/python" ] || uv venv -q --python "$PY" "$STATE/venv"
VIRTUAL_ENV="$STATE/venv" uv pip install -q "pytest-homeassistant==$HA_VERSION" home-assistant-frontend numpy playwright
"$STATE/venv/bin/python" -c "import homeassistant.const as c; print('   homeassistant', c.__version__)"

echo "== 3. test HA config in $STATE/hass-config"
C=$STATE/hass-config
mkdir -p "$C/.storage" "$C/custom_components"
cp "$DEV/hass-config/configuration.yaml" "$C/configuration.yaml"
[ -f "$C/.storage/onboarding" ] || printf '%s\n' '{"version":4,"minor_version":1,"key":"onboarding","data":{"done":["user","core_config","analytics","integration"]}}' > "$C/.storage/onboarding"
ln -sfn "$REPO/ha-integration/custom_components/ha_menu" "$C/custom_components/ha_menu"
if ! grep -q '"username": "admin"' "$C/.storage/auth_provider.homeassistant" 2>/dev/null; then
  "$STATE/venv/bin/hass" --script auth -c "$C" add admin admin-test-pass
fi

echo "== 4. start the test HA, admin token, ha_menu entry"
"$DEV/hass.sh" restart
if [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $(cat "$STATE/test-token" 2>/dev/null)" http://127.0.0.1:8123/api/)" != "200" ]; then
  "$STATE/venv/bin/python" "$DEV/test_token.py"
else
  echo "   admin token in $STATE/test-token still works"
fi
T=$(cat "$STATE/test-token")
if ! curl -s -H "Authorization: Bearer $T" http://127.0.0.1:8123/api/config/config_entries/entry | grep -q '"domain":"ha_menu"'; then
  curl -s -X POST -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
    -d '{"handler":"ha_menu"}' http://127.0.0.1:8123/api/config/config_entries/flow | head -c 200; echo
fi
# HA answers its API before the integrations are set up: a 404 until ha_menu is up.
for _ in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $T" http://127.0.0.1:8123/api/ha_menu/info)
  [ "$code" = "200" ] && break; sleep 2
done
echo "   GET /api/ha_menu/info: HTTP $code"

echo "== 5. node packages of the watch app"
(cd "$REPO/ha-app/app" && npm install --no-audit --no-fund >/dev/null && echo "   npm install done")

echo "Ready. Tests: see ha-integration/dev/README.md"
