import sys, json
from common import *
from playwright.sync_api import sync_playwright
simple = 'simple' in sys.argv
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx, pg, logs = open_panel(b, h=2000, simple=simple)
    R = "window.__p.shadowRoot"
    ids = lambda: pg.evaluate("window.__p.store.draft.items.map(i=>i.id)")
    act = lambda: pg.evaluate(f"(() => {{ const a = {R}.activeElement; if (!a) return 'none:' + document.activeElement.tagName; const r = a.closest('.irow'); return (r ? r.dataset.id : '?') + '/' + (a.dataset.ctl || a.className) }})()")
    items = ids()
    a = items[1]
    res = []
    pg.evaluate(f"{R}.querySelector('.irow[data-id=\"{a}\"] [data-ctl=down]').focus()")
    for k in ('Enter', ' ', 'Enter'):
        pg.keyboard.press(k); pg.wait_for_timeout(300)
    res.append(('Enter, Space, Enter on down: 3 places down', ids().index(a) == 4, ids()[:6]))
    res.append(('focus stays on the down button', act() == a + '/down', act()))
    pg.keyboard.press('Shift+Tab'); pg.wait_for_timeout(100)
    res.append(('Shift+Tab -> up button', act() == a + '/up', act()))
    for _ in range(5):
        pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    res.append(('Enter on up 5x: at top', ids()[0] == a, ids()[:3]))
    res.append(('up disabled at top: focus falls back to the row', act() == a + '/irow' or act().startswith(a + '/irow'), act()))
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(500)
    gid = pg.evaluate("(window.__p.store.draft.items.find(i => i.type==='group')||{}).id")
    pg.evaluate(f"{R}.querySelector('.irow[data-id=\"{gid}\"] [data-ctl=exp]').focus()")
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    res.append(('Enter on the open button opens the group', pg.evaluate(f"{R}.querySelector('.irow[data-id=\"{gid}\"] [data-ctl=exp]').getAttribute('aria-expanded')") == 'true', act()))
    res.append(('focus stays on the open button', act() == gid + '/exp', act()))
    row = items[3]
    pg.evaluate(f"{R}.querySelector('.irow[data-id=\"{row}\"]').focus()")
    pg.keyboard.press('Enter'); pg.wait_for_timeout(400)
    res.append(('Enter on a row selects it', pg.evaluate("window.__p.store.selectedId") == row, pg.evaluate("window.__p.store.selectedId")))
    res.append(('focus stays on the row after select', act().startswith(row + '/irow'), act()))
    pg.evaluate(f"{R}.querySelector('.irow[data-id=\"{row}\"] [data-ctl=up]').focus()")
    pg.wait_for_timeout(11500)
    res.append(('focus kept after a preview tick (11 s)', act() == row + '/up', act()))
    for r in res: print(('PASS ' if r[1] else 'FAIL ') + r[0], r[2])
    print('dirty', pg.evaluate("window.__p.store.dirty"), 'logs', logs)
    pg.evaluate("window.__p.store.discard()")
    b.close()
