"""Small websocket client for the LOCAL test HA. Usage: ws.py '<json msg>' ..."""
import asyncio, json, os, sys, aiohttp
TOKEN = open(os.path.join(os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu"), "test-token")).read().strip()
async def main(msgs):
    async with aiohttp.ClientSession() as s:
        async with s.ws_connect("http://127.0.0.1:%s/api/websocket" % (os.environ.get("HA_MENU_PORT") or "8123")) as ws:
            await ws.receive_json(); await ws.send_json({"type": "auth", "access_token": TOKEN}); await ws.receive_json()
            for i, m in enumerate(msgs, 1):
                m = dict(m, id=i); await ws.send_json(m)
                while True:
                    r = await ws.receive_json()
                    if r.get("id") == i and r.get("type") == "result":
                        print(json.dumps(r, ensure_ascii=False)[:3000]); break
asyncio.run(main([json.loads(a) for a in sys.argv[1:]]))
