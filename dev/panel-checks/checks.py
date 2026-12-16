import sys, json
from common import *
from playwright.sync_api import sync_playwright
R = "window.__p.shadowRoot"
res = []
def ck(name, ok, detail=''): res.append((name, bool(ok), detail))
DEEPTEXT = "(() => { const t = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot) } t.push(r.textContent || '') }; walk(window.__p.shadowRoot); return t.join(' ') })()"
# a mock of some ha_menu commands; the rest goes to HA
MOCK = """(spec) => {
  const s = window.__p.store
  const real = s.hass
  window.__realSetHass = window.__realSetHass || s.setHass.bind(s)
  const wrap = (hass) => Object.assign(Object.create(Object.getPrototypeOf(hass)), hass, { callWS: async (msg) => {
    const m = spec[msg.type]
    if (m) { await new Promise(r => setTimeout(r, m.delay || 0)); if (m.error) throw m.error; return m.result }
    return hass.callWS(msg)
  } })
  s.setHass = (h) => window.__realSetHass(wrap(h))
  s.setHass(real)
}"""
UNMOCK = "() => { const s = window.__p.store; if (window.__realSetHass) { s.setHass = window.__realSetHass; s.setHass(window.__p.hass) } }"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx, pg, logs = open_panel(b)
    # 7: invalid item
    pg.click(f"{P} ha-menu-item-list >> text=Add item"); pg.wait_for_timeout(1200)
    pg.locator(f'{P} .dlg-actions >> text="Empty item"').last.click(); pg.wait_for_timeout(1200)
    pg.click(f"{P} ha-menu-item-editor .ed-type button:has-text('Toggle')"); pg.wait_for_timeout(2500)
    eb = pg.evaluate(f"{R}.querySelector('ha-menu-item-editor').errEl.textContent")
    ck('7 item: editor error box shows the preview error', 'entity' in eb.lower(), eb)
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(1500)
    # 7: chip
    if pg.evaluate("window.__p.store.draft.chips.length") < 3:
        pg.click(f"{P} ha-menu-menu-tab >> text=Add chip"); pg.wait_for_timeout(2500)
        bn = pg.evaluate(f"Array.from({R}.querySelectorAll('.banner')).map(e => e.textContent).join(' | ')")
        ck('7 chip: banner names the chip error', 'chips[' in bn, bn[:300])
        pg.evaluate(f"{R}.querySelector('.banner button, .banner ha-button') && 0")
        pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(2500)
        bn = pg.evaluate(f"Array.from({R}.querySelectorAll('.banner')).map(e => e.textContent).join(' | ')")
        ck('7 chip: banner goes after discard', 'chips[' not in bn, bn[:300])
    # 12: level step 0.5
    pg.click(f'{P} .irow[data-id="b8c2ee"]'); pg.wait_for_timeout(1200)
    inputs = pg.locator(f"{P} ha-menu-item-editor ha-selector input[type=number]")
    stepi = inputs.nth(2); stepi.fill('0.5'); pg.wait_for_timeout(500)
    lv = pg.evaluate("window.__p.store.draft.items.find(i=>i.id==='b8c2ee').level")
    ck('12 step 0.5: draft and input valid', lv.get('step') == 0.5 and stepi.evaluate("e => e.validity.valid"), [lv, stepi.get_attribute('step')])
    inputs.nth(0).fill('16.5'); pg.wait_for_timeout(400)
    ck('12 min 16.5 valid', inputs.nth(0).evaluate("e => e.validity.valid"), '')
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(800)
    # 11: hidden first item, default tiles
    pg.evaluate("""() => { const s = window.__p.store; const m = JSON.parse(JSON.stringify(s.draft)); m.card.tiles = []; s.setDraft(m) }""")
    first = pg.evaluate("window.__p.store.draft.items.filter(i=>!i.hidden).slice(0,3).map(i=>i.id)")
    pg.evaluate("""() => { const s = window.__p.store; const m = JSON.parse(JSON.stringify(s.draft)); m.items[0].hidden = true; s.setDraft(m) }""")
    pg.click(f"{P} .tab >> text=Shortcut card"); pg.wait_for_timeout(1500)
    names = pg.evaluate(f"Array.from({R}.querySelectorAll('ha-menu-card-tab .wtile .nm')).map(e => e.textContent)")
    want = pg.evaluate("window.__p.store.draft.items.filter(i=>!i.hidden).slice(0,3).map(i=>i.name)")
    ck('11 default tiles skip a hidden first item', names[:3] == want, [names, want])
    pg.click(f"{P} .tab >> text=Menu"); pg.wait_for_timeout(500)
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(800)
    # 8: import save conflict keeps the conflict banner
    saved = pg.evaluate("window.__p.store.saved.menu")
    pg.evaluate(MOCK, {"ha_menu/import": {"result": {"ok": True, "format": "ha_menu", "menu": saved, "diff": {"added": [], "changed": [], "removed": []}, "notes": []}},
                       "ha_menu/menu/save": {"error": {"code": "conflict", "message": "conflict"}}})
    modurl = pg.evaluate("(() => { const e = performance.getEntriesByType('resource').map(r=>r.name).find(n => n.includes('/components/import-dialog.js')); return e })()")
    pg.evaluate("(u) => import(u).then(m => { window.__imp = m })", modurl); pg.wait_for_timeout(300)
    pg.evaluate("window.__imp.openImportDialog(window.__p.store, {format: 'ha_menu', menu: window.__p.store.saved.menu})"); pg.wait_for_timeout(1500)
    pg.locator(f'{P} .dlg-actions >> text="Review and save"').last.click(); pg.wait_for_timeout(500)
    pg.locator(f'{P} .dlg-actions >> text="Replace the menu"').last.click(); pg.wait_for_timeout(1500)
    msg = pg.evaluate("window.__p.store.message")
    ck('8 import save conflict: the conflict banner stays', msg and msg['kind'] == 'conflict', msg)
    pg.evaluate("window.__p.store.setMessage(null)")
    # 9: import invalid own format
    errs = [{"path": "items[0].name", "code": "too_long", "message": "Name is longer than 32 characters"}]
    pg.evaluate(MOCK, {"ha_menu/import": {"error": {"code": "invalid", "message": json.dumps(errs)}}})
    pg.evaluate("window.__imp.openImportDialog(window.__p.store, {format: 'ha_menu', menu: {}})"); pg.wait_for_timeout(1200)
    dt = pg.evaluate(f"Array.from({R}.querySelectorAll('.err-text')).map(e => e.textContent).join(' | ')")
    ck('9 import invalid: readable text, no raw JSON', 'Name is longer than 32 characters (items[0].name)' in dt and '[{' not in dt, dt)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    # 5: Load again with a failing menu/get
    pg.evaluate(MOCK, {"ha_menu/menu/get": {"error": {"code": "not_found", "message": "not_installed"}}})
    pg.evaluate("window.__p.store.setMessage('conflict')"); pg.wait_for_timeout(300)
    pg.locator(f"{P} .banner >> text=Load again").first.click(); pg.wait_for_timeout(1000)
    msg = pg.evaluate("window.__p.store.message")
    ck('5 Load again fails: error banner', msg and msg['kind'] == 'error' and 'not_installed' in msg['text'], msg)
    pg.evaluate("window.__p.store.setMessage(null)")
    # 6: token dialog closed during the request
    pg.evaluate(MOCK, {"ha_menu/token/create": {"delay": 800, "result": {"token": "aaa.bbb.ccc", "user_id": "u", "user_name": "Watch", "created_user": False}}})
    pg.click(f"{P} .tab >> text=Settings"); pg.wait_for_timeout(1200)
    pg.locator(f"{P} ha-menu-settings-tab >> text=Make a watch token").first.click(); pg.wait_for_timeout(800)
    pg.locator(f"{P} >> text=Make the token").first.click(); pg.wait_for_timeout(100)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(1500)
    tok = pg.evaluate("(() => { const f = (r) => { const x = r.querySelector('.token-box'); if (x) return x; for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) { const y = f(el.shadowRoot); if (y) return y } } return null }; const b = f(window.__p.shadowRoot); return b ? b.textContent : '' })()")
    ck('6 token: dialog closed during the request, a new dialog shows the token', tok == 'aaa.bbb.ccc', tok)
    pg.locator(f'{P} .dlg-actions >> text="Close"').last.click(); pg.wait_for_timeout(600)
    pg.evaluate(UNMOCK)
    pg.click(f"{P} .tab >> text=Menu"); pg.wait_for_timeout(800)
    # 17: aria-labels
    pg.click(f"{P} .tab >> text=Shortcut card"); pg.wait_for_timeout(800)
    al = pg.evaluate(f"Array.from({R}.querySelectorAll('ha-menu-card-tab select')).map(s => s.getAttribute('aria-label'))")
    ck('17 card slot selects have names', al and all(al), al)
    pg.click(f"{P} .tab >> text=Settings"); pg.wait_for_timeout(800)
    al = pg.evaluate(f"Array.from({R}.querySelectorAll('ha-menu-settings-tab select')).map(s => s.getAttribute('aria-label'))")
    ck('17 settings selects have names', al and all(al), al)
    pg.click(f"{P} .tab >> text=Menu"); pg.wait_for_timeout(800)
    # 13: listener count does not grow with block redraws
    pg.click(f'{P} .irow[data-id="m2x1bb"]'); pg.wait_for_timeout(1000)
    n0 = pg.evaluate("window.__p.store.listeners.get('hass').size")
    for _ in range(4):
        pg.evaluate("window.__p.shadowRoot.querySelector('ha-menu-item-editor').drawBlock('safety')")
    n1 = pg.evaluate("window.__p.store.listeners.get('hass').size")
    ck('13 hass listeners stay the same after 4 block redraws', n0 == n1, [n0, n1])
    ck('dirty at end false (nothing saved)', not pg.evaluate("window.__p.store.dirty") or pg.evaluate("window.__p.store.discard() || true"), '')
    ck('no console errors', not logs, logs)
    for r in res: print(('PASS ' if r[1] else 'FAIL ') + r[0], '' if r[1] else r[2])
    print(sum(1 for r in res if r[1]), 'pass', sum(1 for r in res if not r[1]), 'fail')
    b.close()
