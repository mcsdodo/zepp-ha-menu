"""The HA steps of dev/setup.sh, on the LOCAL test HA only (127.0.0.1:$HA_MENU_PORT, default 8123).

    python ha_setup.py onboard        make the owner admin / admin-test-pass (the user step of the onboarding)
    python ha_setup.py guard          stop when the HA on the port does not use $HA_MENU_DEV/hass-config
    python ha_setup.py owner          exit 0 if the test HA has an owner, else 3
    python ha_setup.py owner-repair   make the user admin the owner, in .storage/auth (the HA must be stopped)
    python ha_setup.py entry          add the ha_menu config entry: start the config flow, submit its empty form,
                                      wait until HA writes the entry to .storage/core.config_entries
    python ha_setup.py info           wait until GET /api/ha_menu/info answers 200
    python ha_setup.py demo           wait until the demo entity sensor.outside_temperature is there

Run it with the venv python ($HA_MENU_DEV/venv/bin/python). All steps except onboard use the
admin token in $HA_MENU_DEV/test-token (dev/test_token.py). The token is never printed.

"Make a watch token" of the panel needs an HA owner (DESIGN.md 9.3). The onboarding makes
the first user the owner. A user that a script or a first login makes is not the owner.
"""
import asyncio
import json
import os
import sys
import time
import urllib.error
import urllib.request

PORT = os.environ.get("HA_MENU_PORT") or "8123"
BASE = "http://127.0.0.1:" + PORT
DEV = os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu")
CONFIG = os.path.join(DEV, "hass-config")
USER, PASSWORD = "admin", "admin-test-pass"


def http(path, body=None, auth=True):
    """(status, JSON answer or None)."""
    headers = {"Content-Type": "application/json"}
    if auth:
        with open(os.path.join(DEV, "test-token"), encoding="utf-8") as fh:
            headers["Authorization"] = "Bearer " + fh.read().strip()
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data, headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw, status = r.read(), r.status
    except urllib.error.HTTPError as e:
        raw, status = e.read(), e.code
    try:
        return status, json.loads(raw or b"null")
    except ValueError:
        return status, None


def onboard():
    with open(os.path.join(CONFIG, ".storage", "onboarding"), encoding="utf-8") as fh:
        if "user" in json.load(fh)["data"]["done"]:
            print("   onboarding: the user step is done")
            return
    # The onboarding view comes a little after the first answer of the API.
    for _ in range(30):
        status, steps = http("/api/onboarding", auth=False)
        if status == 200 and isinstance(steps, list):
            break
        time.sleep(2)
    else:
        sys.exit("onboarding: GET /api/onboarding answered HTTP %s" % status)
    user = next((s for s in steps if s.get("step") == "user"), None)
    if user is None or user.get("done"):
        print("   onboarding: the user step is done")
        return
    status, ans = http("/api/onboarding/users", {
        "client_id": BASE + "/", "name": "Admin", "username": USER, "password": PASSWORD, "language": "en"},
        auth=False)
    if status != 200 or not isinstance(ans, dict) or "auth_code" not in ans:
        sys.exit("onboarding: the user step failed: HTTP %s %s" % (status, json.dumps(ans)[:200]))
    print("   onboarding: made the owner %s" % USER)


def guard():
    try:
        status, cfg = http("/api/config")
    except (urllib.error.URLError, OSError) as e:
        sys.exit("stop: GET %s/api/config: %s. Is HA_MENU_PORT the port of the test HA of %s?" % (BASE, e, DEV))
    if status != 200 or not isinstance(cfg, dict):
        sys.exit("stop: GET %s/api/config answered HTTP %s. Is HA_MENU_PORT the port of the test HA of %s?"
                 % (BASE, status, DEV))
    if os.path.realpath(cfg.get("config_dir", "")) != os.path.realpath(CONFIG):
        sys.exit("stop: the HA on %s uses %s, not %s" % (BASE, cfg.get("config_dir"), CONFIG))


async def _users():
    import aiohttp  # in the venv of dev/setup.sh

    with open(os.path.join(DEV, "test-token"), encoding="utf-8") as fh:
        token = fh.read().strip()
    async with aiohttp.ClientSession() as s:
        async with s.ws_connect(BASE + "/api/websocket") as ws:
            await ws.receive_json()
            await ws.send_json({"type": "auth", "access_token": token})
            if (await ws.receive_json()).get("type") != "auth_ok":
                sys.exit("websocket auth failed")
            await ws.send_json({"id": 1, "type": "config/auth/list"})
            ans = await ws.receive_json()
    if not ans.get("success"):
        sys.exit("config/auth/list failed: " + json.dumps(ans.get("error"))[:200])
    return ans["result"]


def owner():
    owners = [u.get("username") or u.get("name") for u in asyncio.run(_users()) if u.get("is_owner")]
    if owners:
        print("   owner: %s" % ", ".join(owners))
        return 0
    print("   no owner on the test HA")
    return 3


def owner_repair():
    path = os.path.join(CONFIG, ".storage", "auth")
    with open(path, encoding="utf-8") as fh:
        store = json.load(fh)
    data = store["data"]
    if any(u.get("is_owner") for u in data["users"]):
        print("   owner: already set")
        return
    ids = [c["user_id"] for c in data["credentials"]
           if c.get("auth_provider_type") == "homeassistant" and (c.get("data") or {}).get("username") == USER]
    users = [u for u in data["users"] if u["id"] in ids]
    if len(users) != 1:
        sys.exit("owner-repair: %d users with the login %r in %s" % (len(users), USER, path))
    users[0]["is_owner"] = True
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(store, fh, indent=2)
    os.replace(tmp, path)
    print("   owner: set on the user %s" % USER)


def entry():
    status, entries = http("/api/config/config_entries/entry")
    if status != 200:
        sys.exit("GET config entries: HTTP %s" % status)
    if any(e.get("domain") == "ha_menu" for e in entries):
        print("   ha_menu entry: present")
        return
    flow = None
    status, ans = http("/api/config/config_entries/flow", {"handler": "ha_menu"})
    if status == 200 and isinstance(ans, dict) and ans.get("type") == "form":
        flow = ans["flow_id"]
    else:
        # A flow that an older run left open: submit that one.
        _, progress = http("/api/config/config_entries/flow")
        open_flows = [f["flow_id"] for f in progress or [] if f.get("handler") == "ha_menu"]
        if not open_flows:
            sys.exit("ha_menu config flow: HTTP %s %s" % (status, json.dumps(ans)[:200]))
        flow = open_flows[0]
    status, ans = http("/api/config/config_entries/flow/" + flow, {})
    if status != 200 or not isinstance(ans, dict) or ans.get("type") != "create_entry":
        sys.exit("ha_menu config flow, submit: HTTP %s %s" % (status, json.dumps(ans)[:200]))
    print("   ha_menu entry: added")
    # HA writes .storage/core.config_entries some seconds later. dev/check_setup.py reads that file.
    path = os.path.join(CONFIG, ".storage", "core.config_entries")
    for _ in range(30):
        try:
            with open(path, encoding="utf-8") as fh:
                if any(e.get("domain") == "ha_menu" for e in json.load(fh)["data"]["entries"]):
                    return
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(1)
    sys.exit("ha_menu entry: HA did not write it to %s in 30 s" % path)


def info():
    status = None
    for _ in range(45):
        status, _ = http("/api/ha_menu/info")
        if status == 200:
            break
        time.sleep(2)
    print("   GET /api/ha_menu/info: HTTP %s" % status)
    if status != 200:
        sys.exit("ha_menu did not answer; see %s" % os.path.join(DEV, "hass.log"))


def demo():
    """The e2e checks and the manual pictures use the demo entities. The demo integration fails
    when a module of a demo platform is missing (for example turbojpeg of the camera)."""
    status, state = None, None
    for _ in range(30):
        status, ans = http("/api/states/sensor.outside_temperature")
        # An entity of the registry whose integration did not load has the state "unavailable".
        state = ans.get("state") if status == 200 and isinstance(ans, dict) else None
        if state not in (None, "unavailable"):
            break
        time.sleep(2)
    print("   GET /api/states/sensor.outside_temperature: HTTP %s, state %s" % (status, state))
    if state in (None, "unavailable"):
        sys.exit("the demo integration did not load (no demo entities). Read the lines 'Error setting up entry Demo'"
                 " and 'No module named' in %s, then run dev/setup.sh again"
                 % os.path.join(CONFIG, "home-assistant.log"))


if __name__ == "__main__":
    steps = {"onboard": onboard, "guard": guard, "owner": owner, "owner-repair": owner_repair,
             "entry": entry, "info": info, "demo": demo}
    if len(sys.argv) != 2 or sys.argv[1] not in steps:
        sys.exit(__doc__)
    sys.exit(steps[sys.argv[1]]() or 0)
