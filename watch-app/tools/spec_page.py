"""HA Menu: the specification page (the artifact of $HA_MENU_SPEC_ARTIFACT, see the review skill).

    python3 -I watch-app/tools/spec_page.py [OUT.html] [--compare REF] [--out DIR] [--check]

Default OUT: $HA_MENU_DEV/spec.html (outside the repository; HA_MENU_DEV default ~/.cache/zepp-ha-menu).
--compare REF adds the section "Proposed changes" at the top: the spec text and the screens
              that differ from commit REF (normally the tag ha-app-approved), before and after.
              A status change is not a proposed change: a screen with only a new status or a new
              screenshot is not listed, and a SPEC.md line that differs only in a status cell is
              not listed. If nothing else differs, the page has no "Proposed changes" section.
              Only design and use cases are proposals: the section lists the screens and the
              SPEC.md sections of DESIGN_SECTIONS. A change of a documentation section (DOC_SECTIONS:
              the top text, Goal, Architecture, Milestones, Not in scope, Open questions) is not
              listed. A section with another heading counts as design.
--out DIR     also writes DIR/index.html (the same page), for example the session scratchpad.
--check       makes the page in memory and writes nothing. Exit 0 if the page builds.

Sources, all in watch-app/spec/ (the source of truth):
  - SPEC.md       the text. Markers on their own line: <!-- hero -->, <!-- screens -->, <!-- arch -->.
                  A table cell that is only a status word (planned, built, verified)
                  shows as a badge.
  - screens.json  the screen mockups. This script draws each one as a round 480 x 480 watch
                  screen in SVG. Coordinates are screen pixels; the bezel adds PAD on each side.
                  "status" of a screen: planned, built, verified.
  - shots/<id>.png  optional: a screenshot of the built screen from the watch or the simulator.
                  The page shows it beside the mockup of the screen with the same id.
Row icons are glyphs of the app font watch-app/app/assets/default.r/fonts/mdi.ttf, by the MDI name
in watch-app/app/shared/mdi-glyphs.js (tools/make_icon_font.py makes both). Needs fontTools.
Edit those files, not the page. Publish OUT to the artifact of $HA_MENU_SPEC_ARTIFACT (see the review skill).

Statuses: planned (approved, no code yet), built (in the code, the tests pass, on the watch, the
operator did not check it yet), verified (the operator saw it work on the watch). The script refuses
any other status in the current spec. "later" is accepted only in an old spec that --compare reads.
"""
import argparse
import base64
import difflib
import html
import json
import math
import os
import re
import subprocess
import sys

import markdown
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
SPEC = os.path.join(APP, 'spec', 'SPEC.md')
SCREENS = os.path.join(APP, 'spec', 'screens.json')
SHOTS = os.path.join(APP, 'spec', 'shots')
MDI_TTF = os.path.join(APP, 'app', 'assets', 'default.r', 'fonts', 'mdi.ttf')
MDI_JS = os.path.join(APP, 'app', 'shared', 'mdi-glyphs.js')
_ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
_ap.add_argument('out', nargs='?', default=os.path.join(os.environ.get('HA_MENU_DEV') or os.path.expanduser('~/.cache/zepp-ha-menu'), 'spec.html'), help='the page (default: %(default)s)')
_ap.add_argument('--compare', metavar='REF', help='show the differences to this commit as "Proposed changes"')
_ap.add_argument('--out', dest='out_dir', metavar='DIR', help='also write DIR/index.html')
_ap.add_argument('--check', action='store_true', help='make the page in memory, write nothing')
ARGV = _ap.parse_args()
COMPARE = ARGV.compare
OUT = ARGV.out
STATUS = ('planned', 'built', 'verified')  # an old spec that --compare reads can also have "later"
# A Markdown table cell that is only a status word. "later" is here so that the check finds it.
STATUS_CELL = re.compile(r'(?<=\|)[ \t]*(planned|built|verified|later)[ \t]*(?=\|)')
REFUSED = 'Allowed statuses: %s. A feature that is not approved does not go on the spec.' % ', '.join(STATUS)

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


def mdi_paths():
    """{MDI name: (SVG path, advance width)} of the app font, in font units (y up)."""
    if not os.path.exists(MDI_TTF):
        return {}, 512, 448
    font = TTFont(MDI_TTF)
    cmap, glyphs = font.getBestCmap(), font.getGlyphSet()
    out = {}
    for name, cp in re.findall(r"'([a-z0-9-]+)': 0x([0-9a-f]+)", open(MDI_JS, encoding='utf-8').read()):
        pen = SVGPathPen(glyphs)
        glyphs[cmap[int(cp, 16)]].draw(pen)
        gname = cmap[int(cp, 16)]
        out[name] = (pen.getCommands(), font['hmtx'][gname][0])
    return out, font['head'].unitsPerEm, font['hhea'].ascent


MDI, MDI_EM, MDI_ASC = mdi_paths()


def row_icon(name, x, y, size, color, center=True):
    """A row icon: the MDI glyph of the app font, as the watch draws it, in a box of
    size x size at x, y. center: in the middle of the box, as a TEXT widget with
    CENTER_H; else at the left edge of the box. A name that is not in the font: the old
    stroke icon (ICON). A name in neither (for example 'home-assistant' in an old spec that
    --compare reads): 'circle-small', as the watch draws it (assets.js DEFAULT_GLYPH)."""
    if name not in MDI and name not in ICON and 'circle-small' in MDI:
        name = 'circle-small'
    if name not in MDI:
        return icon(name, x, y, size, color, 2.0 * ROW_K)
    path, advance = MDI[name]
    k = size / float(MDI_EM)
    if center:
        x += (size - advance * k) / 2.0
    return '<path transform="translate(%.1f %.1f) scale(%.4f %.4f)" fill="%s" d="%s"/>' % (
        x, y + MDI_ASC * k, k, -k, color, path)


def esc(s):
    return html.escape(str(s), quote=True)


def icon(name, x, y, size, color, width=2.0):
    k = size / 24.0
    return ('<g transform="translate(%.1f %.1f) scale(%.3f)" fill="none" stroke="%s" stroke-width="%.2f" '
            'stroke-linecap="round" stroke-linejoin="round">%s</g>') % (x, y, k, color, width / k, ICON[name])


def text(x, y, s, size, color, weight=400, anchor='start'):
    return '<text x="%.1f" y="%.1f" font-size="%g" font-weight="%d" fill="%s" text-anchor="%s">%s</text>' % (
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


# The rows (rows, icons and texts) are 1.2 times the first design.
# k(n) is a size of the first design, times ROW_K, rounded. The row width
# cannot grow 1.2 times on the round screen: it is 400 px.
# watch-app/app/shared/list-geometry.js and tools/make_icons.py use the same
# numbers.
ROW_K = 1.2
ROW_X, ROW_W = 40, 400


def k(n):
    return int(n * ROW_K + 0.5)


def right_part(kind, x, y, h, style):
    cy = y + h / 2
    if kind in ('toggle-on', 'toggle-off'):
        on = kind == 'toggle-on'
        return ('<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="%d" fill="%s"/>'
                '<circle cx="%.1f" cy="%.1f" r="%d" fill="%s"/>') % (
            x - k(56), cy - k(32) / 2, k(56), k(32), k(16), ACC if on else '#3a3d42',
            x - k(16) if on else x - k(40), cy, k(12), '#fff' if on else '#9aa0a6')
    if kind == 'chev':
        return ('<path d="M%.1f %.1fl%d %d-%d %d" fill="none" stroke="#9aa0a6" stroke-width="%.1f" stroke-linecap="round" '
                'stroke-linejoin="round"/>') % (x - k(18), cy - k(10), k(9), k(10), k(9), k(10), 3 * ROW_K)
    if kind == 'check':
        return ('<circle cx="%.1f" cy="%.1f" r="%d" fill="%s"/><path d="M%.1f %.1fl%d %d %d-%d" fill="none" stroke="#000" '
                'stroke-width="%.1f" stroke-linecap="round" stroke-linejoin="round"/>') % (
            x - k(20), cy, k(17), TONE['ok'], x - k(29), cy, k(6), k(6), k(11), k(12), 3.5 * ROW_K)
    if kind == 'x':
        return ('<circle cx="%.1f" cy="%.1f" r="%d" fill="%s"/><path d="M%.1f %.1fl%d %dM%.1f %.1fl-%d %d" stroke="#000" '
                'stroke-width="%.1f" stroke-linecap="round"/>') % (
            x - k(20), cy, k(17), TONE['bad'], x - k(26), cy - k(6), k(12), k(12), x - k(14), cy - k(6), k(12), k(12),
            3.5 * ROW_K)
    if kind == 'spin':
        return arc(x - k(20), cy, k(14), 0, 270, ACC, k(4))
    if kind == 'ring':
        return ('<circle cx="%.1f" cy="%.1f" r="%d" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="%d"/>%s'
                '<text x="%.1f" y="%.1f" font-size="%d" font-weight="700" fill="#000" text-anchor="middle">3</text>') % (
            x - k(20), cy, k(16), k(4), arc(x - k(20), cy, k(16), 0, 240, '#000', k(4)), x - k(20), cy + 6.5, k(15))
    return ''


def arc(cx, cy, r, a0, a1, color, w):
    p0 = (cx + r * math.sin(math.radians(a0)), cy - r * math.cos(math.radians(a0)))
    p1 = (cx + r * math.sin(math.radians(a1)), cy - r * math.cos(math.radians(a1)))
    big = 1 if (a1 - a0) > 180 else 0
    return '<path d="M%.1f %.1fA%d %d 0 %d 1 %.1f %.1f" fill="none" stroke="%s" stroke-width="%d" stroke-linecap="round"/>' % (
        p0[0], p0[1], r, r, big, p1[0], p1[1], color, w)


def row(r, y):
    x, w, h = PAD + ROW_X, ROW_W, k(78)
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
    out.append('<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="%d" fill="%s" stroke="%s" stroke-width="2.5"/>' % (x, y, w, h, k(24), fill, stroke))
    ic = '#000' if style == 'confirm' else (sub_c if r.get('tone') in ('ok', 'bad', 'on') else '#d6d9dc')
    bg = 'rgba(0,0,0,.14)' if style == 'confirm' else '#24272b'
    out.append('<circle cx="%.1f" cy="%.1f" r="%d" fill="%s"/>' % (x + k(15) + k(25), y + h / 2, k(25), bg))
    out.append(row_icon(r['icon'], x + k(15) + k(11), y + h / 2 - k(28) / 2, k(28), ic))
    tx = x + k(78)
    out.append(text(tx, y + k(34), r['name'], k(25), name_c, 600))
    sx = tx
    if r.get('lead') == 'lock':
        out.append(icon('lock', tx, y + k(45), k(17), sub_c, 2.4 * ROW_K))
        sx += k(22)
    out.append(text(sx, y + k(61), r['sub'], k(19), sub_c, 500))
    out.append(right_part(r.get('right', 'none'), x + w - k(14), y, h, style))
    out.append('</g>')
    return ''.join(out)


def text_w(s, size, bold=False):
    """About the width of a text in Inter at this size, px (for the layout of the mockups only)."""
    return len(str(s)) * size * (0.62 if bold else 0.56)


def chips_row(chips, y):
    """The home chips (SPEC.md, "Home chips"): one line of up to 3 chips, each the glyph and the text
    in the chip color, on a dark pill. The text gets smaller when the line is wider than the screen
    at that height."""
    half = math.sqrt(max(R * R - (y - PAD - R) ** 2, 0)) - 14
    for size in (18, 17, 16, 15, 14, 13, 12):
        ws = [22 + 6 + text_w(c['text'], size) + 22 for c in chips]
        total = sum(ws) + 8 * (len(ws) - 1)
        if total <= 2 * half:
            break
    out, x = [], CX - total / 2
    for c, w in zip(chips, ws):
        col = TONE[c.get('tone', 'muted')]
        out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="34" rx="17" fill="#16181b"/>' % (x, y - 17, w))
        out.append(row_icon(c['icon'], x + 12, y - 11, 22, col, center=False))
        out.append(text(x + 40, y + 6, c['text'], size, col, 600))
        x += w + 8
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
    if s.get('demo'):
        out.append(text(CX, y + 2, s['demo'], 17, ACC, 600, 'middle'))
        y += 24
    if s.get('banner'):
        bw = min(max(250, text_w(s['banner'], 17) + 40), 380)
        out.append('<rect x="%.1f" y="%.1f" width="%d" height="30" rx="15" fill="#b3261e"/>' % (CX - bw / 2, y - 18, bw))
        out.append(text(CX, y + 3, s['banner'], 17, '#fff', 600, 'middle'))
        y += 32
    if note and note != 'fresh':
        out.append(text(CX, y + 2, note, 17, '#9aa0a6', 500, 'middle'))
        y += 22
    if s.get('chips'):
        out.append(chips_row(s['chips'], y + 16))
        y += 44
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
    if kind == 'shortcut':
        return frame(shortcut_body(s), s['name'])
    if kind == 'cover':
        return frame(cover_body(s), s['name'])
    if kind == 'action':
        return frame(action_body(s), s['name'])
    if kind in ('level', 'select', 'pin', 'history', 'setup'):
        return frame(globals()[kind + '_body'](s), s['name'])
    body, y = head(s)
    for r in s['rows']:
        body += row(r, y)
        y += k(88)
    return frame(body, s['name'])


def shortcut_body(s):
    """The shortcut card in the card list of the watch: 400 x 264, 4 tiles of 180 x 95.
    "old": true draws the states in grey. No "tiles": the card with no cache."""
    w, h = 400, 264
    x0, y0 = CX - w / 2, CX - h / 2
    out = ['<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="40" fill="#0d0f11"/>' % (x0, y, w, h)
           for y in (y0 - h - 12, y0 + h + 12)]  # the next cards of the list
    out.append('<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="40" fill="#16181b"/>' % (x0, y0, w, h))
    if not s.get('tiles'):
        out.append(row_icon('home-automation', CX - 32, y0 + 44, 64, '#d6d9dc'))
        out.append(text(CX, y0 + 158, s['empty'][0], 26, '#fff', 600, 'middle'))
        out.append(text(CX, y0 + 194, s['empty'][1], 21, '#9aa0a6', 500, 'middle'))
        return ''.join(out)
    old = s.get('old')
    if s.get('warn'):  # the build of the cache is not the build of the card
        out.append(text(x0 + 30, y0 + 36, s['warn'], 20, TONE['bad'], 700))
    else:
        title = s.get('title', 'HA Menu')
        out.append(text(x0 + 30, y0 + 36, title, 20, '#d6d9dc', 600))
        if s.get('demo'):
            px = x0 + 30 + text_w(title, 20, True) + 18
            out.append('<rect x="%.1f" y="%.1f" width="62" height="24" rx="12" fill="%s"/>' % (px, y0 + 18, ACC))
            out.append(text(px + 31, y0 + 36, s['demo'], 16, '#000', 700, 'middle'))
    out.append(text(x0 + w - 30, y0 + 36, s['age'], 20, '#fff' if old else '#9aa0a6', 700 if old else 500, 'end'))
    for i, t in enumerate(s['tiles']):
        tx, ty = x0 + 16 + (i % 2) * 188, y0 + 50 + (i // 2) * 103
        tone = 'muted' if old else t['tone']
        c = TONE[tone]
        out.append('<rect x="%.1f" y="%.1f" width="180" height="95" rx="24" fill="%s"/>' % (
            tx, ty, '#3d1a18' if tone == 'bad' else '#24272b'))
        out.append(row_icon(t['icon'], tx + 14, ty + 12, 34, c if tone != 'muted' else '#d6d9dc', center=False))
        out.append(text(tx + 56, ty + 36, t.get('sub', ''), 19, c, 500))
        out.append(text(tx + 14, ty + 77, t['name'], 21, '#fff', 600))
    return ''.join(out)


def card_body(s):
    """The first drawing of the card. Only --compare with an old spec uses it."""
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
        out.append(row_icon(t['icon'], tx + 14, ty + 14, 24, c if t['tone'] != 'muted' else '#d6d9dc', center=False))
        out.append(text(tx + 46, ty + 33, t['sub'], 15, c, 500))
        out.append(text(tx + 14, ty + 72, t['name'], 18, '#fff', 600))
    out.append(text(CX, y0 + h + 44, 'Upraviť', 20, '#9aa0a6', 500, 'middle'))
    return ''.join(out)


def action_body(s):
    """The action screen that a card tap opens (SPEC.md, "Shortcut card", "Tap").
    phase: confirm (accent circle, countdown ring) or done (check badge, new state)."""
    cy, r = 196, 74
    out = []
    if s['phase'] == 'confirm':
        out.append('<circle cx="%d" cy="%d" r="%d" fill="none" stroke="#3a2a17" stroke-width="8"/>' % (CX, cy, r + 18))
        out.append(arc(CX, cy, r + 18, 0, 240, ACC, 8))
        out.append('<circle cx="%d" cy="%d" r="%d" fill="%s"/>' % (CX, cy, r, ACC))
        out.append(row_icon(s['icon'], CX - 38, cy - 38, 76, '#000'))
        out.append(text(CX, cy + r + 76, s['name_text'], 34, ACC, 700, 'middle'))
        out.append(text(CX, cy + r + 116, s['sub'], 24, '#fff', 500, 'middle'))
        out.append(text(CX, cy + r + 150, '3 s', 20, '#9aa0a6', 500, 'middle'))
        return ''.join(out)
    if s['phase'] == 'error':
        c = TONE['bad']
        out.append('<circle cx="%d" cy="%d" r="%d" fill="#24272b"/>' % (CX, cy, r))
        out.append(row_icon(s['icon'], CX - 38, cy - 38, 76, '#d6d9dc'))
        bx, by = CX + 54, cy + 54
        out.append('<circle cx="%d" cy="%d" r="24" fill="%s" stroke="#000" stroke-width="4"/>' % (bx, by, c))
        out.append('<path d="M%d %dl14 14M%d %dl-14 14" stroke="#000" stroke-width="5" stroke-linecap="round"/>' % (
            bx - 7, by - 7, bx + 7, by - 7))
        out.append(text(CX, cy + r + 62, s['name_text'], 32, '#fff', 700, 'middle'))
        out.append(text(CX, cy + r + 98, s['sub'], 24, c, 600, 'middle'))
        if s.get('retry'):
            bw = max(200, text_w(s['retry'], 24) + 60)
            out.append('<rect x="%.1f" y="%d" width="%d" height="52" rx="26" fill="%s"/>' % (CX - bw / 2, cy + r + 116, bw, ACC))
            out.append(text(CX, cy + r + 150, s['retry'], 24, '#000', 700, 'middle'))
        return ''.join(out)
    c = TONE[s.get('tone', 'muted')]
    out.append('<circle cx="%d" cy="%d" r="%d" fill="#24272b"/>' % (CX, cy, r))
    out.append(row_icon(s['icon'], CX - 38, cy - 38, 76, c))
    bx, by = CX + 54, cy + 54
    out.append('<circle cx="%d" cy="%d" r="24" fill="%s" stroke="#000" stroke-width="4"/>' % (bx, by, TONE['ok']))
    out.append('<path d="M%d %dl8 8 15-16" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round" '
               'stroke-linejoin="round"/>' % (bx - 12, by))
    out.append(text(CX, cy + r + 70, s['name_text'], 32, '#fff', 700, 'middle'))
    out.append(text(CX, cy + r + 110, 'hotovo', 24, TONE['ok'], 600, 'middle'))
    out.append(icon('lock', CX - 80, cy + r + 128, 22, c, 2.6))
    out.append(text(CX + 12, cy + r + 147, s['sub'], 24, c, 500, 'middle'))
    return ''.join(out)


def back_title(title, y=76):
    """The title line of a screen with a back chevron (as head() with "back")."""
    return ('<path d="M%.1f %.1fl-9 10 9 10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" '
            'stroke-linejoin="round"/>' % (CX - 118, y - 19)) + text(CX + 12, y, title, 27, '#fff', 700, 'middle')


def demo_line(s, y=104):
    return text(CX, y + 2, s['demo'], 17, ACC, 600, 'middle') if s.get('demo') else ''


def cover_body(s):
    """The cover screen (SPEC.md, "Item screens"): the state in large type, and the buttons of the
    item (open, stop, close) in a row. "focus": the button with the focus ring."""
    c = TONE[s.get('tone', 'muted')]
    out = [back_title(s['title']), demo_line(s),
           '<circle cx="%d" cy="%d" r="54" fill="#24272b"/>' % (CX, 168),
           row_icon(s.get('icon', 'garage'), CX - 32, 136, 64, c),
           text(CX, 262, s['state'], 34, c, 700, 'middle')]
    buttons = s.get('buttons', ['open', 'stop', 'close'])
    xs = {1: [0], 2: [-66, 66], 3: [-120, 0, 120]}[len(buttons)]
    for b, dx in zip(buttons, xs):
        bx, by = CX + dx, 340
        out.append('<circle cx="%d" cy="%d" r="44" fill="%s"/>' % (bx, by, '#2a1513' if b == 'stop' else '#1d2024'))
        if b == s.get('focus'):
            out.append('<circle cx="%d" cy="%d" r="50" fill="none" stroke="%s" stroke-width="4"/>' % (bx, by, ACC))
        if b == 'stop':
            out.append('<rect x="%d" y="%d" width="28" height="28" rx="5" fill="%s"/>' % (bx - 14, by - 14, TONE['bad']))
        else:
            d = -1 if b == 'open' else 1  # open: a chevron up; close: a chevron down
            out.append('<path d="M%d %dl14 %d 14 %d" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" '
                       'stroke-linejoin="round"/>' % (bx - 14, by - 7 * d, 14 * d, -14 * d))
        out.append(text(bx, by + 72, s.get('labels', {}).get(b, b), 18, '#9aa0a6', 500, 'middle'))
    return ''.join(out)


def level_body(s):
    """The level screen (SPEC.md, "Item screens"): the value in large type with the unit, a bar from
    min to max, - and + for touch, and OK."""
    lo, hi, v = s['min'], s['max'], s['value']
    out = [back_title(s['title']), demo_line(s)]
    vs = s.get('value_text', str(v))
    out.append(text(CX - 10, 200, vs, 72, '#fff', 700, 'middle'))
    out.append(text(CX - 10 + text_w(vs, 72, True) / 2 + 8, 200, s['unit'], 30, '#9aa0a6', 600))
    bx, bw, by = CX - 150, 300, 232
    out.append('<rect x="%d" y="%d" width="%d" height="12" rx="6" fill="#2a2d31"/>' % (bx, by, bw))
    out.append('<rect x="%d" y="%d" width="%.1f" height="12" rx="6" fill="%s"/>' % (bx, by, bw * (v - lo) / float(hi - lo), ACC))
    out.append(text(bx, by + 38, s.get('min_text', str(lo)), 17, '#9aa0a6', 500))
    out.append(text(bx + bw, by + 38, s.get('max_text', str(hi)), 17, '#9aa0a6', 500, 'end'))
    for dx, sign in ((-118, '-'), (118, '+')):
        out.append('<circle cx="%d" cy="%d" r="40" fill="#1d2024"/>' % (CX + dx, 352))
        out.append('<path d="M%d %dh24%s" stroke="#fff" stroke-width="5" stroke-linecap="round"/>' % (
            CX + dx - 12, 352, ('M%d %dv24' % (CX + dx, 340)) if sign == '+' else ''))
    out.append('<circle cx="%d" cy="%d" r="46" fill="%s"/>' % (CX, 352, ACC))
    out.append(text(CX, 361, s.get('ok', 'OK'), 26, '#000', 700, 'middle'))
    return ''.join(out)


def select_body(s):
    """The select list (SPEC.md, "Item screens"): the options of the item, a check on the current
    option, the focus ring on one option."""
    out = [back_title(s['title']), demo_line(s)]
    y = 112 + (24 if s.get('demo') else 0)
    for o in s['options']:
        chosen, focus = o == s.get('chosen'), o == s.get('focus')
        out.append('<rect x="%d" y="%d" width="400" height="%d" rx="%d" fill="#16181b" stroke="%s" stroke-width="3"/>' % (
            PAD + ROW_X, y, k(62), k(20), ACC if focus else 'none'))
        out.append(text(PAD + ROW_X + 28, y + k(62) / 2 + 9, o, k(23), '#fff' if chosen else '#d6d9dc', 600 if chosen else 500))
        if chosen:
            out.append('<path d="M%d %dl10 10 20-21" fill="none" stroke="%s" stroke-width="5" stroke-linecap="round" '
                       'stroke-linejoin="round"/>' % (PAD + ROW_X + 400 - 58, y + k(62) / 2, ACC))
        y += k(62) + 12
    return ''.join(out)


def pin_body(s):
    """The PIN pad (SPEC.md, "Item screens"): the entered digits as dots, an optional message, and
    12 keys: 1 to 9, delete, 0, OK. "focus": the key with the focus ring."""
    out = [text(CX, 74, s['title'], 26, '#fff', 700, 'middle')]
    n = s.get('digits', 0)
    for i in range(n):
        out.append('<circle cx="%.1f" cy="%d" r="8" fill="#fff"/>' % (CX + (i - (n - 1) / 2.0) * 26, 106))
    if not n:
        out.append('<rect x="%d" y="%d" width="44" height="4" rx="2" fill="#3a3d42"/>' % (CX - 22, 104))
    if s.get('msg'):
        out.append(text(CX, 140, s['msg'], 19, TONE['bad'], 600, 'middle'))
    kw, kh, g, top = 76, 56, 8, 154
    x0 = CX - (3 * kw + 2 * g) / 2.0
    keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'OK']
    for i, key in enumerate(keys):
        kx, ky = x0 + (i % 3) * (kw + g), top + (i // 3) * (kh + g)
        fill = ACC if key == 'OK' else '#1d2024'
        out.append('<rect x="%.1f" y="%d" width="%d" height="%d" rx="18" fill="%s" stroke="%s" stroke-width="4"/>' % (
            kx, ky, kw, kh, fill, '#fff' if key == s.get('focus') else 'none'))
        cx, cy = kx + kw / 2.0, ky + kh / 2.0
        if key == 'del':  # a backspace sign
            out.append('<path d="M%.1f %.1fh22v20h-22l-10-10z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'
                       '<path d="M%.1f %.1fl8 8m0-8l-8 8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' % (
                           cx - 8, cy - 10, cx - 1, cy - 4))
        else:
            out.append(text(cx, cy + 10, key, 28 if key != 'OK' else 24, '#000' if key == 'OK' else '#fff', 700, 'middle'))
    return ''.join(out)


def history_body(s):
    """The history screen (SPEC.md, "Item screens"): the value now in large type, 24 bars of 15 min
    (6 h, the oldest left), an empty place for a bar with no value, min and max under it."""
    out = [back_title(s['title']), demo_line(s)]
    out.append(text(CX, 178, s['now'], 54, '#fff', 700, 'middle'))
    bars = s['bars']
    vals = [b for b in bars if b is not None]
    lo, hi = min(vals), max(vals)
    x0, w, top, bot = CX - 168, 336, 214, 330
    bw = w / float(len(bars))
    for i, b in enumerate(bars):
        if b is None:
            continue
        h = 12 + (bot - top - 12) * (b - lo) / float(hi - lo or 1)
        out.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="3" fill="%s"/>' % (
            x0 + i * bw + 1.5, bot - h, bw - 3, h, ACC if i == len(bars) - 1 else '#5b6168'))
    out.append('<path d="M%d %dh%d" stroke="#3a3d42" stroke-width="2"/>' % (x0, bot + 2, w))
    out.append(text(x0 + 10, bot + 36, s['min_text'], 18, '#9aa0a6', 500))
    out.append(text(x0 + w - 10, bot + 36, s['max_text'], 18, '#9aa0a6', 500, 'end'))
    out.append(text(CX, bot + 66, s['span_text'], 17, '#6d7379', 500, 'middle'))
    return ''.join(out)


def setup_body(s):
    """The "Not set up" screen (SPEC.md, "Setup and demo"): the title, the hint, and one row
    "Try the demo"."""
    out = [row_icon('home-automation', CX - 28, 70, 56, '#d6d9dc'),
           text(CX, 178, s['title'], 30, '#fff', 700, 'middle')]
    y = 216
    for line in s['hint']:
        out.append(text(CX, y, line, 20, '#9aa0a6', 500, 'middle'))
        y += 28
    bw = 300
    out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="%d" fill="#16181b" stroke="%s" stroke-width="3"/>' % (
        CX - bw / 2, y + 16, bw, k(62), k(20), ACC))
    out.append(text(CX, y + 16 + k(62) / 2 + 9, s['button'], 24, ACC, 700, 'middle'))
    return ''.join(out)


def phone_svg(s):
    """The Settings App. A field is [label, value] (a text field) or an object: {"label", "kind":
    "toggle" with "on", "button" (with "danger": red), "text" with "value", "lines" with "value" (a
    list, a multiline field), "section" (a heading), "status" with "tone" (the line at the top), "hint"
    with "value" (a list of lines)}. "result": one line or a list of lines under the Test button; a line
    is a text or {"text", "tone", "fix": [lines]}."""
    W = s.get('width', 300)
    fields = [f if isinstance(f, dict) else {'label': f[0], 'kind': 'text', 'value': f[1]} for f in s['fields']]
    result = s['result'] if isinstance(s['result'], list) else [s['result']]
    out, y, kind = [], 124, ''
    for f in fields:
        prev, kind = kind, f.get('kind', 'text')
        if kind == 'toggle':
            out.append(text(24, y + 20, f['label'], 14, '#e6e8ea', 500))
            on = f.get('on')
            out.append('<rect x="%d" y="%d" width="40" height="22" rx="11" fill="%s"/><circle cx="%d" cy="%d" r="8" fill="#fff"/>' % (
                W - 64, y + 5, ACC if on else '#3a3d42', W - 34 if on else W - 54, y + 16))
            y += 38
        elif kind == 'section':
            out.append('<line x1="24" y1="%d" x2="%d" y2="%d" stroke="#34383d"/>' % (y + 6, W - 24, y + 6))
            out.append(text(24, y + 34, f['label'], 16, '#fff', 700))
            y += 60
        elif kind == 'status':
            c = TONE[f['tone']]
            out.append('<rect x="24" y="%d" width="%d" height="44" rx="12" fill="%s" fill-opacity=".14" stroke="%s"/>' % (y - 8, W - 48, c, c))
            out.append('<circle cx="44" cy="%d" r="6" fill="%s"/>' % (y + 14, c))
            out.append(text(60, y + 19, f['label'], 15, c, 700))
            y += 58
        elif kind == 'hint':
            y += 14 if prev == 'button' else 0
            for v in f['value']:
                out.append(text(24, y - 2, v, 12, '#9aa0a6', 500))
                y += 17
            y += 12
        elif kind == 'button':
            c = TONE['bad'] if f.get('danger') else '#e6e8ea'
            out.append('<rect x="24" y="%d" width="%d" height="38" rx="19" fill="none" stroke="%s"/>' % (
                y + 2, W - 48, TONE['bad'] if f.get('danger') else '#34383d'))
            out.append(text(W / 2, y + 26, f['label'], 15, c, 600, 'middle'))
            y += 50
        elif kind == 'test':
            out.append('<rect x="24" y="%d" width="%d" height="44" rx="22" fill="%s"/>' % (y + 4, W - 48, ACC))
            out.append(text(W / 2, y + 32, f['label'], 17, '#000', 700, 'middle'))
            y += 56
            for i, line in enumerate(result):
                line = line if isinstance(line, dict) else {'text': line, 'tone': 'bad' if f.get('bad') == i else 'ok'}
                c = TONE[line['tone']]
                out.append('<circle cx="30" cy="%d" r="5" fill="%s"/>' % (y + 8, c))
                out.append(text(42, y + 13, line['text'], 11.5, c, 600))
                y += 22
                for v in line.get('fix', []):
                    out.append(text(42, y + 10, v, 11.5, '#e6e8ea', 500))
                    y += 17
            y += 22
        else:
            lines = f['value'] if kind == 'lines' else [f['value']]
            out.append(text(24, y, f['label'], 13, '#9aa0a6', 600))
            h = 38 if kind != 'lines' else 16 + 18 * len(lines)
            out.append('<rect x="24" y="%d" width="%d" height="%d" rx="10" fill="#1b1e21" stroke="#34383d"/>' % (y + 8, W - 48, h))
            for i, v in enumerate(lines):
                out.append(text(36, y + (33 if kind != 'lines' else 30 + 18 * i), v, 14 if kind != 'lines' else 11.5,
                                '#e6e8ea' if not v.startswith('(') else '#6d7379', 500))
            if f.get('error'):
                out.append(text(24, y + h + 26, f['error'], 12, TONE['bad'], 600))
                y += 18
            y += h + 28
    if not any(f.get('kind') == 'test' for f in fields):  # the first design: Test and one result line at the end
        out.append('<rect x="24" y="%d" width="%d" height="44" rx="22" fill="%s"/>' % (y + 4, W - 48, ACC))
        out.append(text(W / 2, y + 32, 'Test', 17, '#000', 700, 'middle'))
        out.append('<circle cx="34" cy="%d" r="7" fill="%s"/>' % (y + 78, TONE['ok']))
        out.append(text(50, y + 83, result[0], 15, TONE['ok'], 600))
        y += 120
    H = max(520, y + 30)
    head_ = ['<svg class="phone" viewBox="0 0 %d %d" role="img" aria-label="%s" font-family="%s">' % (W, H, esc(s['name']), FONT),
             '<rect x="1" y="1" width="%d" height="%d" rx="38" fill="#0f1113" stroke="#3a3d42" stroke-width="2"/>' % (W - 2, H - 2),
             '<rect x="%d" y="14" width="80" height="18" rx="9" fill="#000"/>' % (W / 2 - 40),
             text(24, 74, 'HA Menu', 24, '#fff', 700), text(24, 98, s.get('subtitle', 'Nastavenia'), 15, '#9aa0a6', 500)]
    return ''.join(head_ + out + ['</svg>'])


def md_inline(s):
    s = esc(s)
    return re.sub(r'`([^`]+)`', r'<code>\1</code>', s)


def screens_html():
    out = ['<div class="screens">']
    for s in DATA['screens']:
        shot = os.path.join(SHOTS, s['id'] + '.png')
        pic = screen_svg(s)
        if os.path.exists(shot):
            b64 = base64.b64encode(open(shot, 'rb').read()).decode()
            pic = ('<figure>%s<figcaption>Mockup</figcaption></figure><figure><img class="shot" alt="%s on the watch" '
                   'src="data:image/png;base64,%s"><figcaption>Built</figcaption></figure>') % (pic, esc(s['name']), b64)
        out.append('<article class="scr" id="screen-%s"><div class="pic">%s</div><div class="txt"><h3>%s %s</h3>%s</div></article>' % (
            esc(s['id']), pic, esc(s['name']), badge(s.get('status', 'planned')),
            ''.join('<p>%s</p>' % md_inline(t) for t in s['text'])))
    out.append('</div>')
    return ''.join(out)


def badge(status):
    assert status in STATUS, 'unknown status %r. %s' % (status, REFUSED)
    return '<span class="badge %s">%s</span>' % (status, status)


def check_statuses(md):
    """The current spec has only the statuses of STATUS: in screens.json and in the SPEC.md table cells."""
    bad = ['screens.json, screen %r: %r' % (s.get('id'), s['status'])
           for s in DATA['screens'] if 'status' in s and s['status'] not in STATUS]
    bad += ['screens.json, screen %r: "later": true' % s.get('id') for s in DATA['screens'] if 'later' in s]
    for n, line in enumerate(md.splitlines(), 1):
        if line.lstrip().startswith('|'):
            bad += ['SPEC.md line %d: %r' % (n, m.group(1)) for m in STATUS_CELL.finditer(line)
                    if m.group(1) not in STATUS]
    assert not bad, 'refused status in the current spec: %s. %s' % ('; '.join(bad), REFUSED)


# ---- proposed changes (--compare REF) ----

def git(*args):
    return subprocess.run(['git', '-C', APP] + list(args), capture_output=True, text=True, check=True).stdout


# The SPEC.md sections that are documentation, not design or use cases. --compare does not
# list a change in them (watch-app/CLAUDE.md, "Doc rules"). Each other section is design.
DOC_SECTIONS = ('Top of the page', 'Goal', 'Architecture', 'Milestones', 'Not in scope', 'Open questions')


def sections(md):
    """SPEC.md split at each '## ' heading: [(heading, text)], the part above the first heading first."""
    parts = re.split(r'(?m)^## ', md)
    out = [('Top of the page', parts[0])]
    for p in parts[1:]:
        head, _, rest = p.partition('\n')
        out.append((head.strip(), rest))
    return out


def no_status(line):
    """The line with each status cell of a table replaced: a change of status only is not a change."""
    return STATUS_CELL.sub(' STATUS ', line) if line.lstrip().startswith('|') else line


def without_status_changes(old, new):
    """old, with each line that differs from its line in new only in status cells replaced by the
    line of new. The diff of the result against new shows only the changes that are not a status."""
    ol, nl = old.splitlines(), new.splitlines()
    sm = difflib.SequenceMatcher(None, [no_status(x) for x in ol], [no_status(x) for x in nl], autojunk=False)
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        out.extend(nl[j1:j2] if tag == 'equal' else ol[i1:i2])
    return '\n'.join(out)


def text_diff(old, new):
    rows = []
    for line in difflib.unified_diff(old.splitlines(), new.splitlines(), n=0, lineterm=''):
        if line.startswith(('---', '+++', '@@')) or not line[1:].strip():
            continue
        cls = 'add' if line[0] == '+' else 'del'
        rows.append('<div class="%s"><b>%s</b> %s</div>' % (cls, '+' if cls == 'add' else '-', esc(line[1:])))
    return ''.join(rows)


TAG = 'ha-app-approved'


def ref_commit(ref):
    """The short id of the commit of ref. Stops with a clear message when ref is not a commit here."""
    r = subprocess.run(['git', '-C', APP, 'rev-parse', '--verify', '--quiet', '--short', ref + '^{commit}'],
                       capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    if ref == TAG:
        sys.exit('spec_page.py: the tag %s does not exist. It is local and is not on GitHub. Make it at the commit '
                 'of the latest release (the public main at the last release): '
                 'git tag -a %s -m "approved: the spec of release vX.Y.Z" "vX.Y.Z^{commit}". '
                 'Or run without --compare.' % (TAG, TAG))
    sys.exit('spec_page.py: --compare %s: no such commit, tag or branch in this repository.' % ref)


def compare_html(ref):
    short = ref_commit(ref)
    old_md = git('show', '%s:./spec/SPEC.md' % ref)
    old_screens = json.loads(git('show', '%s:./spec/screens.json' % ref))['screens']
    new_md = open(SPEC, encoding='utf-8').read()
    out = []

    old_s = dict(sections(old_md))
    new_secs = sections(new_md)
    names = [h for h, _ in new_secs] + [h for h, _ in sections(old_md) if h not in dict(new_secs)]
    new_s = dict(new_secs)
    text_parts = []
    for h in names:
        if h in DOC_SECTIONS:
            continue
        a, b = old_s.get(h, ''), new_s.get(h, '')
        what = 'new section' if h not in old_s else ('removed section' if h not in new_s else 'changed')
        rows = text_diff(without_status_changes(a, b), b)
        if rows or what != 'changed':
            text_parts.append('<div class="dsec"><h3>%s <small>%s</small></h3><div class="diff">%s</div></div>' % (
                esc(h), what, rows))

    def norm(s):
        """The status with its default; an old spec marked a later screen with "later": true."""
        s = dict(s)
        s['status'] = s.get('status') or ('later' if s.pop('later', False) else 'planned')
        s.pop('later', None)
        return s
    olds = {s['id']: norm(s) for s in old_screens}
    news = {s['id']: norm(s) for s in DATA['screens']}
    ids = [s['id'] for s in DATA['screens']] + [i for i in olds if i not in news]
    # A screen differs in its picture (all fields but name, status and text), its name or its text.
    # A new status or a new screenshot (shots/) is not a proposed change: the screen is not listed.
    # Only a picture change gets the before / after pair; a name is one line, a text is a diff.
    pic_of = lambda s: json.dumps({k: v for k, v in s.items() if k not in ('name', 'status', 'text')}, sort_keys=True)
    cell = lambda s, cap: ('<figure>%s<figcaption>%s</figcaption></figure>' % (screen_svg(s), cap) if s is not None
                           else '<figure class="none"><div>%s</div></figure>' % cap)
    scr_parts = []
    for i in ids:
        a, b = olds.get(i), news.get(i)
        if (a is not None and b is not None and pic_of(a) == pic_of(b) and a.get('name') == b.get('name')
                and a.get('text') == b.get('text')):
            continue
        what = 'new screen' if a is None else ('removed screen' if b is None else 'changed')
        body = []
        if a is None or b is None or pic_of(a) != pic_of(b):
            body.append('<div class="pair">%s%s</div>' % (
                cell(a, 'Approved (%s)' % short if a is not None else 'not in the approved spec'),
                cell(b, 'Proposed' if b is not None else 'removed')))
        if a is not None and b is not None:
            if a.get('name') != b.get('name'):
                body.append('<p>Name: %s to %s</p>' % (esc(a.get('name')), esc(b.get('name'))))
            if a.get('text') != b.get('text'):
                body.append('<div class="diff">%s</div>' % text_diff('\n'.join(a.get('text', [])), '\n'.join(b.get('text', []))))
        scr_parts.append('<div class="dscr"><h3>%s <small>%s</small></h3>%s</div>' % (esc((b or a)['name']), what, ''.join(body)))

    n = len(text_parts) + len(scr_parts)
    if not n:
        print('no proposed changes against %s (%s)' % (ref, short))
        return ''
    out.append('<section class="cmp" id="proposed"><h2 id="proposed-changes">Proposed changes</h2>')
    out.append('<p class="cmphead"><b>Not approved yet.</b> %d change%s against the approved spec, commit <code>%s</code>: '
               '%d text section%s, %d screen%s. The rest of the page already shows the proposal.</p>' % (
                   n, '' if n == 1 else 's', short, len(text_parts), '' if len(text_parts) == 1 else 's',
                   len(scr_parts), '' if len(scr_parts) == 1 else 's'))
    out.extend(scr_parts)
    out.extend(text_parts)
    out.append('</section>')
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
            node('T-Rex 3 Pro', 'Device App', ['pages: home, group, item screens, PIN', 'cache in <code>localStorage</code>',
                                               'sends the item <code>id</code> only']) +
            link('Bluetooth', 'messaging') +
            node('Phone', 'Zepp App', ['Side Service: all HTTP, demo', 'Settings App: addresses, token, options',
                                       'token stays here']) +
            link('HTTPS', 'Bearer token') +
            node('Home Assistant', 'integration <code>ha_menu</code>', ['<code>/api/ha_menu/*</code>: menu, states, call, history',
                                                                         'renders, checks, runs the action', 'HA page "HA Menu": the editor'], 'ha') +
            '</div>')


CSS = r"""
/* VOICE work: a product spec for one person, calm and exact
   IDEA the app's own black watch screens, drawn as the shipped product
   PICTURE three round screens (home, confirm, group) across the first screen
   COLOUR watch black ground, the orange accent of the watch face, green and red only for state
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
svg.phone { width: 100%; max-width: 280px; height: auto; display: block; }
.screens { display: grid; gap: 18px; }
.scr { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 26px; align-items: center; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 20px; }
.scr .pic { display: grid; justify-items: center; }
.scr .txt { display: grid; gap: 10px; align-content: start; }
.badge { font: 600 .75rem var(--body); border-radius: 999px; padding: 2px 9px; vertical-align: middle; white-space: nowrap; }
.badge.planned { color: var(--fg); background: #2f3338; }
.badge.built { color: #000; background: var(--accent); }
.badge.verified { color: #000; background: #3ddc84; }
.scr .pic { gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); }
.scr .pic figure { margin: 0; display: grid; gap: 6px; justify-items: center; }
.scr .pic figcaption { color: var(--muted); font-size: .85rem; }
img.shot { width: 100%; max-width: 300px; border-radius: 50%; display: block; }
.cmp { border: 2px solid var(--accent); border-radius: 18px; padding: 18px; display: grid; gap: 16px; }
.cmp h2 { margin: 0; padding: 0; border: 0; }
.cmp h3 small { font: 500 .8rem var(--body); color: var(--accent); }
.dscr, .dsec { display: grid; gap: 10px; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
.pair figure { margin: 0; display: grid; gap: 6px; justify-items: center; }
.pair svg.phone { max-width: 380px; }
.pair figcaption { color: var(--muted); font-size: .85rem; }
.pair .none div { width: 100%; max-width: 300px; aspect-ratio: 1; border: 2px dashed var(--line); border-radius: 50%; display: grid; place-items: center; color: var(--muted); font-size: .9rem; text-align: center; padding: 20px; }
.diff { font: .86rem/1.5 var(--mono); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.diff div { padding: 3px 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
.diff .add { background: rgba(61, 220, 132, .12); color: #c9f5da; }
.diff .del { background: rgba(255, 90, 82, .12); color: #ffd0cd; text-decoration: line-through; text-decoration-color: rgba(255, 90, 82, .6); }
.diff b { display: inline-block; width: 1em; text-decoration: none; }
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
    check_statuses(src)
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
    links = [(re.sub(r'[^a-z0-9]+', '-', h.lower()).strip('-'), h) for h in h2s]
    cmp = compare_html(COMPARE) if COMPARE else ''
    if cmp:
        links.insert(0, ('proposed-changes', 'Proposed changes'))
    nav = '<nav class="scroll">%s</nav>' % ''.join('<a href="#%s">%s</a>' % l for l in links)
    body = body.replace('</h1>', '</h1>' + nav + cmp, 1)
    body = body.replace('<p>Status:', '<p class="status">Status:', 1)
    body = re.sub(r'<td>(%s)</td>' % '|'.join(STATUS), lambda m: '<td>%s</td>' % badge(m.group(1)), body)
    page = ('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '<title>HA Menu spec</title>'
            '<link rel="preconnect" href="https://fonts.googleapis.com">'
            '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">'
            '<style>%s</style></head><body><main class="wrap">%s</main></body></html>') % (CSS, body)
    assert title
    if ARGV.check:
        print('check ok (%d bytes, %d screens), wrote nothing' % (len(page), len(DATA['screens'])))
        return
    outs = [OUT] + ([os.path.join(ARGV.out_dir, 'index.html')] if ARGV.out_dir else [])
    for out in outs:
        os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
        open(out, 'w', encoding='utf-8').write(page)
        print('wrote %s (%d bytes, %d screens)' % (out, len(page), len(DATA['screens'])))


if __name__ == '__main__':
    build()
