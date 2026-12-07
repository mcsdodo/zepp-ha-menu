"""Log in to the LOCAL test HA (127.0.0.1:$HA_MENU_PORT, default 8123) in a Playwright page."""
import json, os, time, urllib.request, urllib.parse

BASE = "http://127.0.0.1:%s" % (os.environ.get("HA_MENU_PORT") or "8123")
CLIENT = BASE + "/"


def _post(url, data, form=False):
    if form:
        body = urllib.parse.urlencode(data).encode()
        req = urllib.request.Request(url, body, {"Content-Type": "application/x-www-form-urlencoded"})
    else:
        req = urllib.request.Request(url, json.dumps(data).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def tokens(user="admin", password="admin-test-pass"):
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
