import sys, json
from common import *
from playwright.sync_api import sync_playwright
simple = 'simple' in sys.argv
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx, pg, logs = open_panel(b, h=2400, simple=simple)
    ids = lambda: pg.evaluate("window.__p.store.draft.items.map(i=>i.id)")
    names = lambda: pg.evaluate("window.__p.store.draft.items.map(i=>i.name)")
    items = ids()
    print('top', names())
    gid = pg.evaluate("(window.__p.store.draft.items.find(i => i.type==='group' && (i.items||[]).length>1)||{}).id")
    gi = items.index(gid)
    pg.click(f'{P} .irow[data-id="{gid}"] button[aria-expanded]')
    pg.wait_for_timeout(400)
    kids = pg.evaluate("Array.from(window.__p.shadowRoot.querySelector('ha-menu-item-list .list').children).map(e => e.className)")
    print('children of top list', set(kids), len(kids), 'items', len(items))
    def drag(src_id, dst_id, y=5):
        src = pg.locator(f'{P} .irow[data-id="{src_id}"] .handle')
        dst = pg.locator(f'{P} .irow[data-id="{dst_id}"]')
        src.drag_to(dst, target_position={'x': 20, 'y': y})
        pg.wait_for_timeout(800)
    res = []
    # 1. the row after the open group to the top
    src = items[gi+1] if gi+1 < len(items) else items[gi-1]
    drag(src, items[0])
    res.append(('row after open group -> top', ids()[0] == src, ids()[:4]))
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(500)
    if not pg.evaluate(f"!!window.__p.shadowRoot.querySelector('.irow[data-id=\"{gid}\"] button[aria-expanded=true]')"):
        pg.click(f'{P} .irow[data-id="{gid}"] button[aria-expanded]'); pg.wait_for_timeout(300)
    # 2. the last row to the top
    drag(items[-1], items[0])
    res.append(('last row -> top', ids()[0] == items[-1], ids()[:4]))
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(500)
    if not pg.evaluate(f"!!window.__p.shadowRoot.querySelector('.irow[data-id=\"{gid}\"] button[aria-expanded=true]')"):
        pg.click(f'{P} .irow[data-id="{gid}"] button[aria-expanded]'); pg.wait_for_timeout(300)
    # 3. the open group itself to the top
    if gi != 0:
        drag(gid, items[0])
        g = pg.evaluate(f"window.__p.store.draft.items[0]")
        orig = pg.evaluate(f"window.__p.store.saved.menu.items[{gi}]")
        res.append(('open group -> top, children kept', ids()[0] == gid and g['items'] == orig['items'], ids()[:4]))
        pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(500)
    if not pg.evaluate(f"!!window.__p.shadowRoot.querySelector('.irow[data-id=\"{gid}\"] button[aria-expanded=true]')"):
        pg.click(f'{P} .irow[data-id="{gid}"] button[aria-expanded]'); pg.wait_for_timeout(300)
    # 4. nested: last child to the first child place
    ch = pg.evaluate(f"window.__p.store.draft.items[{gi}].items.map(i=>i.id)")
    drag(ch[-1], ch[0])
    now = pg.evaluate(f"window.__p.store.draft.items[{gi}].items.map(i=>i.id)")
    res.append(('nested: last child -> first', now[0] == ch[-1] and sorted(now) == sorted(ch) and ids() == items, now))
    pg.evaluate("window.__p.store.discard()"); pg.wait_for_timeout(500)
    for r in res: print(('PASS ' if r[1] else 'FAIL ') + r[0], r[2])
    print('sortable present', pg.evaluate("!!window.__p.shadowRoot.querySelector('ha-sortable')"))
    print('dirty at end', pg.evaluate("window.__p.store.dirty"), 'logs', logs)
    b.close()
