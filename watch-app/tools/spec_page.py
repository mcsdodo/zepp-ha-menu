"""HA Menu: the specification page (the artifact, link in ha-app/CLAUDE.md).

    python3 -I ha-app/tools/spec_page.py [OUT.html]

Default OUT: ~/.cache/ha-app/spec.html (outside the repository).

Sources, both in ha-app/spec/ (the source of truth):
  - SPEC.md       the text. Markers on their own line: <!-- hero -->, <!-- screens -->, <!-- arch -->.
  - screens.json  the screen mockups. This script draws each one as a round 480 x 480 watch
                  screen in SVG. Coordinates are screen pixels; the bezel adds PAD on each side.
Edit those two files, not the page. Publish OUT to the artifact URL in ha-app/CLAUDE.md.
"""
import html
import json
import math
import os
import re
import sys

import markdown

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
SPEC = os.path.join(APP, 'spec', 'SPEC.md')
SCREENS = os.path.join(APP, 'spec', 'screens.json')
OUT = sys.argv[1] if len(sys.argv) > 1 else '~/.cache/ha-app/spec.html'

DATA = json.load(open(SCREENS, encoding='utf-8'))
ACC = DATA['accent']
TONE = {'ok': '#3ddc84', 'bad': '#ff5a52', 'on': ACC, 'muted': '#8d939a', 'plain': '#ffffff', 'accent': ACC}
R = 240          # screen radius, px
PAD = 14         # bezel width around the screen
CX = R + PAD     # center in SVG coordinates
FONT = 'Inter, system-ui, sans-serif'

# 24 x 24 stroke icons
ICON = {
    'garage': '<path d="M3 10.5 12 4l9 6.5V20H3z"/><path d="M7 13.5h10M7 16.5h10M7 19.5h10"/>',
    'car': '<path d="M4 16.5v-4.5l2.2-5h11.6l2.2 5v4.5z"/><path d="M4 12h16"/><circle cx="7.5" cy="16.8" r="1.7"/><circle cx="16.5" cy="16.8" r="1.7"/>',
    'door': '<path d="M6 3h12v18H6z"/><circle cx="15" cy="12.5" r="1.1"/><path d="M3 21h18"/>',
    'tv': '<path d="M3 6h18v11H3z"/><path d="M9 20.5h6M12 17v3.5"/>',
    'bulb': '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.4 10.9V15.5h6.8v-1.6A6 6 0 0 0 12 3z"/>',
    'lock': '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
}


def esc(s):
    return html.escape(str(s), quote=True)


def icon(name, x, y, size, color, width=2.0):
    k = size / 24.0
    return ('<g transform="translate(%.1f %.1f) scale(%.3f)" fill="none" stroke="%s" stroke-width="%.2f" '
            'stroke-linecap="round" stroke-linejoin="round">%s</g>') % (x, y, k, color, width / k, ICON[name])


def text(x, y, s, size, color, weight=400, anchor='start'):
    return '<text x="%.1f" y="%.1f" font-size="%d" font-weight="%d" fill="%s" text-anchor="%s">%s</text>' % (
        x, y, size, weight, color, anchor, esc(s))


def frame(body, label):
    """A round watch: bezel, black screen, the body clipped to the screen."""
    d = 2 * CX
    cid = 'c' + re.sub(r'\W', '', label)
    return ('<svg class="watch" viewBox="0 0 %d %d" role="img" aria-label="%s" font-family="%s">'
            '<defs><clipPath id="%s"><circle cx="%d" cy="%d" r="%d"/></clipPath></defs>'
            '<circle cx="%d" cy="%d" r="%d" fill="#1c1e21" stroke="#3a3d42" stroke-width="2"/>'
            '<circle cx="%d" cy="%d" r="%d" fill="#000"/>'
            '<g clip-path="url(#%s)">%s</g></svg>') % (
        d, d, esc(label), FONT, cid, CX, CX, R, CX, CX, CX - 1, CX, CX, R, cid, body)


def right_part(kind, x, y, h, style):
    cy = y + h / 2
    if kind in ('toggle-on', 'toggle-off'):
        on = kind == 'toggle-on'
        return ('<rect x="%.1f" y="%.1f" width="56" height="32" rx="16" fill="%s"/>'
                '<circle cx="%.1f" cy="%.1f" r="12" fill="%s"/>') % (
            x - 56, cy - 16, ACC if on else '#3a3d42', x - 16 if on else x - 40, cy, '#fff' if on else '#9aa0a6')
    if kind == 'chev':
        return '<path d="M%.1f %.1fl9 10-9 10" fill="none" stroke="#9aa0a6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' % (x - 18, cy - 10)
    if kind == 'check':
        return ('<circle cx="%.1f" cy="%.1f" r="17" fill="%s"/><path d="M%.1f %.1fl6 6 11-12" fill="none" stroke="#000" '
                'stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>') % (x - 20, cy, TONE['ok'], x - 29, cy)
    if kind == 'x':
        return ('<circle cx="%.1f" cy="%.1f" r="17" fill="%s"/><path d="M%.1f %.1fl12 12M%.1f %.1fl-12 12" stroke="#000" '
                'stroke-width="3.5" stroke-linecap="round"/>') % (x - 20, cy, TONE['bad'], x - 26, cy - 6, x - 14, cy - 6)
    if kind == 'spin':
        return arc(x - 20, cy, 14, 0, 270, ACC, 4)
    if kind == 'ring':
        return ('<circle cx="%.1f" cy="%.1f" r="16" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="4"/>%s'
                '<text x="%.1f" y="%.1f" font-size="15" font-weight="700" fill="#000" text-anchor="middle">3</text>') % (
            x - 20, cy, arc(x - 20, cy, 16, 0, 240, '#000', 4), x - 20, cy + 5.5)
    return ''


def arc(cx, cy, r, a0, a1, color, w):
    p0 = (cx + r * math.sin(math.radians(a0)), cy - r * math.cos(math.radians(a0)))
    p1 = (cx + r * math.sin(math.radians(a1)), cy - r * math.cos(math.radians(a1)))
    big = 1 if (a1 - a0) > 180 else 0
    return '<path d="M%.1f %.1fA%d %d 0 %d 1 %.1f %.1f" fill="none" stroke="%s" stroke-width="%d" stroke-linecap="round"/>' % (
        p0[0], p0[1], r, r, big, p1[0], p1[1], color, w)


def row(r, y):
    x, w, h = PAD + 52, 2 * R - 104, 78
    style = r.get('style', 'normal')
    fill, stroke = '#16181b', 'none'
    name_c, sub_c = '#ffffff', TONE[r.get('tone', 'muted')]
    if style == 'confirm':
        fill, name_c, sub_c = ACC, '#000', '#000'
    elif style == 'done':
        stroke = TONE['ok']
    elif style == 'error':
        stroke = TONE['bad']
    out = ['<g%s>' % (' opacity=".42"' if style == 'dim' else '')]
    out.append('<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="24" fill="%s" stroke="%s" stroke-width="2.5"/>' % (x, y, w, h, fill, stroke))
    ic = '#000' if style == 'confirm' else (sub_c if r.get('tone') in ('ok', 'bad', 'on') else '#d6d9dc')
    bg = 'rgba(0,0,0,.14)' if style == 'confirm' else '#24272b'
    out.append('<circle cx="%.1f" cy="%.1f" r="25" fill="%s"/>' % (x + 40, y + h / 2, bg))
    out.append(icon(r['icon'], x + 26, y + h / 2 - 14, 28, ic))
    tx = x + 78
    out.append(text(tx, y + 34, r['name'], 25, name_c, 600))
    sx = tx
    if r.get('lead') == 'lock':
        out.append(icon('lock', tx, y + 45, 17, sub_c, 2.4))
        sx += 22
    out.append(text(sx, y + 61, r['sub'], 19, sub_c, 500))
    out.append(right_part(r.get('right', 'none'), x + w - 14, y, h, style))
    out.append('</g>')
    return ''.join(out)


def head(s):
    out, y = [], 76
    if s.get('back'):
        out.append('<path d="M%.1f %.1fl-9 10 9 10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' % (CX - 118, y - 19))
        out.append(text(CX + 12, y, s['title'], 27, '#fff', 700, 'middle'))
    else:
        out.append(text(CX, y, s['title'], 30, '#fff', 700, 'middle'))
    y += 28
    note = s.get('note')
    if s.get('banner'):
        out.append('<rect x="%.1f" y="%.1f" width="250" height="30" rx="15" fill="#b3261e"/>' % (CX - 125, y - 18))
        out.append(text(CX, y + 3, s['banner'], 17, '#fff', 600, 'middle'))
        y += 32
    if note and note != 'fresh':
        out.append(text(CX, y + 2, note, 17, '#9aa0a6', 500, 'middle'))
        y += 22
    return ''.join(out), y + 8


def screen_svg(s):
    kind = s.get('kind', 'list')
    if kind == 'phone':
        return phone_svg(s)
    if kind == 'loading':
        body = text(CX, 120, s['title'], 30, '#fff', 700, 'middle')
        body += '<circle cx="%d" cy="%d" r="34" fill="none" stroke="#24272b" stroke-width="7"/>' % (CX, CX)
        body += arc(CX, CX, 34, 20, 130, ACC, 7)
        body += text(CX, CX + 80, 'Načítavam...', 24, '#9aa0a6', 500, 'middle')
        return frame(body, s['name'])
    if kind == 'card':
        return frame(card_body(s), s['name'])
    if kind == 'cover':
        return frame(cover_body(s), s['name'])
    body, y = head(s)
    for r in s['rows']:
        body += row(r, y)
        y += 88
    return frame(body, s['name'])


def card_body(s):
    out = [text(CX, 92, 'Skratky', 22, '#9aa0a6', 600, 'middle')]
    x0, y0, w, h = PAD + 58, 116, 2 * R - 116, 262
    out.append('<rect x="%.1f" y="%d" width="%d" height="%d" rx="30" fill="#141619"/>' % (x0, y0, w, h))
    out.append(text(x0 + 22, y0 + 34, 'HA Menu', 18, '#d6d9dc', 600))
    out.append(text(x0 + w - 22, y0 + 34, 'pred 2 min', 16, '#8d939a', 500, 'end'))
    tw, th = (w - 44 - 12) / 2.0, 92
    for i, t in enumerate(s['tiles']):
        tx = x0 + 22 + (i % 2) * (tw + 12)
        ty = y0 + 52 + (i // 2) * (th + 12)
        c = TONE[t['tone']]
        out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%d" rx="18" fill="#22252a"/>' % (tx, ty, tw, th))
        out.append(icon(t['icon'], tx + 14, ty + 14, 24, c if t['tone'] != 'muted' else '#d6d9dc'))
        out.append(text(tx + 46, ty + 33, t['sub'], 15, c, 500))
        out.append(text(tx + 14, ty + 72, t['name'], 18, '#fff', 600))
    out.append(text(CX, y0 + h + 44, 'Upraviť', 20, '#9aa0a6', 500, 'middle'))
    return ''.join(out)


def cover_body(s):
    out = ['<path d="M%.1f %.1fl-9 10 9 10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' % (CX - 70, 57),
           text(CX + 10, 76, s['title'], 30, '#fff', 700, 'middle'),
           '<circle cx="%d" cy="%d" r="62" fill="#122a1c"/>' % (CX, 186),
           icon('garage', CX - 36, 150, 72, TONE['ok'], 2.2),
           text(CX, 292, s['state'], 34, TONE['ok'], 700, 'middle')]
    for i, (dx, k) in enumerate(((-118, 'up'), (0, 'stop'), (118, 'down'))):
        bx, by = CX + dx, 382
        out.append('<circle cx="%d" cy="%d" r="44" fill="%s"/>' % (bx, by, '#2a1513' if k == 'stop' else '#1d2024'))
        if k == 'stop':
            out.append('<rect x="%d" y="%d" width="28" height="28" rx="5" fill="%s"/>' % (bx - 14, by - 14, TONE['bad']))
        else:
            d = -1 if k == 'up' else 1
            out.append('<path d="M%d %dl14 %d 14 %d" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' % (
                bx - 14, by + 7 * d * -1, 14 * d, -14 * d))
    return ''.join(out)


def phone_svg(s):
    W, H = 300, 520
    out = ['<svg class="phone" viewBox="0 0 %d %d" role="img" aria-label="%s" font-family="%s">' % (W, H, esc(s['name']), FONT),
           '<rect x="1" y="1" width="%d" height="%d" rx="38" fill="#0f1113" stroke="#3a3d42" stroke-width="2"/>' % (W - 2, H - 2),
           '<rect x="%d" y="14" width="80" height="18" rx="9" fill="#000"/>' % (W / 2 - 40),
           text(24, 74, 'HA Menu', 24, '#fff', 700), text(24, 98, 'Nastavenia', 15, '#9aa0a6', 500)]
    y = 124
    for label, value in s['fields']:
        out.append(text(24, y, label, 13, '#9aa0a6', 600))
        out.append('<rect x="24" y="%d" width="%d" height="38" rx="10" fill="#1b1e21" stroke="#34383d"/>' % (y + 8, W - 48))
        out.append(text(36, y + 33, value, 14, '#e6e8ea' if not value.startswith('(') else '#6d7379', 500))
        y += 66
    out.append('<rect x="24" y="%d" width="%d" height="44" rx="22" fill="%s"/>' % (y + 4, W - 48, ACC))
    out.append(text(W / 2, y + 32, 'Test', 17, '#000', 700, 'middle'))
    out.append('<circle cx="34" cy="%d" r="7" fill="%s"/>' % (y + 78, TONE['ok']))
    out.append(text(50, y + 83, s['result'], 15, TONE['ok'], 600))
    out.append('</svg>')
    return ''.join(out)


def md_inline(s):
    s = esc(s)
    return re.sub(r'`([^`]+)`', r'<code>\1</code>', s)


def screens_html():
    out = ['<div class="screens">']
    for s in DATA['screens']:
        tag = '<span class="later">later</span>' if s.get('later') else ''
        out.append('<article class="scr" id="screen-%s"><div class="pic">%s</div><div class="txt"><h3>%s %s</h3>%s</div></article>' % (
            esc(s['id']), screen_svg(s), esc(s['name']), tag, ''.join('<p>%s</p>' % md_inline(t) for t in s['text'])))
    out.append('</div>')
    return ''.join(out)


def hero_html():
    picks = [s for s in DATA['screens'] if s.get('hero')]
    return '<div class="hero">%s</div>' % ''.join(
        '<figure>%s<figcaption>%s</figcaption></figure>' % (screen_svg(s), esc(s['name'])) for s in picks)


def arch_html():
    node = lambda t, sub, items, cls='': '<div class="node %s"><b>%s</b><span>%s</span><ul>%s</ul></div>' % (
        cls, t, sub, ''.join('<li>%s</li>' % i for i in items))
    link = lambda t, sub: '<div class="link"><span>%s</span><i></i><small>%s</small></div>' % (t, sub)
    return ('<div class="arch">' +
            node('T-Rex 3 Pro', 'Device App', ['pages: home, group', 'cache in <code>localStorage</code>', 'sends item <code>path</code> only']) +
            link('Bluetooth', 'messaging') +
            node('Phone', 'Zepp App', ['Side Service: all HTTP', 'Settings App: address, token', 'token stays here']) +
            link('HTTPS', 'Bearer token') +
            node('Home Assistant', 'homeassistant.example.com', ['<code>/local/garmin/menu.json</code>', '<code>/api/template</code>', '<code>/api/services/...</code>'], 'ha') +
            '</div><p class="also">The Garmin watch reads the same <code>menu.json</code> through its own app. One file, two watches.</p>')


CSS = r"""
/* VOICE work: a product spec for one person, calm and exact
   IDEA the app's own black watch screens, drawn as the shipped product
   PICTURE three round screens (home, confirm, group) across the first screen
   COLOUR watch black ground, SITREP orange accent, green and red only for state
   TYPE Space Grotesk titles + Inter text, as on the face page
   LAYOUT laptop: title, then the three screens in a row; phone: one screen per row */
:root { --bg: #0b0c0e; --panel: #15171a; --fg: #e6e8ea; --muted: #a3a9af; --accent: #ff9933; --line: #2a2d31;
  --display: "Space Grotesk", system-ui, sans-serif; --body: "Inter", system-ui, sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, monospace; color-scheme: dark; }
* { box-sizing: border-box; min-width: 0; }
html { scroll-padding-top: 64px; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.55 var(--body); overflow-x: clip; }
.wrap { max-width: 1120px; margin: 0 auto; padding: 28px max(16px, env(safe-area-inset-right, 0px)) 64px max(16px, env(safe-area-inset-left, 0px)); display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; }
h1, h2, h3 { font-family: var(--display); text-wrap: balance; margin: 0; line-height: 1.1; letter-spacing: -0.01em; }
h1 { font-size: clamp(2rem, 4vw, 2.8rem); }
h2 { font-size: 1.45rem; margin-top: 26px; padding-top: 22px; border-top: 1px solid var(--line); }
h3 { font-size: 1.1rem; }
p, li { color: var(--muted); max-width: 76ch; }
p { margin: 0; }
strong, b { color: var(--fg); font-weight: 600; }
a { color: var(--accent); }
code { font-family: var(--mono); font-size: .86em; color: var(--fg); background: var(--panel); border-radius: 4px; padding: 1px 5px; overflow-wrap: anywhere; }
ul, ol { margin: 0; padding-left: 1.2em; display: grid; gap: 6px; }
.status { font-size: .95rem; }
nav.scroll { display: flex; gap: 6px; overflow-x: auto; padding: 8px 0; position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--line); }
nav.scroll a { flex: none; color: var(--muted); text-decoration: none; font-size: .92rem; padding: 6px 12px; border-radius: 999px; background: var(--panel); }
nav.scroll a:hover, nav.scroll a:focus-visible { color: var(--fg); outline: 2px solid var(--accent); outline-offset: 0; }
.hero { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 20px; margin: 6px 0; }
.hero figure { margin: 0; display: grid; gap: 10px; justify-items: center; }
.hero figcaption { color: var(--muted); font-size: .92rem; }
svg.watch { width: 100%; max-width: 340px; height: auto; display: block; filter: drop-shadow(0 14px 22px rgba(0,0,0,.5)); }
svg.phone { width: 100%; max-width: 250px; height: auto; display: block; }
.screens { display: grid; gap: 18px; }
.scr { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 26px; align-items: center; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 20px; }
.scr .pic { display: grid; justify-items: center; }
.scr .txt { display: grid; gap: 10px; align-content: start; }
.later { font: 600 .75rem var(--body); color: #000; background: #9aa0a6; border-radius: 999px; padding: 2px 9px; vertical-align: middle; }
.tbl { overflow-x: auto; border: 1px solid var(--line); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; font-size: .93rem; }
th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--fg); font-weight: 600; background: var(--panel); white-space: nowrap; }
td { color: var(--muted); }
tr:last-child td { border-bottom: 0; }
.arch { display: grid; grid-template-columns: minmax(0,1fr) 120px minmax(0,1fr) 120px minmax(0,1fr); align-items: center; gap: 8px; }
.node { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 16px; display: grid; gap: 4px; }
.node.ha { border-color: var(--accent); }
.node > span { color: var(--muted); font-size: .9rem; }
.node ul { margin-top: 8px; font-size: .9rem; }
.link { display: grid; justify-items: center; gap: 4px; color: var(--fg); font-size: .9rem; }
.link i { display: block; width: 100%; height: 2px; background: repeating-linear-gradient(90deg, var(--accent) 0 8px, transparent 8px 14px); }
.link small { color: var(--muted); }
.also { font-size: .93rem; }
@media (max-width: 760px) {
  .scr { grid-template-columns: minmax(0, 1fr); }
  .scr .pic svg.watch { max-width: 300px; }
  .arch { grid-template-columns: minmax(0, 1fr); }
  .link i { width: 2px; height: 28px; background: repeating-linear-gradient(180deg, var(--accent) 0 8px, transparent 8px 14px); }
}
@media (max-width: 600px) { table { font-size: 13px; } th, td { padding: 6px 6px; } }
"""


def build():
    src = open(SPEC, encoding='utf-8').read()
    marks = {'hero': hero_html(), 'screens': screens_html(), 'arch': arch_html()}
    for k in marks:
        src = src.replace('<!-- %s -->' % k, 'MARK%sMARK' % k.upper())
    body = markdown.markdown(src, extensions=['tables', 'sane_lists'])
    for k, v in marks.items():
        body = body.replace('<p>MARK%sMARK</p>' % k.upper(), v)
    body = re.sub(r'<table>', '<div class="tbl"><table>', body).replace('</table>', '</table></div>')
    # Links to repository files do not work on the page: keep their text, drop the link.
    body = re.sub(r'<a href="(?!https?:)[^"]*">(.*?)</a>', r'<code>\1</code>', body)
    body = body.replace('<code><code>', '<code>').replace('</code></code>', '</code>')
    title = re.search(r'<h1>(.*?)</h1>', body).group(1)
    h2s = re.findall(r'<h2>(.*?)</h2>', body)
    for h in h2s:
        hid = re.sub(r'[^a-z0-9]+', '-', h.lower()).strip('-')
        body = body.replace('<h2>%s</h2>' % h, '<h2 id="%s">%s</h2>' % (hid, h), 1)
    nav = '<nav class="scroll">%s</nav>' % ''.join(
        '<a href="#%s">%s</a>' % (re.sub(r'[^a-z0-9]+', '-', h.lower()).strip('-'), h) for h in h2s)
    body = body.replace('</h1>', '</h1>' + nav, 1)
    body = body.replace('<p>Status:', '<p class="status">Status:', 1)
    page = ('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '<title>HA Menu spec</title>'
            '<link rel="preconnect" href="https://fonts.googleapis.com">'
            '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">'
            '<style>%s</style></head><body><main class="wrap">%s</main></body></html>') % (CSS, body)
    assert title
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    open(OUT, 'w', encoding='utf-8').write(page)
    print('wrote %s (%d bytes, %d screens)' % (OUT, len(page), len(DATA['screens'])))


if __name__ == '__main__':
    build()
