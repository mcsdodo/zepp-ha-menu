"""Get a long-lived access token from the LOCAL test HA (127.0.0.1:$HA_MENU_PORT, default 8123).

Logs in with the test user through the normal login flow, then asks the
websocket API for a long-lived token (a new name each time: HA refuses a
second token with the same name). Writes it to $HA_MENU_DEV/test-token (mode 600).
Only for the local test instance, never for the live HA.
"""
import asyncio
import json
import os
import sys
import time

import aiohttp

BASE = "http://127.0.0.1:%s" % (os.environ.get("HA_MENU_PORT") or "8123")
CLIENT = BASE + "/"
OUT = os.path.join(os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu"), "test-token")


async def main(user: str, password: str) -> None:
    async with aiohttp.ClientSession() as s:
        r = await s.post(BASE + "/auth/login_flow", json={
            "client_id": CLIENT, "handler": ["homeassistant", None], "redirect_uri": CLIENT})
        flow = await r.json()
        r = await s.post(BASE + "/auth/login_flow/" + flow["flow_id"], json={
            "client_id": CLIENT, "username": user, "password": password})
        res = await r.json()
        if res.get("type") != "create_entry":
            sys.exit("login failed: " + json.dumps(res))
        r = await s.post(BASE + "/auth/token", data={
            "grant_type": "authorization_code", "code": res["result"], "client_id": CLIENT})
        access = (await r.json())["access_token"]
        async with s.ws_connect(BASE + "/api/websocket") as ws:
            await ws.receive_json()
            await ws.send_json({"type": "auth", "access_token": access})
            ok = await ws.receive_json()
            if ok.get("type") != "auth_ok":
                sys.exit("ws auth failed: " + json.dumps(ok))
            await ws.send_json({"id": 1, "type": "auth/long_lived_access_token",
                                "client_name": "ha-menu-tests " + str(int(time.time())), "lifespan": 3650})
            ans = await ws.receive_json()
            if not ans.get("success"):
                sys.exit("token failed: " + json.dumps(ans))
            await ws.send_json({"id": 2, "type": "auth/current_user"})
            me = await ws.receive_json()
    fd = os.open(OUT, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(ans["result"])
    print("token written; user is_admin =", me["result"].get("is_admin"), "is_owner =", me["result"].get("is_owner"))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "admin", sys.argv[2] if len(sys.argv) > 2 else "admin-test-pass"))
