"""Screenshots of the HA Menu panel and of its HA dialogs, for the user manual.

Runs on the LOCAL test HA (127.0.0.1:$HA_MENU_PORT, default 8123) of $HA_MENU_DEV, never on a
live HA. It stops when the HA on that port does not use $HA_MENU_DEV/hass-config.

Run from the repository root:
  "$HA_MENU_DEV/venv/bin/python" dev/docs/panel_shots.py [--write]

What it does:
  1. If the test HA has no HA Menu entry: a shot of the "Add integration"
     dialog of HA Menu, then it adds the entry.
  2. It saves the sample menu dev/docs/menu_docs.json (the sample home of the
     demo, with English names), and makes one watch record (a watch token and
     3 GET requests, as a watch would send them; the token is never printed).
  3. A shot of each panel tab, each item type, each editor block and each
     dialog. Each shot is of the panel element, not the full page, so the HA
     sidebar is not in it. The token in the token dialog is masked.

The test HA needs an owner: "Make a watch token" refuses to run on an HA with
no owner (DESIGN.md 9.3). dev/setup.sh makes the user admin the owner.

A run replaces the saved menu of that test HA with menu_docs.json, and makes a
new HA Menu token for its user "Watch" (the old token of that test HA stops).

No shot of the options form: the panel registers with config_panel_domain, so
the cog of the HA Menu entry opens the panel, and the Settings tab of the
panel has the same options.

Output: $HA_MENU_DEV/shots/docs/*.png (outside the repository). --write also
copies them to docs/images/. Look at each picture before a commit.
"""
import json
import os
import shutil
import sys
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pw"))
from halogin import login  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "http://127.0.0.1:%s" % (os.environ.get("HA_MENU_PORT") or "8123")
DEV = os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu")
OUT = os.path.join(DEV, "shots", "docs")
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
IMAGES = os.path.join(REPO, "docs", "images")
MENU = os.path.join(os.path.dirname(os.path.abspath(__file__)), "menu_docs.json")
ADMIN = open(os.path.join(DEV, "test-token")).read().strip()
P = "ha-menu-panel"
# The headers of a watch request (DESIGN.md 4.1): a T-Rex 3 Pro 48mm.
WATCH = {"X-HA-Menu-Api": "1", "X-HA-Menu-App": "1.0.0", "X-HA-Menu-Device": "10551552", "X-HA-Menu-Watch": "9f03a1c2"}
VIEW = {"width": 1440, "height": 1000}
FIND = """() => { const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.tagName === 'HA-MENU-PANEL') return el; if (el.shadowRoot) { const x = walk(el.shadowRoot); if (x) return x } } return null }; window.__p = walk(document); return !!window.__p }"""
# A second websocket in the page: "another window" (as dev/e2e/panel.py).
OTHER_WS = """async ([token, type, params]) => {
  const ws = new WebSocket(location.origin.replace('http', 'ws') + '/api/websocket')
  const res = await new Promise((resolve) => {
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data)
      if (m.type === 'auth_required') ws.send(JSON.stringify({type: 'auth', access_token: token}))
      else if (m.type === 'auth_ok') ws.send(JSON.stringify(Object.assign({id: 1, type}, params)))
      else if (m.id === 1) resolve(m) }
  })
  ws.close(); return res }"""


def http(path, token=ADMIN, method="GET", body=None, headers=None):
    h = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
    h.update(headers or {})
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data, h, method=method)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b"null")


def guard():
    cfg = http("/api/config")
    want = os.path.realpath(os.path.join(DEV, "hass-config"))
    if os.path.realpath(cfg.get("config_dir", "")) != want:
        sys.exit(f"stop: the HA on {BASE} uses {cfg.get('config_dir')}, not {want}")


def has_entry():
    return any(e.get("domain") == "ha_menu" for e in http("/api/config/config_entries/entry"))


written = []


def main():
    guard()
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = b.new_context(viewport=VIEW, device_scale_factor=1, locale="en-US")
        login(ctx)
        pg = ctx.new_page()
        sleep = lambda sec: pg.wait_for_timeout(int(sec * 1000))
        ev = lambda js, arg=None: pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)
        find = lambda: ev(FIND)

        def save(locator, name, view=False, **kw):
            # view=True: only the part of the element in the viewport.
            path = os.path.join(OUT, name + ".png")
            if view:
                bx = locator.bounding_box()
                vp = pg.viewport_size
                clip = {"x": bx["x"], "y": bx["y"], "width": min(bx["width"], vp["width"] - bx["x"]), "height": min(bx["height"], vp["height"] - bx["y"])}
                pg.screenshot(path=path, clip=clip, animations="disabled", **kw)
            else:
                locator.screenshot(path=path, animations="disabled", **kw)
            written.append(path)
            print("shot", name)

        # 1. The "Add integration" dialog, before the entry exists.
        if not has_entry():
            pg.goto(BASE + "/config/integrations/dashboard/add?domain=ha_menu")
            # HA asks "Do you want to set up HA Menu?" first.
            pg.locator("dialog-box").get_by_role("button", name="OK").click()
            pg.locator("dialog-data-entry-flow step-flow-form").wait_for(timeout=60000)
            sleep(2)
            save(pg.locator("dialog-data-entry-flow dialog[open]").first, "ha-add-integration")
            pg.locator("dialog-data-entry-flow").get_by_role("button", name="Submit").click()
            sleep(3)
            pg.keyboard.press("Escape")
            sleep(1)
        if not has_entry():
            sys.exit("stop: no HA Menu entry")

        # 2. The sample menu and one watch record.
        pg.goto(BASE + "/ha-menu")
        # A new entry has an empty menu: wait for the panel and its stored menu.
        pg.wait_for_function(FIND.replace("return !!window.__p", "return !!(window.__p && window.__p.store && window.__p.store.saved)"), timeout=60000)
        sleep(2)
        def ws(msg):
            r = ev("(m) => window.__p.hass.callWS(m).then((x) => ({ok: x}), (e) => ({err: e}))", msg)
            if "err" in r:
                sys.exit(f"stop: {msg['type']} failed: {json.dumps(r['err'])[:400]}")
            return r["ok"]
        menu = json.load(open(MENU, encoding="utf-8"))
        imp = ws({"type": "ha_menu/import", "data": menu, "format": "auto"})
        cur = ws({"type": "ha_menu/menu/get"})
        res = ws({"type": "ha_menu/menu/save", "menu": imp["menu"], "base_rev": cur["rev"]})
        print("menu saved:", res.get("ok"), "notes:", imp.get("notes"))
        tok = ws({"type": "ha_menu/token/create"})["token"]
        rev = http("/api/ha_menu/menu", tok, headers=WATCH)["rev"]
        http("/api/ha_menu/info", tok, headers=WATCH)
        http(f"/api/ha_menu/states?rev={rev}", tok, headers=WATCH)
        del tok
        pg.reload()
        pg.wait_for_selector(f"{P} .irow", timeout=60000)
        sleep(3)
        find()
        panel = pg.locator(P)

        def tall():
            # The page grows with the editor: make the viewport as high as the panel.
            hgt = ev("window.__p.shadowRoot.querySelector('.page').scrollHeight + 80")
            pg.set_viewport_size({"width": VIEW["width"], "height": min(max(hgt, VIEW["height"]), 4000)})
            sleep(0.6)

        def normal():
            pg.set_viewport_size(VIEW)
            sleep(0.4)

        def tab(name):
            pg.click(f"{P} .tab >> text={name}")
            sleep(1.8)

        def select(iid):
            pg.click(f'{P} .irow[data-id="{iid}"]', position={"x": 150, "y": 20})
            sleep(1.5)

        def dialog():
            return pg.locator(f"{P} dialog[open]").last

        def block(title):
            return pg.locator(f"{P} ha-menu-item-editor .block").filter(has=pg.locator("h3", has_text=title)).first

        # 3. The panel.
        tab("Menu")
        select("m2x1bb")
        save(panel, "panel-menu-tab", view=True)
        for iid, typ in [("q8w2cc", "action"), ("m2x1bb", "toggle"), ("s4t1dd", "info"), ("g5h7hh", "group"),
                         ("k3f9aa", "cover"), ("b8c2ee", "level"), ("x7y8ff", "select"), ("m5u5mm", "app")]:
            select(iid)
            tall()
            save(pg.locator(f"{P} .col-edit"), f"panel-item-{typ}")
            normal()
        select("m2x1bb")
        tall()
        save(block("State line"), "panel-state-table")
        save(block("Safety"), "panel-safety-when")
        save(block("More"), "panel-more")
        normal()
        select("s4t1dd")
        tall()
        sleep(2)
        save(block("State line"), "panel-template")
        normal()
        select("a9l1gg")
        tall()
        save(block("Safety"), "panel-safety-pin")
        normal()
        tall()
        save(pg.locator(f"{P} .col-list > :nth-child(2)"), "panel-chips")
        normal()

        # Test now: the select item, after "Run now" (the test HA only).
        select("x7y8ff")
        pg.locator(f"{P} ha-menu-item-editor >> text=Test now...").first.click()
        sleep(1)
        pg.locator(f"{P} >> text=Run now").first.click()
        sleep(2.5)
        save(dialog(), "panel-test-dialog")
        pg.locator(f'{P} .dlg-actions >> text="Close"').last.click()
        sleep(0.8)

        # Add from an area: a sample area with the device of the bed light.
        # A fresh demo HA already has the area "Living Room" (with no devices): use it.
        # HA refuses a second area whose name differs only in case or spaces.
        ar = next((a for a in ws({"type": "config/area_registry/list"})
                   if a["name"].casefold().replace(" ", "") == "livingroom"), None)
        made_area = ar is None
        if made_area:
            ar = ws({"type": "config/area_registry/create", "name": "Living room", "icon": "mdi:sofa"})
        ent = ws({"type": "config/entity_registry/get", "entity_id": "light.bed_light"})
        dev = next(d for d in ws({"type": "config/device_registry/list"}) if d["id"] == ent["device_id"])
        ws({"type": "config/device_registry/update", "device_id": ent["device_id"], "area_id": ar["area_id"]})
        try:
            pg.locator(f"{P} >> text=Add from an area").first.click()
            sleep(1.5)
            ev("""(id) => { const f = (r) => { for (const el of r.querySelectorAll('ha-selector')) { if (el.selector && el.selector.area) return el } for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) { const y = f(el.shadowRoot); if (y) return y } } return null }; const s = f(window.__p.shadowRoot); s.dispatchEvent(new CustomEvent('value-changed', {detail: {value: id}})) }""", ar["area_id"])
            sleep(2)
            save(dialog(), "panel-area-dialog")
            pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
            sleep(1)
        finally:
            ws({"type": "config/device_registry/update", "device_id": ent["device_id"], "area_id": dev.get("area_id")})
            if made_area:
                ws({"type": "config/area_registry/delete", "area_id": ar["area_id"]})

        # Import: an export file of the saved menu with one item renamed.
        exp = ws({"type": "ha_menu/export"})["data"]
        exp["menu"]["items"][0]["name"] = "Garage door"
        imp_file = os.path.join(OUT, "import.json")
        with open(imp_file, "w", encoding="utf-8") as f:
            json.dump(exp, f, ensure_ascii=False)
        with pg.expect_file_chooser() as fc:
            pg.locator(f"{P} header >> text=Import file").first.click()
        fc.value.set_files(imp_file)
        sleep(2.5)
        save(dialog(), "panel-import-dialog")
        pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
        sleep(1)
        os.remove(imp_file)

        tab("Shortcut card")
        tall()
        save(panel, "panel-card-tab")
        normal()
        tab("Watches")
        save(panel, "panel-watches-tab")
        tab("Settings")
        tall()
        save(panel, "panel-settings-tab")
        normal()

        # The token dialog: a new token for the user Watch, masked in the picture.
        pg.locator(f"{P} ha-menu-settings-tab >> text=Make a watch token").first.click()
        sleep(1)
        pg.locator(f"{P} >> text=Make the token").first.click()
        sleep(2)
        dlg = dialog()
        save(dlg, "panel-token-dialog", mask=[pg.locator(f"{P} .token-box")], mask_color="#9e9e9e")
        pg.locator(f'{P} .dlg-actions >> text="Close"').last.click()
        sleep(1)

        # The conflict banner: a save in another window while this one has a change.
        tab("Menu")
        select("q8w2cc")
        ev("() => window.__p.store.update((m) => { const c = JSON.parse(JSON.stringify(m)); c.items[2].name = 'Good night'; return c })")
        sleep(0.6)
        cur = ws({"type": "ha_menu/menu/get"})
        other = json.loads(json.dumps(cur["menu"]))
        other["items"][0]["name"] = "Garage door"
        ev(OTHER_WS, [ADMIN, "ha_menu/menu/save", {"menu": other, "base_rev": cur["rev"]}])
        sleep(1.5)
        save(pg.locator(f"{P} .banner").first, "panel-conflict")
        # Back to the sample menu.
        cur = ws({"type": "ha_menu/menu/get"})
        imp = ws({"type": "ha_menu/import", "data": menu, "format": "auto"})
        ws({"type": "ha_menu/menu/save", "menu": imp["menu"], "base_rev": cur["rev"]})
        pg.reload()
        pg.wait_for_selector(f"{P} .irow", timeout=60000)
        sleep(3)
        find()

        # Narrow: the panel at the width of a phone.
        pg.set_viewport_size({"width": 400, "height": 900})
        sleep(1.5)
        save(panel, "panel-narrow", view=True)
        normal()

        b.close()

    if "--write" in sys.argv:
        os.makedirs(IMAGES, exist_ok=True)
        # All pictures of OUT: ha-add-integration.png comes only from a run on a test HA with no entry.
        pngs = sorted(f for f in os.listdir(OUT) if f.endswith(".png"))
        for f in pngs:
            shutil.copy(os.path.join(OUT, f), os.path.join(IMAGES, f))
        print(f"copied {len(pngs)} pictures to {IMAGES}")
    print(f"{len(written)} pictures in {OUT}")


if __name__ == "__main__":
    main()
