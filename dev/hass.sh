#!/usr/bin/env bash
# Start, stop or restart the LOCAL test HA (127.0.0.1:$HA_MENU_PORT). Never the live HA.
# Usage: hass.sh start|stop|restart|status
#
#   HA_MENU_DEV   the state folder, default ~/.cache/zepp-ha-menu
#   HA_MENU_PORT  the port of this test HA, default 8123. Another port lets a
#                 second test HA (with another HA_MENU_DEV) run next to the first one.
#
# The port is not in configuration.yaml: HA 2026.11 reverts an http: block that
# nobody confirms within 5 min. HA keeps the port in .storage/http. A new config
# folder takes it from SETUP_PORT at its first start; http_port.py changes it later.
set -u
D=${HA_MENU_DEV:-$HOME/.cache/zepp-ha-menu}
PORT=${HA_MENU_PORT:-8123}
PID=$D/hass.pid
DEV=$(cd "$(dirname "$0")" && pwd)
# The pid file can be stale: after a reboot or a crash, its pid can be another process.
# A pid counts only when its command line has "-c $D/hass-config" (see start below).
ours() { case " $(ps -ww -o args= -p "$1" 2>/dev/null) " in *" -c $D/hass-config "*) return 0 ;; esac; return 1; }
running() { [ -f "$PID" ] && ours "$(cat "$PID")"; }
port_used() { (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; }
stop() {
  if running; then
    kill "$(cat "$PID")"
    for _ in $(seq 1 30); do kill -0 "$(cat "$PID")" 2>/dev/null || break; sleep 1; done
  fi
  rm -f "$PID"
}
start() {
  if running; then echo "test HA already running (pid $(cat "$PID"))"; return 0; fi
  # Another server on the port: the scripts would talk to it, not to this test HA.
  if port_used; then
    echo "port $PORT is in use by another server (another test HA?). Stop it, or set HA_MENU_PORT to a free port."
    return 1
  fi
  "$D/venv/bin/python" "$DEV/http_port.py" "$D/hass-config" "$PORT" || return 1
  SETUP_PORT=$PORT "$D/venv/bin/hass" -c "$D/hass-config" > "$D/hass.log" 2>&1 &
  echo $! > "$PID"
  for i in $(seq 1 90); do
    sleep 2
    if ! running; then echo "test HA stopped at start; see $D/hass.log"; rm -f "$PID"; return 1; fi
    c=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/" 2>/dev/null)
    if [ "$c" = "401" ]; then
      # The server on the port must be this process.
      if command -v ss >/dev/null && ! ss -ltnpH "sport = :$PORT" | grep -q "pid=$(cat "$PID"),"; then
        echo "port $PORT answers, but not from this test HA (pid $(cat "$PID")); see $D/hass.log"; return 1
      fi
      echo "test HA API up on 127.0.0.1:$PORT after $((i * 2)) s (pid $(cat "$PID")); integrations may still load"
      return 0
    fi
  done
  echo "test HA did not answer on port $PORT; see $D/hass.log"; return 1
}
case "${1:-status}" in
  start) start ;;
  stop) stop; echo stopped ;;
  restart) stop; start ;;
  status) if running; then echo "running (pid $(cat "$PID")), port $PORT"; else echo "not running"; fi ;;
  *) echo "usage: hass.sh start|stop|restart|status"; exit 2 ;;
esac
