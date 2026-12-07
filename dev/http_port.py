"""Set the port of the LOCAL test HA in its stored HTTP config. Run it only when that HA is stopped.

    python http_port.py CONFIG_DIR PORT

HA 2026.11 keeps the HTTP config in CONFIG_DIR/.storage/http, not in configuration.yaml.
An http: block in configuration.yaml becomes a "pending" config, and HA reverts it after
5 min when nobody confirms it. A new config folder has no .storage/http: HA takes the port
from the env variable SETUP_PORT (dev/hass.sh sets it) and stores it. This script changes
the stored port of a config folder that has one, so that HA_MENU_PORT always wins.

It changes nothing when the port is right. Only for the test HA, never for a live HA.
"""
import json
import os
import sys


def main(config_dir, port):
    path = os.path.join(config_dir, ".storage", "http")
    if not os.path.exists(path):
        return  # a new config folder: SETUP_PORT gives the port
    with open(path, encoding="utf-8") as fh:
        store = json.load(fh)
    data = store.get("data") or {}
    stable = data.get("stable")
    if store.get("version") != 3 or not isinstance(stable, dict) or "server_port" not in stable:
        sys.exit("%s: unknown format (version %r). Set the port of this test HA by hand, or delete the file."
                 % (path, store.get("version")))
    pending = data.get("pending")
    if stable["server_port"] == port and pending is None:
        return
    print("test HA port: %s -> %s in %s" % (stable["server_port"], port, path))
    stable["server_port"] = port
    if pending is not None:
        # An unconfirmed HTTP change would start as a trial and come back after 5 min.
        print("  dropped a pending HTTP config that nobody confirmed")
        data["pending"] = None
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(store, fh, indent=2)
    os.replace(tmp, path)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], int(sys.argv[2]))
