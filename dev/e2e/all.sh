#!/usr/bin/env bash
# The whole e2e run on the LOCAL test HA: node harness, panel in Chrome, node
# harness again, then a scan of the HA log. Output: $HA_MENU_DEV/e2e-out/.
HERE=$(cd "$(dirname "$0")" && pwd)
STATE=${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}
export HA_MENU_DEV=$STATE
OUT=$STATE/e2e-out
mkdir -p "$OUT" && cd "$OUT" || exit 1
# Stop when the HA on the port is not the test HA of $STATE (for example a missing
# HA_MENU_PORT, and another test HA on 8123): the checks change the menu of that HA.
"$STATE/venv/bin/python" "$HERE/../ha_setup.py" guard || exit 1
# HA answers its API before the integrations load: wait for ha_menu (up to 60 s).
T=$(cat "$STATE/test-token")
up=
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $T" http://127.0.0.1:${HA_MENU_PORT:-8123}/api/ha_menu/info)" = "200" ] && up=1 && break
  sleep 2
done
[ -n "$up" ] || { echo "stop: GET /api/ha_menu/info did not answer 200 in 60 s; see $STATE/hass.log"; exit 1; }
node "$HERE/run.mjs" > run1.log 2>&1; r1=$?
"$STATE/venv/bin/python" "$HERE/panel.py" > panel.log 2>&1; r2=$?
node "$HERE/run.mjs" > run2.log 2>&1; r3=$?
grep -h '^FAIL' run1.log panel.log run2.log
echo "harness 1: $(tail -1 run1.log)"; echo "panel:     $(tail -1 panel.log)"; echo "harness 2: $(tail -1 run2.log)"
"$STATE/venv/bin/python" "$HERE/logscan.py" "$STATE/hass-config/home-assistant.log" > logscan.log 2>&1; r4=$?
echo "log scan:  $(head -1 logscan.log)"
exit $((r1 + r2 + r3 + r4))
