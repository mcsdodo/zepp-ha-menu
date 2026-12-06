#!/usr/bin/env bash
# Start, stop or restart the LOCAL test HA (127.0.0.1:8123). Never the live HA.
# Usage: hass.sh start|stop|restart|status
set -u
D=${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}
PID=$D/hass.pid
stop() {
  if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then
    kill "$(cat "$PID")"
    for _ in $(seq 1 30); do kill -0 "$(cat "$PID")" 2>/dev/null || break; sleep 1; done
  fi
  rm -f "$PID"
}
start() {
  "$D/venv/bin/hass" -c "$D/hass-config" > "$D/hass.log" 2>&1 &
  echo $! > "$PID"
  for i in $(seq 1 90); do
    sleep 2
    c=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8123/api/ 2>/dev/null)
    if [ "$c" = "401" ]; then echo "test HA API up after $((i * 2)) s (pid $(cat "$PID")); integrations may still load"; return 0; fi
  done
  echo "test HA did not answer; see $D/hass.log"; return 1
}
case "${1:-status}" in
  start) start ;;
  stop) stop; echo stopped ;;
  restart) stop; start ;;
  status) if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then echo "running (pid $(cat "$PID"))"; else echo "not running"; fi ;;
esac
