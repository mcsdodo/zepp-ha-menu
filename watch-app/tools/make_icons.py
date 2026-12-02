"""HA Menu: make the PNG images of the app from the icon shapes of the spec page.

    python3 -I ha-app/tools/make_icons.py [OUT_DIR]

Default OUT_DIR: ha-app/app/assets/default.r/icons/ (the asset folder of the
target "default", platform {"st": "r"}).

The shapes and the colors come from tools/spec_page.py (ICON, TONE, row(),
right_part(), head()) and spec/screens.json (accent), so the app looks like the
spec page. This script reads them from the source text with ast: it does not
import spec_page.py, because that module reads sys.argv when it loads.

Extra shapes that the spec page does not have (EXTRA below): 'lock-open'
(the lead icon of the open lock emoji), 'pause' (the pause emoji) and 'dot'
(the icon of a row that no rule of shared/icons.js matches).

The Device App cannot tint an image (no verified API), so each row icon has one
file for each tone. Files (names: shared/assets.js):
  <icon>.png, <icon>-ok.png, <icon>-bad.png, <icon>-on.png   50 x 50: the grey circle
                                                              of the row and the 28 px icon
  <icon>-confirm.png                                          50 x 50: a confirm row (accent
                                                              fill): black icon, darker circle
  check.png, x.png                                            34 x 34: right part of a done row
                                                              and of an error row
  lead-lock.png, lead-lock-open.png, lead-pause.png           17 x 17: before the state line
  toggle-on.png, toggle-off.png                               56 x 32: the toggle pill
  chev.png                                                    16 x 26: ">" of a group row
  back.png                                                    16 x 28: "<" in the group title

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
    'dot': '<circle cx="12" cy="12" r="4"/>',
}
SHAPES = dict(ICON)
SHAPES.update(EXTRA)

ROW_ICONS = ['garage', 'car', 'door', 'tv', 'bulb', 'dot']
ROW_TONES = {'plain': NEUTRAL, 'ok': TONE['ok'], 'bad': TONE['bad'], 'on': TONE['on']}
# row() with style 'confirm': icon '#000', circle 'rgba(0,0,0,.14)' on the accent fill.
CONFIRM_ICON = '#000000'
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

    # Row icon: row() draws a circle r=25 at (x+40, cy) and the icon (28 px,
    # stroke 2) at (x+26, cy-14). In a 50 x 50 image: circle center (25, 25),
    # icon at (11, 11).
    bg = fill_layer(50, 50, ICON_BG, lambda d, c: d.ellipse((0, 0, 50 * SS - 1, 50 * SS - 1), fill=c))
    for name in ROW_ICONS:
        for tone, color in ROW_TONES.items():
            img = over(bg, icon_layer(name, 50, 50, 11, 11, 28, color, 2.0))
            save(img, name + ('' if tone == 'plain' else '-' + tone) + '.png')

    # Confirm row: the circle is rgba(0,0,0,.14) on the accent, the icon black.
    cbg = fill_layer(50, 50, blend_black(ACC, 0.14), lambda d, c: d.ellipse((0, 0, 50 * SS - 1, 50 * SS - 1), fill=c))
    for name in ROW_ICONS:
        save(over(cbg, icon_layer(name, 50, 50, 11, 11, 28, CONFIRM_ICON, 2.0)), name + '-confirm.png')

    # Lead icon: row() draws icon('lock', tx, y + 45, 17, sub_c, 2.4).
    for name, color in LEADS.items():
        save(icon_layer(name, 17, 17, 0, 0, 17, color, 2.4), 'lead-' + name + '.png')

    # Toggle pill: right_part(): rect 56 x 32 rx 16, knob r 12 at 16 px from
    # the right end (on) or 16 px from the left end (off).
    for on in (True, False):
        pill = fill_layer(56, 32, ACC if on else PILL_OFF,
                          lambda d, c: d.rounded_rectangle((0, 0, 56 * SS - 1, 32 * SS - 1), radius=16 * SS, fill=c))
        kx = 40 if on else 16
        knob = fill_layer(56, 32, '#ffffff' if on else KNOB_OFF,
                          lambda d, c: d.ellipse(((kx - 12) * SS, 4 * SS, (kx + 12) * SS, 28 * SS), fill=c))
        save(over(pill, knob), 'toggle-%s.png' % ('on' if on else 'off'))

    # Check and x: right_part() 'check' and 'x': a circle r 17 (ok, bad) with a
    # black mark, stroke 3.5. In a 34 x 34 image the circle center is (17, 17).
    # check: M(cx-9, cy) l6 6 11-12. x: M(cx-6, cy-6) l12 12, M(cx+6, cy-6) l-12 12.
    for name, color, marks in (
        ('check', TONE['ok'], [([(8, 17), (14, 23), (25, 11)], False)]),
        ('x', TONE['bad'], [([(11, 11), (23, 23)], False), ([(23, 11), (11, 23)], False)]),
    ):
        disc = fill_layer(34, 34, color, lambda d, c: d.ellipse((0, 0, 34 * SS - 1, 34 * SS - 1), fill=c))
        save(over(disc, stroke_layer(marks, 34, 34, 1.0, 0, 0, '#000000', 3.5)), name + '.png')

    # ">": right_part() 'chev': M(x-18, cy-10) l9 10 -9 10, stroke 3.
    chev = [([(3, 3), (12, 13), (3, 23)], False)]
    save(stroke_layer(chev, 16, 26, 1.0, 0, 0, CHEV, 3.0), 'chev.png')

    # "<": head() with back: M(CX-118, y-19) l-9 10 9 10, white, stroke 3.5.
    back = [([(13, 4), (4, 14), (13, 24)], False)]
    save(stroke_layer(back, 16, 28, 1.0, 0, 0, '#ffffff', 3.5), 'back.png')
    return files


if __name__ == '__main__':
    names = make_all(OUT)
    print('wrote %d files to %s' % (len(names), OUT))
