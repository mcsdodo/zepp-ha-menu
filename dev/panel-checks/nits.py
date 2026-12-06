import json
from common import *
from playwright.sync_api import sync_playwright
R = "window.__p.shadowRoot"
res = []
def ck(n, ok, d=''): res.append((n, bool(ok), d))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx, pg, logs = open_panel(b)
    # 18
    pg.evaluate("""() => { const s = window.__p.store; const m = JSON.parse(JSON.stringify(s.draft)); m.card.tiles = ['a1z9ii']; s.setDraft(m) }""")
    pg.evaluate("window.__p.store.select('g5h7hh')"); pg.wait_for_timeout(800)
    pg.click(f"{P} ha-menu-item-editor .ed-type button:has-text('Info')"); pg.wait_for_timeout(500)
    t1 = pg.evaluate("window.__p.store.draft.card.tiles")
    pg.locator(f"{P} ha-menu-item-editor .undo-bar >> text=Undo").first.click(); pg.wait_for_timeout(500)
    t2 = pg.evaluate("window.__p.store.draft.card.tiles")
    ck('18 undo of a type change restores the tile of a child', t1 == [] and t2 == ['a1z9ii'], [t1, t2])
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(600)
    # 14
    pid = pg.evaluate("(() => { const f = (l) => { for (const it of l) { if (it.pin && ['action','toggle','cover'].includes(it.type)) return it.id; if (it.items) { const x = f(it.items); if (x) return x } } }; return f(window.__p.store.draft.items) })()")
    pg.evaluate(f"window.__p.store.select('{pid}')"); pg.wait_for_timeout(800)
    pg.locator(f"{P} ha-menu-item-editor >> text=Test now...").first.click(); pg.wait_for_timeout(800)
    ty = pg.evaluate("(() => { const f = (r) => { for (const d of r.querySelectorAll('ha-dialog, dialog')) { const i = d.querySelector('input'); if (i) return [i.type, i.inputMode] } return null }; return f(window.__p.shadowRoot) })()")
    ck('14 test dialog PIN input is a password', ty and ty[0] == 'password' and ty[1] == 'numeric', [pid, ty])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    # 16
    modurl = pg.evaluate("performance.getEntriesByType('resource').map(r=>r.name).find(n => n.includes('/components/template-field.js'))")
    pg.evaluate("(u) => import(u).then(m => { const el = m.templateWithPreview({ store: window.__p.store, label: 'x', value: '{{ 2.0 }}', mode: 'text' }); el.id = 'tt'; window.__p.shadowRoot.appendChild(el) })", modurl)
    pg.wait_for_timeout(3000)
    out = pg.evaluate(f"{R}.querySelector('#tt .tpl-out').textContent")
    ck('16 template preview shows 2.0 as the watch does', out == '2.0', out)
    pg.evaluate(f"{R}.querySelector('#tt').remove()")
    ck('no console errors', not logs, logs)
    for r in res: print(('PASS ' if r[1] else 'FAIL ') + r[0], '' if r[1] else r[2])
    b.close()
