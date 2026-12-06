import json
from common import *
from playwright.sync_api import sync_playwright
from checks_mock import MOCK, UNMOCK
R = "window.__p.shadowRoot"
res = []
def ck(n, ok, d=''): res.append((n, bool(ok), d))
TOK = "(() => { const out = []; const f = (r) => { for (const x of r.querySelectorAll('.token-box')) out.push(x.textContent); for (const el of r.querySelectorAll('*')) { if (el.shadowRoot) f(el.shadowRoot) } }; f(window.__p.shadowRoot); return out })()"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx, pg, logs = open_panel(b)
    pg.evaluate(f"{R}.querySelector('ha-menu-item-list .list-foot [data-ctl=add]').focus()")
    a0 = pg.evaluate(f"({R}.activeElement || {{}}).dataset ? {R}.activeElement.dataset.ctl : 'none'")
    pg.wait_for_timeout(11500)
    a1 = pg.evaluate(f"{R}.activeElement && {R}.activeElement.dataset ? {R}.activeElement.dataset.ctl : 'doc:' + document.activeElement.tagName")
    ck('4 foot: focus on "Add item" kept after 11 s', a0 == 'add' and a1 == 'add', [a0, a1])
    pg.click(f"{P} .tab >> text=Settings"); pg.wait_for_timeout(1200)
    for delay, wait in ((150, 30), (400, 300), (900, 200)):
        pg.evaluate(MOCK, {"ha_menu/token/create": {"delay": delay, "result": {"token": "t%d.b.c" % delay, "user_id": "u", "user_name": "Watch", "created_user": False}}})
        pg.locator(f"{P} ha-menu-settings-tab >> text=Make a watch token").first.click(); pg.wait_for_timeout(800)
        pg.locator(f"{P} >> text=Make the token").first.click(); pg.wait_for_timeout(wait)
        pg.keyboard.press('Escape')
        op = pg.evaluate("(() => { const d = Array.from(window.__p.shadowRoot.querySelectorAll('ha-dialog')).pop(); return d ? d.open : 'none' })()")
        pg.wait_for_timeout(delay + 1200)
        toks = pg.evaluate(TOK)
        ck('6 token answer %d ms, Escape after %d ms: token shows (open right after Escape: %s)' % (delay, wait, op), ("t%d.b.c" % delay) in toks, toks)
        for _ in range(3):
            if pg.locator(f'{P} .dlg-actions >> text="Close"').count():
                pg.locator(f'{P} .dlg-actions >> text="Close"').last.click(); pg.wait_for_timeout(600)
    pg.evaluate(UNMOCK)
    # None template
    modurl = pg.evaluate("performance.getEntriesByType('resource').map(r=>r.name).find(n => n.includes('/components/template-field.js'))")
    pg.evaluate("(u) => import(u).then(m => { const el = m.templateWithPreview({ store: window.__p.store, label: 'x', value: '{{ none }}', mode: 'text' }); el.id = 'tt'; window.__p.shadowRoot.appendChild(el) })", modurl)
    pg.wait_for_timeout(3000)
    out = pg.evaluate(f"{R}.querySelector('#tt .tpl-out').textContent")
    ck('16 none template shows None', out == 'None', out)
    pg.evaluate(f"{R}.querySelector('#tt').remove()")
    ck('no console errors', not logs, logs)
    for r in res: print(('PASS ' if r[1] else 'FAIL ') + r[0], '' if r[1] else r[2])
    b.close()
