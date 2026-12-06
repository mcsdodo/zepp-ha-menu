"""Websocket helper for the HA Menu deploy on the LIVE HA. Admin commands only.

Env: HA_URL (https://<host>, the ha_url of the site main in HOME_CONFIG_REPO/scripts/ha_sites.py),
HA_TOKEN (an admin token; never printed).

Usage: venv/bin/python deploy_ws.py <step> [arg]
  import FILE - ha_menu/import of an HA Menu export file (ha-menu.json), no save; prints notes and items
  save FILE   - import FILE, then ha_menu/menu/save with the base_rev of menu/get
  users       - ha_menu/users/list
  allow IDS   - ha_menu/users/set_allowed with the given user ids (comma list)
The token comes from HA_TOKEN in the environment and is never printed.
"""
import asyncio
import json
import os
import sys

import aiohttp

URL = os.environ["HA_URL"].rstrip("/").replace("https://", "wss://").replace("http://", "ws://") + "/api/websocket"


async def main(step: str, arg: str | None) -> None:
    menu_file = None
    if step in ("import", "save"):
        if not arg:
            raise SystemExit(f"{step} needs FILE: an HA Menu export file (ha-menu.json)")
        with open(arg, encoding="utf-8") as f:
            menu_file = json.load(f)
    token = os.environ["HA_TOKEN"]
    async with aiohttp.ClientSession() as s, s.ws_connect(URL, heartbeat=30) as ws:
        await ws.receive_json()
        await ws.send_json({"type": "auth", "access_token": token})
        assert (await ws.receive_json())["type"] == "auth_ok"
        n = 0

        async def call(t: str, **kw):
            nonlocal n
            n += 1
            await ws.send_json({"id": n, "type": t, **kw})
            while True:
                m = await ws.receive_json()
                if m.get("id") == n and m.get("type") == "result":
                    if not m.get("success"):
                        raise SystemExit(f"{t} failed: {json.dumps(m.get('error'))}")
                    return m["result"]

        if step in ("import", "save"):
            data = menu_file
            imp = await call("ha_menu/import", data=data, format="auto")
            print("format:", imp["format"], "| notes:", json.dumps(imp["notes"], ensure_ascii=False))
            print("diff:", {k: len(v) for k, v in imp["diff"].items()})
            m = imp["menu"]
            print("title:", m["title"], "| card tiles:", m["card"]["tiles"])
            for it in m["items"]:
                print(" -", it["id"], it["type"], it["name"], it.get("icon"), "| tap:", json.dumps(it.get("tap"), ensure_ascii=False),
                      "| confirm:", it.get("confirm"), "| children:", len(it.get("items", [])))
            if step == "save":
                cur = await call("ha_menu/menu/get")
                res = await call("ha_menu/menu/save", menu=m, base_rev=cur["rev"])
                print("save:", json.dumps(res, ensure_ascii=False)[:600])
        elif step == "users":
            res = await call("ha_menu/users/list")
            for u in (res["users"] if isinstance(res, dict) else res):
                print(json.dumps(u, ensure_ascii=False))
        elif step == "allow":
            ids = [x for x in (arg or "").split(",") if x]
            print(json.dumps(await call("ha_menu/users/set_allowed", user_ids=ids), ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
