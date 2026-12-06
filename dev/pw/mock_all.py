"""Drive the panel on the mock page: each tab, an item of each type, dialogs.
Screenshots to $HA_MENU_DEV/shots/. Not committed."""
import json, os, sys, time
from playwright.sync_api import sync_playwright
OUT = os.path.join(os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu"), "shots")
BASE = "http://127.0.0.1:8765/index.html"
problems = []

def run(pg, q, tag, width):
    pg.set_viewport_size({"width": width, "height": 1000})
    pg.goto(BASE + q)
    pg.wait_for_selector("ha-menu-panel >> .irow", timeout=20000)
    time.sleep(1.5)
    shot = lambda n: pg.screenshot(path=f"{OUT}/{tag}-{n}.png", full_page=True)
    shot("menu")
    for iid, typ in [("q8w2cc", "action"), ("m2x1bb", "toggle"), ("s4t1dd", "info"), ("g5h7hh", "group"), ("k3f9aa", "cover"), ("b8c2ee", "level"), ("x7y8ff", "select"), ("m5u5mm", "app"), ("p1n2oo", "pin-check"), ("a9l1gg", "pin-code")]:
        pg.click(f".irow[data-id={iid}]")
        time.sleep(0.8)
        shot("item-" + typ)
    # a child of a group: the watch preview shows the group
    pg.click(".irow[data-id=g5h7hh] button[aria-expanded]")
    time.sleep(0.3)
    pg.click(".irow[data-id=a4z9ll]")
    time.sleep(0.8)
    shot("item-child")
    for i, tab in [(1, "card"), (2, "watches"), (3, "settings")]:
        pg.locator("ha-menu-panel >> button.tab").nth(i).click()
        time.sleep(1.2)
        shot("tab-" + tab)
    pg.locator("ha-menu-panel >> button.tab").nth(0).click()
    time.sleep(0.5)

def flows(pg):
    tag = "flow"
    pg.set_viewport_size({"width": 1440, "height": 1000})
    pg.goto(BASE)
    pg.wait_for_selector("ha-menu-panel >> .irow", timeout=20000)
    time.sleep(1)
    shot = lambda n: pg.screenshot(path=f"{OUT}/{tag}-{n}.png", full_page=True)
    # rename an item: the draft is dirty, Save shows
    pg.click(".irow[data-id=q8w2cc]")
    time.sleep(0.5)
    inp = pg.locator("ha-menu-item-editor input[type=text]").first
    inp.fill("Goodnight all")
    time.sleep(0.3)
    name = pg.evaluate("window.__panel.store.draft.items[2].name")
    if name != "Goodnight all": problems.append("rename: " + str(name))
    if pg.locator("ha-menu-panel >> .dirty-note").count() != 1: problems.append("no dirty note")
    # type change with undo
    pg.click("ha-menu-item-editor >> .ed-type button:has-text('Info')")
    time.sleep(0.5)
    shot("typechange")
    t = pg.evaluate("window.__panel.store.draft.items[2]")
    if t["type"] != "info" or "tap" in t or "confirm" in t: problems.append("type change: " + json.dumps(t))
    pg.click("ha-menu-item-editor >> .undo-bar button")
    time.sleep(0.5)
    t = pg.evaluate("window.__panel.store.draft.items[2]")
    if t["type"] != "action" or "tap" not in t: problems.append("undo: " + json.dumps(t))
    # move down with the button
    pg.click(".irow[data-id=q8w2cc] button[title='Move down']")
    time.sleep(0.3)
    order = pg.evaluate("window.__panel.store.draft.items.map(i => i.id)")
    if order[3] != "q8w2cc": problems.append("move down: " + str(order))
    # hide a card tile: the tile goes
    pg.click(".irow[data-id=m2x1bb]")
    time.sleep(0.5)
    pg.click("ha-menu-item-editor >> label.switch-row:has-text('Hidden')")
    time.sleep(0.3)
    tiles = pg.evaluate("window.__panel.store.draft.card.tiles")
    if "m2x1bb" in tiles: problems.append("hidden tile stays: " + str(tiles))
    # safety: confirm when
    pg.click(".irow[data-id=k3f9aa]")
    time.sleep(0.5)
    pg.click("ha-menu-item-editor >> .seg button:has-text('Confirm only when...')")
    time.sleep(1)
    c = pg.evaluate("window.__panel.store.draft.items[0].confirm")
    if not c or "when" not in c: problems.append("confirm when: " + json.dumps(c))
    shot("safety-when")
    # save: ok, then the saved rev changes
    pg.click("ha-menu-panel >> .top-actions button:has-text('Save')")
    time.sleep(0.8)
    if pg.evaluate("window.__panel.store.dirty"): problems.append("still dirty after save")
    shot("saved")
    # save errors: empty name
    pg.click(".irow[data-id=x7y8ff]")
    time.sleep(0.4)
    pg.locator("ha-menu-item-editor input[type=text]").first.fill("")
    time.sleep(0.2)
    pg.click("ha-menu-panel >> .top-actions button:has-text('Save')")
    time.sleep(0.8)
    shot("save-errors")
    if pg.locator("ha-menu-panel >> .banner.err").count() < 1: problems.append("no error banner")
    pg.locator("ha-menu-item-editor input[type=text]").first.fill("Speed")
    # conflict from another window
    pg.evaluate("window.__mock.otherSave()")
    time.sleep(0.5)
    shot("conflict")
    if pg.locator("ha-menu-panel >> .banner.warn").count() < 1: problems.append("no conflict banner")
    pg.click("ha-menu-panel >> .banner.warn button:has-text('Load again')")
    time.sleep(0.6)
    # a confirm dialog (plain) asks first because the draft is dirty
    dlg = pg.locator("ha-menu-panel >> dialog.plain-dialog")
    if dlg.count():
        dlg.locator("button:has-text('Load again')").click()
        time.sleep(0.6)
    if pg.evaluate("window.__panel.store.saved.rev") != "ffff00000000": problems.append("reload after conflict")
    # add from an area
    pg.click("ha-menu-panel >> button:has-text('Add from an area')")
    time.sleep(0.5)
    pg.select_option("ha-menu-panel >> dialog select", "kitchen")
    time.sleep(0.6)
    shot("area-dialog")
    pg.click("ha-menu-panel >> dialog button:has-text('Add group')")
    time.sleep(0.6)
    ids = pg.evaluate("(() => { const s = new Set(); let dup = []; const go = (l) => l.forEach(i => { if (s.has(i.id)) dup.push(i.id); s.add(i.id); go(i.items || []) }); go(window.__panel.store.draft.items); return dup })()")
    if ids: problems.append("duplicate ids after area add: " + str(ids))
    last = pg.evaluate("window.__panel.store.draft.items.at(-1)")
    if last["type"] != "group" or len(last["items"]) != 4: problems.append("area group: " + json.dumps(last)[:300])
    shot("area-added")
    # discard
    pg.click("ha-menu-panel >> .top-actions button:has-text('Discard')")
    time.sleep(0.3)
    pg.locator("ha-menu-panel >> dialog.plain-dialog button:has-text('Discard')").click()
    time.sleep(0.4)
    if pg.evaluate("window.__panel.store.dirty"): problems.append("dirty after discard")
    # card tab: set tile 3 to a child
    pg.click("ha-menu-panel >> button.tab:has-text('Shortcut card')")
    time.sleep(0.6)
    sels = pg.locator("ha-menu-card-tab select")
    sels.nth(2).select_option("a1z9ii")
    time.sleep(0.6)
    tiles = pg.evaluate("window.__panel.store.draft.card.tiles")
    if tiles[-1] != "a1z9ii": problems.append("card tile: " + str(tiles))
    shot("card-tile")
    # settings: token dialog, import
    pg.click("ha-menu-panel >> button.tab:has-text('Settings')")
    time.sleep(0.8)
    pg.click("ha-menu-panel >> button:has-text('Make a watch token')")
    time.sleep(0.3)
    pg.click("ha-menu-panel >> dialog button:has-text('Make the token')")
    time.sleep(0.5)
    shot("token")
    pg.click("ha-menu-panel >> dialog button:has-text('Close')")
    time.sleep(0.3)
    # import an own-format file
    own = {"format": "ha_menu", "version": 1, "integration": "1.0.0", "menu": {"version": 1, "title": "Home", "chips": [], "card": {"tiles": [], "title": ""}, "items": [
        {"id": "imp001", "type": "action", "name": "TV", "tap": {"action": "script.tv"}},
        {"id": "imp002", "type": "toggle", "name": "Light", "entity": "light.kitchen_lights"}]}}
    pg.evaluate("(d) => import('./frontend/components/import-dialog.js').then(m => m.openImportDialog(window.__panel.store, d))", own)
    time.sleep(0.8)
    shot("import")
    pg.click("ha-menu-panel >> dialog button:has-text('Save')")
    time.sleep(0.8)
    n = pg.evaluate("window.__panel.store.saved.menu.items.length")
    if n != 2: problems.append("import save: %s" % n)
    # watches forget
    pg.click("ha-menu-panel >> button.tab:has-text('Watches')")
    time.sleep(0.6)
    pg.locator("ha-menu-watches-tab button:has-text('Forget')").first.click()
    time.sleep(0.3)
    pg.locator("ha-menu-panel >> dialog.plain-dialog button:has-text('Forget')").click()
    time.sleep(0.6)
    if pg.locator("ha-menu-watches-tab tbody tr").count() != 1: problems.append("forget")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context()
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: problems.append("pageerror: " + str(e)[:300]))
    pg.on("console", lambda m: problems.append("console: " + m.text[:300]) if m.type == "error" and "favicon" not in m.text and "404" not in m.text else None)
    which = sys.argv[1:] or ["light", "dark", "narrow", "sk", "flows"]
    if "light" in which: run(pg, "", "light", 1440)
    if "dark" in which: run(pg, "?dark=1", "dark", 1440)
    if "narrow" in which: run(pg, "?narrow=1", "narrow", 400)
    if "sk" in which: run(pg, "?lang=sk&dark=1", "sk", 1440)
    if "flows" in which: flows(pg)
    errs = pg.evaluate("window.__errors")
    b.close()
print("PROBLEMS:", json.dumps(problems + errs, indent=1))
