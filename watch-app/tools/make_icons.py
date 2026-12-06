"""HA Menu: make the PNG images of the app from the icon shapes of the spec page.

    python3 -I watch-app/tools/make_icons.py [OUT_DIR]

Default OUT_DIR: watch-app/app/assets/default.r/icons/ (the asset folder of the
target "default", platform {"st": "r"}).

The shapes and the colors come from tools/spec_page.py (ICON, TONE, row(),
right_part(), head()) and spec/screens.json (accent), so the app looks like the
spec page. This script reads them from the source text with ast: it does not
import spec_page.py, because that module reads sys.argv when it loads.

Extra shapes that the spec page does not have (EXTRA below): 'lock-open'
(the lead icon of the open lock emoji) and 'pause' (the pause emoji).

The row icon itself is a glyph of the MDI font (tools/make_icon_font.py), drawn
by the watch over a circle image (SPEC.md, "Row icons"). Files (names:
shared/assets.js):
  icon-bg.png                                                 60 x 60: the grey circle
                                                              behind the row icon
  icon-bg-confirm.png                                         60 x 60: the darker circle of
                                                              a confirm row (accent fill)
  check.png, x.png                                            40 x 40: right part of a done row
                                                              and of an error row
  lead-lock.png, lead-lock-open.png, lead-pause.png           20 x 20: before the state line
  toggle-on.png, toggle-off.png                               67 x 38: the toggle pill
  chev.png                                                    19 x 31: ">" of a group row
  back.png                                                    16 x 28: "<" in the group title
  cover-open.png, cover-close.png                             32 x 20: the chevrons of the
                                                              cover buttons (cover_body())
  cover-stop.png                                              28 x 28: the red square of stop
  level-minus.png, level-plus.png                             28 x 28: "-" and "+" of the
                                                              level screen (level_body())
  pin-del.png                                                 36 x 26: the delete key of the
                                                              PIN pad (pin_body())
  select-check.png                                            34 x 26: the check of the
                                                              current option (select_body())

Only Pillow is needed (no SVG library on this host). The script draws the SVG
path subset of the icons (M L H V A Z, relative and absolute, circle, rect with
rx) at 8 times the size, then scales down.
"""
import ast
import json
import math
import os
import re
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
SPEC_PAGE = os.path.join(HERE, 'spec_page.py')
SCREENS = os.path.join(APP, 'spec', 'screens.json')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(APP, 'app', 'assets', 'default.r', 'icons')
SS = 8  # supersampling factor

ACC = json.load(open(SCREENS, encoding='utf-8'))['accent']


def spec_dicts():
    """ICON and TONE from spec_page.py, read with ast (no import)."""
    tree = ast.parse(open(SPEC_PAGE, encoding='utf-8').read())
    out = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
            if name in ('ICON', 'TONE') and isinstance(node.value, ast.Dict):
                d = {}
                for k, v in zip(node.value.keys, node.value.values):
                    if isinstance(v, ast.Name) and v.id == 'ACC':
                        d[k.value] = ACC
                    else:
                        d[k.value] = ast.literal_eval(v)
                out[name] = d
    return out['ICON'], out['TONE']


ICON, TONE = spec_dicts()
NEUTRAL = '#d6d9dc'      # row(): icon color when the tone has no meaning
ICON_BG = '#24272b'      # row(): the circle behind the icon
PILL_OFF = '#3a3d42'     # right_part(): toggle-off pill
KNOB_OFF = '#9aa0a6'     # right_part(): toggle-off knob
CHEV = '#9aa0a6'         # right_part(): ">"

EXTRA = {
    'lock-open': '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
    'pause': '<path d="M9 6v12M15 6v12"/>',
}
SHAPES = dict(ICON)
SHAPES.update(EXTRA)

LEADS = {'lock': TONE['ok'], 'lock-open': TONE['bad'], 'pause': TONE['muted']}

NUM = re.compile(r'[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?')


def rgb(hex_color):
    h = hex_color.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def arc_points(x1, y1, rx, ry, phi, fa, fs, x2, y2, steps_per_rad=12):
    """SVG endpoint arc to points (SVG 1.1, appendix F.6.5). Excludes the start point."""
    if rx == 0 or ry == 0:
        return [(x2, y2)]
    rx, ry = abs(rx), abs(ry)
    p = math.radians(phi)
    cp, sp = math.cos(p), math.sin(p)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cp * dx + sp * dy, -sp * dx + cp * dy
    lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    co = math.sqrt(max(0.0, num / den)) if den else 0.0
    if fa == fs:
        co = -co
    cxp, cyp = co * rx * y1p / ry, -co * ry * x1p / rx
    cx = cp * cxp - sp * cyp + (x1 + x2) / 2
    cy = sp * cxp + cp * cyp + (y1 + y2) / 2

    def ang(ux, uy, vx, vy):
        a = math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
        return a

    t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not fs and dt > 0:
        dt -= 2 * math.pi
    elif fs and dt < 0:
        dt += 2 * math.pi
    n = max(4, int(abs(dt) * steps_per_rad))
    pts = []
    for i in range(1, n + 1):
        t = t1 + dt * i / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        pts.append((cp * x - sp * y + cx, sp * x + cp * y + cy))
    return pts


def path_polylines(d):
    """A path d string to a list of (points, closed)."""
    tokens = re.findall(r'[MmLlHhVvAaZz]|' + NUM.pattern, d)
    out, pts = [], []
    x = y = sx = sy = 0.0
    cmd = None
    i = 0

    def take(n):
        nonlocal i
        vals = [float(t) for t in tokens[i:i + n]]
        i += n
        return vals

    def flush(closed=False):
        nonlocal pts
        if len(pts) > 1:
            out.append((pts, closed))
        pts = []

    while i < len(tokens):
        t = tokens[i]
        if re.match(r'[A-Za-z]', t):
            cmd = t
            i += 1
            if cmd in 'Zz':
                if pts:
                    pts.append((sx, sy))
                flush(True)
                x, y = sx, sy
                continue
        if cmd in 'Mm':
            dx, dy = take(2)
            flush()
            x, y = (x + dx, y + dy) if cmd == 'm' else (dx, dy)
            sx, sy = x, y
            pts = [(x, y)]
            cmd = 'l' if cmd == 'm' else 'L'  # later pairs are line-to
        elif cmd in 'Ll':
            dx, dy = take(2)
            x, y = (x + dx, y + dy) if cmd == 'l' else (dx, dy)
            pts.append((x, y))
        elif cmd in 'Hh':
            (v,) = take(1)
            x = x + v if cmd == 'h' else v
            pts.append((x, y))
        elif cmd in 'Vv':
            (v,) = take(1)
            y = y + v if cmd == 'v' else v
            pts.append((x, y))
        elif cmd in 'Aa':
            rx, ry, phi, fa, fs, ex, ey = take(7)
            if cmd == 'a':
                ex, ey = x + ex, y + ey
            pts.extend(arc_points(x, y, rx, ry, phi, int(fa), int(fs), ex, ey))
            x, y = ex, ey
        else:
            raise ValueError('path command not supported: %r in %r' % (cmd, d))
    flush()
    return out


def attrs(tag):
    return {k: float(v) if NUM.fullmatch(v) else v for k, v in re.findall(r'(\w+)="([^"]*)"', tag)}


def shape_polylines(svg):
    """The polylines of the SVG fragment of an icon, in the 24 x 24 grid."""
    out = []
    for tag in re.findall(r'<(?:path|circle|rect)[^>]*/>', svg):
        a = attrs(tag)
        if tag.startswith('<path'):
            out.extend(path_polylines(a['d']))
        elif tag.startswith('<circle'):
            cx, cy, r = a['cx'], a['cy'], a['r']
            n = 48
            out.append(([(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n + 1)], True))
        else:
            x, y, w, h, r = a['x'], a['y'], a['width'], a['height'], a.get('rx', 0.0)
            pts = []
            for (ccx, ccy, a0) in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
                for k in range(9):
                    t = math.radians(a0 + 90 * k / 8)
                    pts.append((ccx + r * math.cos(t), ccy + r * math.sin(t)))
            pts.append(pts[0])
            out.append((pts, True))
    return out


def stroke_layer(polylines, w, h, scale, ox, oy, color, width):
    """One color layer: the strokes of the polylines, round caps and joins."""
    c = rgb(color)
    img = Image.new('RGBA', (w * SS, h * SS), c + (0,))
    dr = ImageDraw.Draw(img)
    lw = width * SS
    for pts, _closed in polylines:
        P = [((ox + px * scale) * SS, (oy + py * scale) * SS) for px, py in pts]
        dr.line(P, fill=c + (255,), width=max(1, int(round(lw))), joint='curve')
        r = lw / 2
        for X, Y in P:
            dr.ellipse((X - r, Y - r, X + r, Y + r), fill=c + (255,))
    return img.resize((w, h), Image.LANCZOS)


def fill_layer(w, h, color, draw):
    c = rgb(color)
    img = Image.new('RGBA', (w * SS, h * SS), c + (0,))
    draw(ImageDraw.Draw(img), c + (255,))
    return img.resize((w, h), Image.LANCZOS)


def over(*layers):
    base = layers[0]
    for layer in layers[1:]:
        base = Image.alpha_composite(base, layer)
    return base


def icon_layer(name, w, h, x, y, size, color, width):
    """spec_page.icon(): a 24 grid icon at (x, y), size px, stroke width px."""
    return stroke_layer(shape_polylines(SHAPES[name]), w, h, size / 24.0, x, y, color, width)


def blend_black(hex_color, alpha):
    """hex_color under black with alpha (an rgba(0,0,0,alpha) layer), as hex."""
    return '#%02x%02x%02x' % tuple(int(round(c * (1 - alpha))) for c in rgb(hex_color))


def make_all(out):
    os.makedirs(out, exist_ok=True)
    files = []

    def save(img, name):
        p = os.path.join(out, name)
        img.save(p, optimize=True)
        files.append(name)

    # The rows are 1.2 times the first design (spec_page.py ROW_K, k(n)); the
    # numbers below are the rounded k() values that spec_page.py draws.
    # Row icon circle: row() draws a circle r=30 at (x+48, cy). The watch draws
    # the 34 px MDI glyph over it (page/common/list-view.js).
    save(fill_layer(60, 60, ICON_BG, lambda d, c: d.ellipse((0, 0, 60 * SS - 1, 60 * SS - 1), fill=c)), 'icon-bg.png')
    # Confirm row: the circle is rgba(0,0,0,.14) on the accent.
    save(fill_layer(60, 60, blend_black(ACC, 0.14), lambda d, c: d.ellipse((0, 0, 60 * SS - 1, 60 * SS - 1), fill=c)),
         'icon-bg-confirm.png')

    # Lead icon: row() draws icon('lock', tx, y + 54, 20, sub_c, 2.88).
    for name, color in LEADS.items():
        save(icon_layer(name, 20, 20, 0, 0, 20, color, 2.88), 'lead-' + name + '.png')

    # Toggle pill: right_part(): rect 67 x 38 rx 19, knob r 14 at 19 px from
    # the right end (on) or 19 px from the left end (off).
    for on in (True, False):
        pill = fill_layer(67, 38, ACC if on else PILL_OFF,
                          lambda d, c: d.rounded_rectangle((0, 0, 67 * SS - 1, 38 * SS - 1), radius=19 * SS, fill=c))
        kx = 48 if on else 19
        knob = fill_layer(67, 38, '#ffffff' if on else KNOB_OFF,
                          lambda d, c: d.ellipse(((kx - 14) * SS, 5 * SS, (kx + 14) * SS, 33 * SS), fill=c))
        save(over(pill, knob), 'toggle-%s.png' % ('on' if on else 'off'))

    # Check and x: right_part() 'check' and 'x': a circle r 20 (ok, bad) with a
    # black mark, stroke 4.2. In a 40 x 40 image the circle center is (20, 20).
    # check: M(cx-11, cy) l7 7 13-14. x: M(cx-7, cy-7) l14 14, M(cx+7, cy-7) l-14 14.
    for name, color, marks in (
        ('check', TONE['ok'], [([(9, 20), (16, 27), (29, 13)], False)]),
        ('x', TONE['bad'], [([(13, 13), (27, 27)], False), ([(27, 13), (13, 27)], False)]),
    ):
        disc = fill_layer(40, 40, color, lambda d, c: d.ellipse((0, 0, 40 * SS - 1, 40 * SS - 1), fill=c))
        save(over(disc, stroke_layer(marks, 40, 40, 1.0, 0, 0, '#000000', 4.2)), name + '.png')

    # ">": right_part() 'chev': M(x-22, cy-12) l11 12 -11 12, stroke 3.6.
    chev = [([(3, 4), (14, 16), (3, 28)], False)]
    save(stroke_layer(chev, 19, 31, 1.0, 0, 0, CHEV, 3.6), 'chev.png')

    # "<": head() with back: M(CX-118, y-19) l-9 10 9 10, white, stroke 3.5.
    back = [([(13, 4), (4, 14), (13, 24)], False)]
    save(stroke_layer(back, 16, 28, 1.0, 0, 0, '#ffffff', 3.5), 'back.png')

    # Cover buttons: cover_body() draws a chevron M(bx-14, by-7d) l14 14d 14 -14d,
    # white, stroke 4.5 (open: up, close: down), and stop a 28 px square rx 5
    # in the bad color.
    up = [([(2, 17), (16, 3), (30, 17)], False)]
    down = [([(2, 3), (16, 17), (30, 3)], False)]
    save(stroke_layer(up, 32, 20, 1.0, 0, 0, '#ffffff', 4.5), 'cover-open.png')
    save(stroke_layer(down, 32, 20, 1.0, 0, 0, '#ffffff', 4.5), 'cover-close.png')
    save(fill_layer(28, 28, TONE['bad'], lambda d, c: d.rounded_rectangle((0, 0, 28 * SS - 1, 28 * SS - 1), radius=5 * SS, fill=c)),
         'cover-stop.png')

    # Level "-" and "+": level_body() draws a 24 px line, white, stroke 5.
    minus = [([(2, 14), (26, 14)], False)]
    plus = minus + [([(14, 2), (14, 26)], False)]
    save(stroke_layer(minus, 28, 28, 1.0, 0, 0, '#ffffff', 5), 'level-minus.png')
    save(stroke_layer(plus, 28, 28, 1.0, 0, 0, '#ffffff', 5), 'level-plus.png')

    # PIN delete key: pin_body() draws a backspace sign: M(cx-8, cy-10) h22 v20
    # h-22 l-10 -10 z and an x, white, stroke 3.
    dele = [([(12, 3), (34, 3), (34, 23), (12, 23), (2, 13), (12, 3)], True),
            ([(19, 9), (27, 17)], False), ([(27, 9), (19, 17)], False)]
    save(stroke_layer(dele, 36, 26, 1.0, 0, 0, '#ffffff', 3), 'pin-del.png')

    # Select check: select_body() draws M(x, y) l10 10 20-21 in the accent, stroke 5.
    tick = [([(3, 13), (13, 23), (31, 3)], False)]
    save(stroke_layer(tick, 34, 26, 1.0, 0, 0, ACC, 5), 'select-check.png')
    return files


if __name__ == '__main__':
    names = make_all(OUT)
    print('wrote %d files to %s' % (len(names), OUT))
