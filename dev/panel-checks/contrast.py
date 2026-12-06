import os, sys, json
from common import *
from playwright.sync_api import sync_playwright
JS = """() => {
  const R = window.__p.shadowRoot
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
  const parse = (s) => { const m = s.match(/[\\d.]+/g).map(Number); return m }
  const L = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
  const blend = (fg, bg) => fg.length > 3 && fg[3] < 1 ? [0,1,2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])) : fg.slice(0, 3)
  const cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const card = parse(getComputedStyle(R.querySelector('ha-menu-item-list .card')).backgroundColor)
  const out = { dark: window.__p.hasAttribute('dark'), card: card.join(','), subs: {}, pills: {} }
  for (const el of R.querySelectorAll('.irow .sub')) {
    const c = getComputedStyle(el).color
    out.subs[c] = cr(parse(c), card).toFixed(2)
  }
  const tmp = document.createElement('div'); tmp.className = 'card'
  for (const k of ['ok', 'on', 'bad', 'err']) { const sp = document.createElement('span'); sp.className = 'pill c-' + k; sp.textContent = k; tmp.appendChild(sp) }
  R.appendChild(tmp)
  for (const sp of tmp.children) { const cs = getComputedStyle(sp); const bg = blend(parse(cs.backgroundColor), card); out.pills[sp.className] = cr(parse(cs.color), bg).toFixed(2) }
  tmp.remove()
  return out
}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for dark in (False, True):
        ctx, pg, logs = open_panel(b, scheme='dark' if dark else 'light', dark=dark)
        pg.wait_for_timeout(1500)
        print(json.dumps(pg.evaluate(JS)), logs)
        ctx.close()
    ctx, pg, logs = open_panel(b, w=400, h=860)
    pg.evaluate("window.__p.store.update(m => { const c = JSON.parse(JSON.stringify(m)); c.title = c.title + 'x'; return c })")
    pg.wait_for_timeout(800)
    print('400px header', pg.evaluate("Math.round(window.__p.shadowRoot.querySelector('.top').getBoundingClientRect().height)"), 'scrollW', pg.evaluate("document.documentElement.scrollWidth"))
    pg.screenshot(path=os.path.join(os.environ.get('HA_MENU_DEV') or os.path.expanduser('~/.cache/zepp-ha-menu'), 'shots', 'narrow.png'))
    pg.evaluate("window.__p.store.discard()")
    b.close()
