"""Log in to the LOCAL test HA (127.0.0.1:$HA_MENU_PORT, default 8123) in a Playwright page.

Each test HA of dev/setup.sh has the same login admin / admin-test-pass. So the login alone
does not show which test HA answers on the port: with a missing HA_MENU_PORT, a script would
change the test HA of another state folder. tokens() first runs guard(): it stops when the HA
on the port does not use $HA_MENU_DEV/hass-config."""
import json, os, sys, time, urllib.error, urllib.request, urllib.parse

BASE = "http://127.0.0.1:%s" % (os.environ.get("HA_MENU_PORT") or "8123")
CLIENT = BASE + "/"
DEV = os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu")


def guard():
    """Stop unless the HA on BASE is the test HA of DEV. The admin token of DEV works only on
    its own test HA; then /api/config gives the config folder of that HA."""
    want = os.path.realpath(os.path.join(DEV, "hass-config"))
    try:
        with open(os.path.join(DEV, "test-token"), encoding="utf-8") as fh:
            token = fh.read().strip()
    except OSError as e:
        sys.exit("stop: no admin token of the test HA (%s). Run dev/setup.sh." % e)
    req = urllib.request.Request(BASE + "/api/config", headers={"Authorization": "Bearer " + token})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            cfg = json.loads(r.read())
    except (urllib.error.URLError, OSError, ValueError) as e:
        sys.exit("stop: GET %s/api/config: %s. Is %s the port of the test HA of %s? Set HA_MENU_PORT."
                 % (BASE, e, BASE.rsplit(":", 1)[1], DEV))
    got = cfg.get("config_dir") if isinstance(cfg, dict) else None
    if not got or os.path.realpath(got) != want:
        sys.exit("stop: the HA on %s uses %s, not %s. Set HA_MENU_PORT to the port of that test HA."
                 % (BASE, got, want))


def _post(url, data, form=False):
    if form:
        body = urllib.parse.urlencode(data).encode()
        req = urllib.request.Request(url, body, {"Content-Type": "application/x-www-form-urlencoded"})
    else:
        req = urllib.request.Request(url, json.dumps(data).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def tokens(user="admin", password="admin-test-pass"):
    guard()
    flow = _post(BASE + "/auth/login_flow", {"client_id": CLIENT, "handler": ["homeassistant", None], "redirect_uri": CLIENT})
    res = _post(BASE + "/auth/login_flow/" + flow["flow_id"], {"client_id": CLIENT, "username": user, "password": password})
    tok = _post(BASE + "/auth/token", {"grant_type": "authorization_code", "code": res["result"], "client_id": CLIENT}, form=True)
    return {
        "access_token": tok["access_token"], "token_type": "Bearer", "expires_in": tok["expires_in"],
        "refresh_token": tok["refresh_token"], "hassUrl": BASE, "clientId": CLIENT,
        "expires": int(time.time() * 1000) + tok["expires_in"] * 1000,
    }


def login(context, dark=None):
    t = tokens()
    script = "localStorage.setItem('hassTokens', %s);" % json.dumps(json.dumps(t))
    if dark is not None:
        script += "localStorage.setItem('selectedTheme', %s);" % json.dumps(json.dumps({"theme": "default", "dark": dark}))
    context.add_init_script(script)
    return t
