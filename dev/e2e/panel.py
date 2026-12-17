"""The HA Menu panel at /ha-menu on the LOCAL test HA, against the real backend.
Run after run.mjs (the Watches tab then has the harness phone).
Run: "$HA_MENU_DEV/venv/bin/python" dev/e2e/panel.py (or all.sh)
Screenshots: $HA_MENU_DEV/shots/e2e/. Not committed."""
import json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pw"))

# The app version of the harness phone (the Side Service sends it).
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "watch-app", "app", "shared", "ctx.js"), encoding="utf-8") as _f:
    APP_VERSION = re.search(r"APP_VERSION = '([^']+)'", _f.read())[1]
from halogin import BASE, login
from playwright.sync_api import sync_playwright

DEV = os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu")
OUT = os.path.join(DEV, "shots", "e2e")  # outside the repository
ADMIN = open(os.path.join(DEV, "test-token")).read().strip()
# An export file of the saved menu, with changes; made by the import check.
IMPORT_FILE = os.path.join(DEV, "e2e-out", "import_copy.json")
os.makedirs(os.path.dirname(IMPORT_FILE), exist_ok=True)


def count_items(items):
    return sum(1 + count_items(i.get("items") or []) for i in items)

rows = []
console = []


def check(group, name, ok, detail=""):
    rows.append((group, name, bool(ok), "" if ok else str(detail)[:400]))
    return ok


P = "ha-menu-panel"
FIND = """() => { const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.tagName === 'HA-MENU-PANEL') return el; if (el.shadowRoot) { const x = walk(el.shadowRoot); if (x) return x } } return null }; window.__p = walk(document); return !!window.__p }"""

# a second websocket in the page: "another window"
OTHER_WS = """async ([token, type, params]) => {
  const ws = new WebSocket(location.origin.replace('http', 'ws') + '/api/websocket')
  const res = await new Promise((resolve) => {
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data)
      if (m.type === 'auth_required') ws.send(JSON.stringify({type: 'auth', access_token: token}))
      else if (m.type === 'auth_ok') ws.send(JSON.stringify(Object.assign({id: 1, type}, params)))
      else if (m.id === 1) resolve(m) }
  })
  ws.close(); return res }"""

TYPES = [("q8w2cc", "action"), ("m2x1bb", "toggle"), ("s4t1dd", "info"), ("g5h7hh", "group"),
         ("k3f9aa", "cover"), ("b8c2ee", "level"), ("x7y8ff", "select"), ("m5u5mm", "app")]

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 1000})
    login(ctx)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: console.append("pageerror: " + str(e)[:400]))
    pg.on("console", lambda m: console.append(m.type + ": " + m.text[:300]) if m.type in ("error", "warning") else None)
    ws_sent, ws_err = {}, []

    def on_ws(w):
        def sent(f):
            try:
                m = json.loads(f)
                for x in (m if isinstance(m, list) else [m]):
                    if isinstance(x, dict) and "id" in x and "type" in x:
                        ws_sent[x["id"]] = x["type"] + (" " + json.dumps({k: v for k, v in x.items() if k not in ("id", "type")})[:120] if x["type"] == "manifest/get" else "")
            except Exception:
                pass

        def recv(f):
            try:
                m = json.loads(f)
            except Exception:
                return
            for x in (m if isinstance(m, list) else [m]):
                if isinstance(x, dict) and x.get("type") == "result" and x.get("success") is False:
                    ws_err.append((ws_sent.get(x.get("id"), "?"), (x.get("error") or {}).get("code"), str((x.get("error") or {}).get("message"))[:160]))
        w.on("framesent", sent)
        w.on("framereceived", recv)
    pg.on("websocket", on_ws)
    shot = lambda n: pg.screenshot(path=f"{OUT}/{n}.png", full_page=False)
    sleep = lambda sec: pg.wait_for_timeout(int(sec * 1000))
    ev = lambda js, arg=None: pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)

    try:
        pg.goto(BASE + "/ha-menu")
        pg.wait_for_selector(f"{P} .irow", timeout=60000)
        sleep(3)
        ev(FIND)
        ev("console.error('e2e-console-probe')")
        sleep(0.3)
        check("console", "positive control: a console.error is caught", any("e2e-console-probe" in c for c in console), console[-3:])
        console[:] = [c for c in console if "e2e-console-probe" not in c]
        check("load", "panel element at /ha-menu (panel_custom)", ev("!!window.__p && window.__p.store.saved !== null"))
        check("load", "sidebar item HA Menu", pg.locator("ha-sidebar >> text=HA Menu").count() >= 1)
        simple = ev("window.__p.shadowRoot.querySelector('.simple-note').textContent")
        check("load", "HA elements path (no 'Simple fields' note)", simple.strip() == "", simple)
        n_rows = ev("window.__p.shadowRoot.querySelectorAll('.irow').length")
        check("load", "item list rows", n_rows >= 15, n_rows)
        check("load", "preview loaded (records)", ev("!!(window.__p.store.preview && window.__p.store.preview.records && window.__p.store.preview.records.k3f9aa)"))
        hid = ev("window.__p.store.preview.records.h0d3nn")
        check("load", "preview shows hidden item with hidden:true", hid and hid.get("hidden") is True, hid)
        shot("01-menu")

        # second panel review: the drag during a redraw, the keyboard focus,
        # the undo, the group toggle, the token dialog lock (mocked create)
        ACT = """() => { const a = window.__p.shadowRoot.activeElement; return a ? a.tagName + '|' + (a.getAttribute('aria-label') || '') + '|' + (a.textContent || '').trim().slice(0, 30) : 'none' }"""
        order = lambda: ev("window.__p.store.draft.items.map(i => i.id).join(',')")
        hbox = lambda iid: pg.locator(f'{P} .irow[data-id="{iid}"] .handle').bounding_box()
        def drag_to(src, dst_box, hold=0.0):
            a = hbox(src)
            pg.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
            pg.mouse.down()
            pg.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2 + 12, steps=4)
            sleep(hold)
            pg.mouse.move(dst_box["x"] + dst_box["width"] / 2, dst_box["y"] + dst_box["height"] / 2 + 14, steps=12)
            sleep(0.3)
            pg.mouse.up()
        def sel_row(iid):
            pg.click(f'{P} .irow[data-id="{iid}"]', position={"x": 150, "y": 20})
            sleep(1.0)
        def focus_text(css, text):
            return ev("""([css, text]) => { const el = Array.from(window.__p.shadowRoot.querySelectorAll(css)).find(e => e.textContent.trim() === text); if (!el) return false; el.focus(); return true }""", [css, text])
        try:
            o0 = order()
            drag_to("k3f9aa", hbox("m2x1bb"))
            sleep(0.25)
            o1 = order()
            # the next drag starts before the preview of the first move (1 s)
            # comes back, and holds the row 1.6 s
            drag_to("s4t1dd", hbox("q8w2cc"), hold=1.6)
            sleep(1.0)
            check("review2", "drag: a drag during the preview of the last move moves the row", o0 != o1 and order() != o1, [o0, o1, order()])
            ev("window.__p.store.discard()")
            sleep(0.8)
            sel_row("s4t1dd")
            focus_text("ha-menu-item-editor .ed-type button", "Toggle")
            pg.keyboard.press("Enter")
            sleep(0.6)
            check("review2", "focus: Enter on a type segment keeps the focus on it", ev(ACT).startswith("BUTTON||Toggle"), ev(ACT))
            check("review2", "undo: the bar shows after a type change", ev("!!window.__p.shadowRoot.querySelector('ha-menu-item-editor .undo-bar')"))
            inp = pg.locator(f"{P} ha-menu-item-editor ha-selector input").first
            inp.click()
            inp.press("End")
            pg.keyboard.type(" R")
            sleep(0.6)
            check("review2", "undo: an edit after the type change ends the undo", not ev("!!window.__p.shadowRoot.querySelector('ha-menu-item-editor .undo-bar')"))
            ev("""() => { const sels = Array.from(window.__p.shadowRoot.querySelectorAll('ha-menu-item-editor .block select')); sels[sels.length - 2].focus() }""")
            pg.keyboard.press("ArrowDown")
            sleep(0.6)
            check("review2", "focus: ArrowDown on the tile select keeps the focus on it", ev(ACT).startswith("SELECT|") and ev("window.__p.store.draft.card.tiles[0]") == "s4t1dd", [ev(ACT), ev("window.__p.store.draft.card.tiles")])
            ev("window.__p.store.discard()")
            sleep(0.8)
            sel_row("m2x1bb")
            focus_text("ha-menu-item-editor .smap ha-button, ha-menu-item-editor .smap button", "Add state")
            pg.keyboard.press("Enter")
            sleep(0.6)
            check("review2", "focus: Add state puts the focus on the new row", ev(ACT).startswith("INPUT|"), ev(ACT))
            ev("""() => { const row = Array.from(window.__p.shadowRoot.querySelectorAll('ha-menu-item-editor .switch-row')).find(r => /Hidden/.test(r.textContent)); row.firstChild.focus() }""")
            pg.keyboard.press("Space")
            sleep(0.6)
            check("review2", "focus: Space on the Hidden switch keeps the focus on it", ev(ACT).startswith("HA-SWITCH|") and ev("window.__p.store.draft.items.find(i => i.id === 'm2x1bb').hidden") is True, ev(ACT))
            ev("window.__p.store.discard()")
            sleep(0.8)
            # a save that fails validation: the focus stays on Save, no warnings banner
            ev("(() => { window.__p.shadowRoot.querySelector('ha-menu-item-editor').patch({name: 'x'.repeat(40)}) })()")
            sleep(0.4)
            focus_text(".top-actions > *", "Save")
            pg.keyboard.press("Enter")
            sleep(1.5)
            check("review2", "save: a failed save keeps the focus on Save, no 'Saved, with warnings'", ev(ACT).startswith("HA-BUTTON||Save") and "with warnings" not in ev("window.__p.shadowRoot.querySelector('.banners, header + div').textContent"), [ev(ACT)])
            ev("window.__p.store.discard()")
            sleep(0.8)
            # the open/close button of a group with a child selected
            pg.click(f'{P} .irow[data-id="g5h7hh"] [data-ctl="exp"]')
            sleep(0.5)
            sel_row("a4z9ll")
            pg.click(f'{P} .irow[data-id="g5h7hh"] [data-ctl="exp"]')
            sleep(0.5)
            check("review2", "list: a group closes with a child selected", ev("window.__p.shadowRoot.querySelector('.irow[data-id=\"g5h7hh\"] [data-ctl=\"exp\"]').getAttribute('aria-expanded')") == "false")
            sel_row("k3f9aa")
            # the token dialog with a mocked token/create: only Close closes it
            ev("""() => { const c = window.__p.hass.connection; window.__origSMP = c.sendMessagePromise; const orig = c.sendMessagePromise.bind(c); c.sendMessagePromise = (m) => (m && m.type === 'ha_menu/token/create') ? Promise.resolve({ token: 'FAKE.' + 'x'.repeat(120) + '.1', user_id: 'u1', user_name: 'Watch', created_user: false }) : orig(m) }""")
            try:
                pg.click(f"{P} .tab >> text=Settings")
                sleep(1.2)
                ev("""() => Array.from(window.__p.shadowRoot.querySelectorAll('ha-menu-settings-tab ha-button, ha-menu-settings-tab button')).find(b => b.textContent.trim() === 'Make a watch token').click()""")
                sleep(1.0)
                ev("""() => { const bs = Array.from(window.__p.shadowRoot.querySelectorAll('ha-dialog button')); bs[bs.length - 1].click() }""")
                sleep(0.8)
                dlg_open = lambda: ev("Array.from(window.__p.shadowRoot.querySelectorAll('ha-dialog')).some(d => d.open && d.querySelector('.token-box'))")
                pg.keyboard.press("Escape")
                sleep(1.0)
                pg.mouse.click(8, 500)
                sleep(1.0)
                still = dlg_open()
                ev("""() => Array.from(window.__p.shadowRoot.querySelectorAll('ha-dialog button')).find(b => b.textContent.trim() === 'Close').click()""")
                sleep(1.2)
                check("review2", "token dialog: Escape and a click outside keep the token, Close closes", still and not dlg_open(), [still, dlg_open()])
            finally:
                ev("() => { window.__p.hass.connection.sendMessagePromise = window.__origSMP }")
                pg.click(f"{P} .tab >> text=Menu")
                sleep(1.0)
            check("review2", "draft clean after the review2 checks", not ev("window.__p.store.dirty"))
        except Exception as ex2:
            check("review2", "review2 checks ran to the end", False, repr(ex2)[:300])
            ev("window.__p.store.discard()")

        # each type: select, rename through the name field
        for iid, typ in TYPES:
            pg.click(f"{P} .irow[data-id=\"{iid}\"]")
            sleep(1.2)
            ty = ev("window.__p.shadowRoot.querySelector('ha-menu-item-editor .ed-type [aria-checked=true]').textContent")
            inp = pg.locator(f"{P} ha-menu-item-editor ha-selector input").first
            inp.click()
            inp.press("End")
            pg.keyboard.type(" E")
            sleep(0.8)
            nm = ev("(id) => { const f = (l) => { for (const it of l) { if (it.id === id) return it; if (it.items) { const x = f(it.items); if (x) return x } } }; return f(window.__p.store.draft.items).name }", iid)
            check("edit", f"{typ}: editor open, name typed", nm.endswith(" E"), [ty, nm])
            h = ev("window.__p.shadowRoot.querySelector('.page').scrollHeight + 160")
            pg.set_viewport_size({"width": 1440, "height": min(max(h, 1000), 4200)})
            sleep(0.5)
            shot(f"02-edit-{typ}")
            pg.set_viewport_size({"width": 1440, "height": 1000})

        # a type-specific edit: level step 10 -> 20 (number field), select stays
        pg.click(f"{P} .irow[data-id=\"b8c2ee\"]")
        sleep(1)
        ev("(() => { const e = window.__p.shadowRoot.querySelector('ha-menu-item-editor'); e.patch({level: {min: 0, max: 100, step: 20}}, ['tap']) })()")

        # template preview: the state template of Outside, through core render_template
        pg.click(f"{P} .irow[data-id=\"s4t1dd\"]")
        sleep(3)
        outs = ev("Array.from(window.__p.shadowRoot.querySelectorAll('ha-menu-template-field .tpl-out')).map(e => e.textContent)")
        check("template", "state template preview shows 15.6 °C", any("15.6 °C" in o for o in outs), outs)
        check("template", "color template preview shows muted", any("(muted)" in o for o in outs), outs)
        ct = ev("window.__p.hass.callWS({type: 'ha_menu/check_template', template: \"{{ states('sensor.outside_temperature') }}\"})")
        check("template", "check_template result", ct.get("result") == "15.6" and ct.get("slow") is False and not ct.get("error"), ct)
        shot("03-template")

        # watch preview of the draft
        rec = ev("window.__p.store.preview && window.__p.store.preview.records.b8c2ee")
        check("preview", "preview of the draft has the level step 20", rec and rec["level"]["step"] == 20, rec)

        # Test now on the select item (test_call through the dialog)
        pg.click(f"{P} .irow[data-id=\"x7y8ff\"]")
        sleep(1)
        pg.locator(f"{P} ha-menu-item-editor >> text=Test now...").first.click()
        sleep(1)
        shot("04-test-dialog")
        pg.locator(f"{P} >> text=Run now").first.click()
        sleep(2.5)
        txt = ev("(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()")
        check("test_call", "Test now: Done in N ms", "Done in" in txt, txt[-300:])
        shot("05-test-done")
        pg.locator(f'{P} .dlg-actions >> text="Close"').last.click()
        sleep(0.8)

        # save
        check("save", "draft is dirty", ev("window.__p.store.dirty"))
        pg.locator(f"{P} header >> text=\"Save\"").first.click()
        sleep(2)
        got = ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")
        names = json.dumps(got["menu"], ensure_ascii=False)
        check("save", "saved: 8 names end with ' E'", names.count(' E"') == 8, names[:300])
        check("save", "saved: level step 20", '"step": 20' in names or '"step":20' in names, "")
        check("save", "draft clean after save, no conflict banner", not ev("window.__p.store.dirty") and ev("window.__p.store.message") is None, ev("window.__p.store.message"))
        shot("06-saved")

        # conflict: a draft change here, a save in another window, then Save here
        pg.click(f"{P} .irow[data-id=\"q8w2cc\"]")
        sleep(1)
        inp = pg.locator(f"{P} ha-menu-item-editor ha-selector input").first
        inp.click(); inp.press("End"); pg.keyboard.type("2")
        sleep(0.6)
        other = json.loads(json.dumps(got["menu"]))
        other["title"] = "Other window"
        r = ev(OTHER_WS, [ADMIN, "ha_menu/menu/save", {"menu": other, "base_rev": got["rev"]}])
        check("conflict", "other window saved", r.get("success") and r["result"]["ok"], r)
        sleep(1.5)
        msg = ev("window.__p.store.message")
        check("conflict", "saved event shows the conflict banner", msg and msg.get("kind") == "conflict", msg)
        pg.locator(f"{P} .banner >> text=Close").first.click()
        sleep(0.5)
        check("conflict", "banner closed", ev("window.__p.store.message") is None, ev("window.__p.store.message"))
        nerr = len(ws_err)
        pg.locator(f"{P} header >> text=\"Save\"").first.click()
        sleep(1.5)
        check("conflict", "Save answered: error conflict from ha_menu/menu/save", any(e[0] == "ha_menu/menu/save" and e[1] == "conflict" for e in ws_err[nerr:]), ws_err[nerr:])
        msg = ev("window.__p.store.message")
        check("conflict", "Save with the stale base_rev: conflict, nothing saved", msg and msg.get("kind") == "conflict" and ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")["menu"]["title"] == "Other window", msg)
        banner = ev("window.__p.shadowRoot.textContent")
        check("conflict", "banner text", "saved in another window" in banner, "")
        shot("07-conflict")
        pg.locator(f"{P} .banner >> text=Load again").first.click()
        sleep(1)
        shot("07b-load-again-ask")
        pg.locator(f'{P} .dlg-actions >> text="Load again"').last.click()
        sleep(1.5)
        check("conflict", "Load again: draft = the other window's menu", ev("window.__p.store.draft.title") == "Other window" and not ev("window.__p.store.dirty"), ev("window.__p.store.draft.title"))

        # import dialog with an export file of the saved menu, with changes:
        # a new title, one item renamed, one item removed
        imp = ev("window.__p.hass.callWS({type: 'ha_menu/export'})")["data"]
        imp_menu = imp["menu"]
        imp_menu["title"] = "Restored"
        imp_menu["items"][0]["name"] = "Restored item"
        gone = [i for i in imp_menu["items"] if i["type"] != "group" and i["id"] not in imp_menu["card"]["tiles"] and i is not imp_menu["items"][0]][-1]
        imp_menu["items"].remove(gone)
        # an older export file: e1m2jj still has the removed field emoji_marks
        car = next(i for i in imp_menu["items"] if i["id"] == "e1m2jj")
        car_path = f"items[{imp_menu['items'].index(car)}].emoji_marks"
        car["emoji_marks"] = True
        with open(IMPORT_FILE, "w", encoding="utf-8") as f:
            json.dump(imp, f, ensure_ascii=False)
        n_imp = count_items(imp_menu["items"])
        with pg.expect_file_chooser() as fc:
            pg.locator(f"{P} header >> text=Import file").first.click()
        fc.value.set_files(IMPORT_FILE)
        sleep(2.5)
        dtext = ev("(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()")
        check("import", "dialog: own format and the diff line (0 added, 1 changed, 1 removed)", "HA Menu export file" in dtext and "Added: 0, changed: 1, removed: 1" in dtext, dtext[-400:])
        check("import", f"dialog: {n_imp} items", f"has {n_imp} items" in dtext, dtext[-200:])
        check("import", "dialog: the note that emoji_marks is dropped", "The emoji rule is removed: the field emoji_marks is dropped" in dtext and car_path in dtext, dtext[-400:])
        shot("08-import")
        pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
        sleep(1)
        check("import", "Cancel: nothing saved", ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")["menu"]["title"] == "Other window")

        # The lines, the marks and the confirm view (DESIGN.md 11.8), and the
        # warning box of a slow template (6.9): a second file, then Cancel.
        imp2 = json.loads(json.dumps(imp))
        act2 = next(i for i in imp2["menu"]["items"] if i["type"] == "action" and i["id"] in [x["id"] for x in imp_menu["items"]])
        act2["tap"] = {"action": "lock.unlock", "target": {"entity_id": "all"}}
        info2 = next(i for i in imp2["menu"]["items"] if i["type"] == "info")
        info2["state"] = "{% for i in range(12000) %}{% for j in range(12000) %}{% endfor %}{% endfor %}x"
        imp2_file = IMPORT_FILE.replace(".json", "_2.json")
        with open(imp2_file, "w", encoding="utf-8") as f:
            json.dump(imp2, f, ensure_ascii=False)
        with pg.expect_file_chooser() as fc:
            pg.locator(f"{P} header >> text=Import file").first.click()
        fc.value.set_files(imp2_file)
        sleep(4)
        dtext = ev("(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()")
        check("import", "dialog: the line of the changed action and the mark 'Action changed'", f"{act2['name']} (Action): lock.unlock on all" in dtext and "Action changed" in dtext, dtext[-600:])
        check("import", "dialog: the trust line", "Check each line before you save." in dtext, dtext[-400:])
        check("import", "dialog: the slow template box and its check box", "This file has slow templates." in dtext and "I checked the templates. Save them anyway." in dtext, dtext[-600:])
        review = pg.locator(f'{P} .dlg-actions >> text="Review and save"').last
        check("import", "slow template: Review and save disabled before the tick", review.is_disabled())
        shot("08b-import-slow")
        pg.locator(f'{P} label.imp-accept input').last.click()
        sleep(0.3)
        check("import", "slow template: Review and save enabled after the tick", not review.is_disabled())
        review.click()
        sleep(0.5)
        dtext = ev("(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()")
        check("import", "Review and save: the confirm view", "Replace the whole menu?" in dtext and "The watch gets the new menu at its next refresh." in dtext, dtext[-400:])
        shot("08c-import-confirm")
        pg.locator(f'{P} .dlg-actions >> text="Back"').last.click()
        sleep(0.3)
        check("import", "Back: the lists again", pg.locator(f'{P} .dlg-actions >> text="Review and save"').last.is_visible())
        pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
        sleep(1)
        check("import", "Cancel after the confirm view: nothing saved", ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")["menu"]["title"] == "Other window")
        os.remove(imp2_file)

        # Settings tab: Import from a URL. The browser fetches the URL; page.route
        # gives the answers (route.fulfill does not check CORS, so the CORS text
        # import.fetchBlocked is not tested here).
        URL_BASE = "https://files.example.test/"
        cors = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}
        other_app = {"title": "Home", "items": [{"name": "TV", "type": "tap", "tap_action": {"service": "script.tv"}}]}
        pg.route(URL_BASE + "ha-menu.json", lambda r: r.fulfill(status=200, headers=cors, body=json.dumps(imp)))
        pg.route(URL_BASE + "missing.json", lambda r: r.fulfill(status=404, headers=cors, body="no"))
        pg.route(URL_BASE + "menu.json", lambda r: r.fulfill(status=200, headers=cors, body=json.dumps(other_app)))
        all_text = lambda: ev("(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()")
        nerr = len(ws_err)

        def url_import(name):
            pg.locator(f'{P} ha-menu-settings-tab input[placeholder="https://.../ha-menu.json"]').first.fill(URL_BASE + name)
            pg.locator(f'{P} ha-menu-settings-tab >> text="Import from a URL"').first.click()
            sleep(2.5)
            return all_text()
        pg.click(f"{P} .tab >> text=Settings")
        sleep(1.5)
        utext = url_import("ha-menu.json")
        check("import url", "URL: dialog with the own format and the diff (0 added, 1 changed, 1 removed)", "HA Menu export file" in utext and "Added: 0, changed: 1, removed: 1" in utext, utext[-400:])
        pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
        sleep(1)
        check("import url", "URL: Cancel saves nothing", ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")["menu"]["title"] == "Other window")
        utext = url_import("missing.json")
        check("import url", "URL: HTTP 404 gives 'The URL gave HTTP 404.'", "The URL gave HTTP 404." in utext, utext[-300:])
        utext = url_import("menu.json")
        check("import url", "URL: a menu.json of another app gives the panel text, Review and save stays disabled", "The file is not an HA Menu export file (ha-menu.json)." in utext and pg.locator(f'{P} .dlg-actions >> text="Review and save"').last.is_disabled(), utext[-300:])
        check("import url", "URL: the refusal makes no ha_menu/import call", not [e for e in ws_err[nerr:] if e[0] == "ha_menu/import"], ws_err[nerr:])
        pg.locator(f'{P} .dlg-actions >> text="Cancel"').last.click()
        sleep(1)
        pg.unroute(URL_BASE + "ha-menu.json")
        pg.unroute(URL_BASE + "missing.json")
        pg.unroute(URL_BASE + "menu.json")
        # Chrome logs the 404 of missing.json as a console error: expected.
        console[:] = [c for c in console if not ("404" in c and ("Failed to load resource" in c or "files.example.test" in c))]
        pg.click(f"{P} .tab >> text=Menu")
        sleep(1)

        # Card tab
        pg.click(f"{P} .tab >> text=Shortcut card")
        sleep(2)
        shot("09-card")
        ctext = ev("window.__p.shadowRoot.textContent")
        couts = ev("Array.from(window.__p.shadowRoot.querySelector('ha-menu-card-tab').querySelectorAll('.tpl-out')).map(e => e.textContent)")
        check("card", "card title preview renders 'Alarm disarmed'", any(o.strip() == "Alarm disarmed" for o in couts), couts)
        SEL = "window.__p.shadowRoot.querySelector('ha-menu-card-tab').querySelector('select[aria-label=\"SELECT on the card\"]')"
        check("card", "SELECT on the card shows card.select", ev(SEL + ".value") == "m2x1bb", ev(SEL + ".value"))
        ev(SEL + ".value = ''; " + SEL + ".dispatchEvent(new Event('change', {bubbles: true}))")
        sleep(0.5)
        check("card", "Open the app: card.select leaves the draft", ev("'select' in window.__p.store.draft.card") is False, ev("window.__p.store.draft.card"))
        ev("window.__p.store.discard()")

        # Watches tab: the harness phone
        pg.click(f"{P} .tab >> text=Watches")
        sleep(2)
        wtext = ev("window.__p.shadowRoot.querySelector('ha-menu-watches-tab').textContent")
        trs = ev("Array.from(window.__p.shadowRoot.querySelector('ha-menu-watches-tab').querySelectorAll('tbody tr')).map(tr => Array.from(tr.children).map(td => td.textContent))")
        check("watches", f"harness phone row: Watch | T-Rex 3 Pro 48mm | {APP_VERSION} (API 1) | rev, current", any(r[0] == "Watch" and r[1] == "T-Rex 3 Pro 48mm" and r[2] == f"{APP_VERSION} (API 1)" and re.match(r"^[0-9a-f]{4}, (old|current)$", r[3]) for r in trs), trs)
        shot("10-watches")

        # Watches tab: Forget the admin row, Download diagnostics.
        # The name of the admin user: "Admin" from dev/setup.sh, "admin" in older state folders.
        admin_name = ev("window.__p.hass.user.name")
        rowsw = pg.locator(f"{P} ha-menu-watches-tab tr", has_text=admin_name)
        n_admin = rowsw.count()
        if n_admin:
            rowsw.first.locator("text=Forget").click()
            sleep(0.8)
            pg.locator(f'{P} .dlg-actions >> text="Forget"').last.click()
            sleep(1.5)
        wl = ev("window.__p.hass.callWS({type: 'ha_menu/watches/list'})")["watches"]
        check("watches", "Forget removes one admin record", n_admin and sum(1 for w in wl if w.get("user_name") == admin_name) == n_admin - 1, [admin_name, n_admin, [(w["key"], w.get("user_name")) for w in wl]])
        with pg.expect_download() as dl:
            pg.locator(f"{P} ha-menu-watches-tab >> text=Download diagnostics").first.click()
        dpath = dl.value.path()
        diag = json.load(open(dpath))
        check("watches", "diagnostics download is JSON with calls and watches", "calls" in diag and "watches" in diag and "lock.front_door" not in json.dumps(diag), list(diag)[:10])

        # Settings tab: options through the number field
        pg.click(f"{P} .tab >> text=Settings")
        sleep(1.5)
        hold = pg.locator(f"{P} ha-menu-settings-tab ha-selector input").first
        hold.fill("12")
        sleep(2)
        o = ev("window.__p.hass.callWS({type: 'ha_menu/options/get'})")
        check("settings", "hold_s 12 through the field (a number)", o["hold_s"] == 12 and isinstance(o["hold_s"], (int, float)), o)
        hold.fill("10")
        sleep(2)
        o = ev("window.__p.hass.callWS({type: 'ha_menu/options/get'})")
        check("settings", "hold_s back to 10", o["hold_s"] == 10, o)
        # PIN of Kitchen door (k1d2nn) in the PINs section
        box = pg.locator(f"{P} ha-menu-settings-tab div", has_text="Kitchen door").last
        box.locator("input[type=password]").fill("1357")
        box.locator("text=Set PIN").click()
        sleep(2)
        ps = ev("window.__p.hass.callWS({type: 'ha_menu/pin/status'})")["items"]
        check("settings", "Set PIN in the PINs section: k1d2nn set", ps.get("k1d2nn", {}).get("set") is True, ps)
        box = pg.locator(f"{P} ha-menu-settings-tab div", has_text="Kitchen door").last
        box.locator("text=Remove PIN").click()
        sleep(2)
        ps = ev("window.__p.hass.callWS({type: 'ha_menu/pin/status'})")["items"]
        check("settings", "Remove PIN: k1d2nn not set", ps.get("k1d2nn", {}).get("set") is False, ps)

        # Export file (header)
        with pg.expect_download() as dl:
            pg.locator(f"{P} header >> text=Export file").first.click()
        exp = json.load(open(dl.value.path()))
        check("export", "Export file: ha-menu.json, format ha_menu", dl.value.suggested_filename == "ha-menu.json" and exp.get("format") == "ha_menu" and exp["menu"]["title"] == "Other window", [dl.value.suggested_filename, exp.get("format")])

        # Settings tab: token button
        pg.click(f"{P} .tab >> text=Settings")
        sleep(2)
        shot("11-settings")
        stext = ev("window.__p.shadowRoot.querySelector('ha-menu-settings-tab').textContent")
        urows = ev("Array.from(window.__p.shadowRoot.querySelector('ha-menu-settings-tab').querySelectorAll('.row-wrap')).filter(r => /Remove/.test(r.textContent) && r.firstChild && r.firstChild.tagName === 'SPAN').map(r => r.firstChild.textContent)")
        check("settings", "allowed users: one row 'Watch' with Remove", urows == ["Watch"], urows)
        pg.locator(f"{P} ha-menu-settings-tab >> text=Make a watch token").first.click()
        sleep(1)
        pg.locator(f"{P} >> text=Make the token").first.click()
        sleep(2)
        tok = ev("(() => { const f = (r) => { const x = r.querySelector('.token-box'); if (x) return x; for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) { const y = f(el.shadowRoot); if (y) return y } } return null }; const b = f(window.__p.shadowRoot); return b ? b.textContent : '' })()")
        check("settings", "token dialog shows a JWT once", tok.count(".") == 2 and len(tok) > 100, tok[:20])
        pg.screenshot(path=f"{OUT}/12-token.png")
        pg.locator(f'{P} .dlg-actions >> text="Close"').last.click()
        sleep(1)
        info = pg.request.get(BASE + "/api/ha_menu/info", headers={"Authorization": "Bearer " + tok}).json() if tok else {}
        check("settings", "new token: /info allowed, user Watch", info.get("allowed") is True and info.get("user") == "Watch", info)

        # Add from an area (a real area, with the device of light.bed_light)
        # A run that stopped in this part left the area: delete it, else the create fails in each later run.
        for a in ev("window.__p.hass.callWS({type: 'config/area_registry/list'})"):
            if a.get("name") == "E2E panel room":
                ev("(a) => window.__p.hass.callWS({type: 'config/area_registry/delete', area_id: a})", a["area_id"])
        ar = ev("window.__p.hass.callWS({type: 'config/area_registry/create', name: 'E2E panel room', icon: 'mdi:sofa'})")
        ent = None
        try:
            # light.bed_light is a demo entity: without the demo integration this call fails.
            ent = ev("window.__p.hass.callWS({type: 'config/entity_registry/get', entity_id: 'light.bed_light'})")
            ev("([d, a]) => window.__p.hass.callWS({type: 'config/device_registry/update', device_id: d, area_id: a})", [ent["device_id"], ar["area_id"]])
            pg.click(f"{P} .tab >> text=Menu")
            sleep(1)
            pg.locator(f"{P} >> text=Add from an area").first.click()
            sleep(1.5)
            ev("""(id) => { const f = (r) => { for (const el of r.querySelectorAll('ha-selector')) { if (el.selector && el.selector.area) return el } for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) { const y = f(el.shadowRoot); if (y) return y } } return null }; const s = f(window.__p.shadowRoot); s.dispatchEvent(new CustomEvent('value-changed', {detail: {value: id}})) }""", ar["area_id"])
            sleep(2)
            shot("15-area")
            n_before = ev("window.__p.store.draft.items.length")
            pg.locator(f'{P} .dlg-actions >> text="Add group"').last.click()
            sleep(1)
            last = ev("window.__p.store.draft.items[window.__p.store.draft.items.length - 1]")
            check("area", "Add from an area: a group with the bed light toggle", ev("window.__p.store.draft.items.length") == n_before + 1 and last["type"] == "group" and any(c.get("entity") == "light.bed_light" and c["type"] == "toggle" for c in last["items"]), last)
            pg.locator(f'{P} header >> text="Discard"').first.click()
            sleep(0.8)
            pg.locator(f'{P} .dlg-actions >> text="Discard"').last.click()
            sleep(1)
            check("area", "Discard: draft clean", not ev("window.__p.store.dirty"))
        finally:
            try:
                if ent:
                    ev("([d]) => window.__p.hass.callWS({type: 'config/device_registry/update', device_id: d, area_id: null})", [ent["device_id"]])
            finally:
                ev("(a) => window.__p.hass.callWS({type: 'config/area_registry/delete', area_id: a})", ar["area_id"])

        # import the export file and Save, then open each top-level item
        pg.click(f"{P} .tab >> text=Menu")
        sleep(1)
        with pg.expect_file_chooser() as fc:
            pg.locator(f"{P} header >> text=Import file").first.click()
        fc.value.set_files(IMPORT_FILE)
        sleep(2.5)
        pg.locator(f'{P} .dlg-actions >> text="Review and save"').last.click()
        sleep(0.5)
        pg.locator(f'{P} .dlg-actions >> text="Replace the menu"').last.click()
        sleep(2.5)
        got = ev("window.__p.hass.callWS({type: 'ha_menu/menu/get'})")
        ids = [i["id"] for i in got["menu"]["items"]]
        names = [i["name"] for i in got["menu"]["items"]]
        check("import", "Replace the menu: the file menu is saved (title, ids, renamed item, removed item)",
              got["menu"]["title"] == "Restored" and ids == [i["id"] for i in imp_menu["items"]] and names[0] == "Restored item" and gone["id"] not in ids, [got["menu"]["title"], names])
        check("import", "Replace the menu: draft clean, no error message", not ev("window.__p.store.dirty") and (ev("window.__p.store.message") or {}).get("kind") != "error", ev("window.__p.store.message"))
        sleep(1.5)
        recs = ev("window.__p.store.preview && window.__p.store.preview.records") or {}
        check("import", "preview records of the imported menu", all(i in recs for i in ids), [i for i in ids if i not in recs])
        check("import", "the saved menu has no emoji_marks (the import dropped it)", not any("emoji_marks" in i for i in got["menu"]["items"]), names)
        for n, iid in enumerate(ids):
            if not pg.locator(f"{P} .irow[data-id=\"{iid}\"]").count():
                check("import", f"imported row {n} in the list", False, iid)
                continue
            pg.click(f"{P} .irow[data-id=\"{iid}\"]")
            sleep(1.2)
            head = ev("window.__p.shadowRoot.querySelector('ha-menu-item-editor .ed-head h2').textContent")
            check("import", f"editor opens imported item {n}: {head}", head == names[n], head)
            if iid == "e1m2jj":
                etext = ev("window.__p.shadowRoot.querySelector('ha-menu-item-editor').textContent")
                check("import", f"item {head}: no emoji switch in the editor", "emoji" not in etext.lower(), etext[-300:])
            if n == 0:
                shot("14-imported-0")
        check("import", "opening the editors did not change the draft", not ev("window.__p.store.dirty"), ev("JSON.stringify(window.__p.store.draft).slice(0, 300)"))

        # the emoji warning (DESIGN.md 6.4): the save goes through, the banner shows it
        ev("(() => { window.__p.shadowRoot.querySelector('ha-menu-item-editor').patch({name: 'Car \\u{1F697}'}) })()")
        sleep(0.4)
        focus_text(".top-actions > *", "Save")
        pg.keyboard.press("Enter")
        sleep(2.0)
        btext = ev("window.__p.shadowRoot.querySelector('.banners, header + div').textContent")
        check("save", "emoji in a name: saved, the banner 'Saved, with warnings' shows 'The watch cannot draw emoji'", "Saved, with warnings" in btext and "The watch cannot draw emoji" in btext and not ev("window.__p.store.dirty"), btext[-300:])

        # narrow width and dark
        pg.click(f"{P} .tab >> text=Menu")
        pg.set_viewport_size({"width": 400, "height": 900})
        sleep(1.5)
        shot("13-narrow")

        # second panel review: a kept draft asks before a reload from
        # another HA page
        pg.set_viewport_size({"width": 1440, "height": 1000})
        unload = []
        def on_dlg(d):
            unload.append(d.type)
            d.accept()
        pg.on("dialog", on_dlg)
        ev("""() => window.__p.store.update((m) => { const c = JSON.parse(JSON.stringify(m)); c.title = c.title + ' X'; return c })""")
        sleep(0.4)
        ev("""() => { history.pushState(null, '', '/config/info'); window.dispatchEvent(new CustomEvent('location-changed')) }""")
        sleep(2.0)
        pg.mouse.click(600, 300)
        sleep(0.3)
        pg.reload()
        sleep(3)
        check("review2", "a kept draft asks before a reload from /config/info", unload == ["beforeunload"], unload)

    except Exception as ex:
        check("run", "script ran to the end", False, repr(ex)[:300])
        pg.screenshot(path=f"{OUT}/zz-fail.png")
    b.close()

errs = [c for c in console if c.startswith("error") or c.startswith("pageerror")]
warns = [c for c in console if c.startswith("warning")]
check("console", "no console errors and no page errors", not errs, " | ".join(errs[:6]))
# Expected: the conflict save.
unexp = [e for e in ws_err if not (e[0] == "ha_menu/menu/save" and e[1] == "conflict")]
check("websocket", "no failed websocket command except the expected conflict", not unexp, unexp)
print("websocket errors:", ws_err)
fail = 0
for g, n, ok, d in rows:
    fail += 0 if ok else 1
    print(("PASS " if ok else "FAIL ") + f"{g} / {n}" + ("" if ok else "  " + d))
print("warnings:", len(warns))
for w in warns[:15]:
    print("  ", w)
print(f"\n{len(rows) - fail} pass, {fail} fail, {len(rows)} checks")
sys.exit(fail)
