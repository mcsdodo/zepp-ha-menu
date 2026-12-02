"""HA Menu: make the app icon, the Home Assistant logo, white on the HA blue.

    python3 -I ha-app/tools/make_app_icon.py [OUT_FILE]

Default OUT_FILE: ha-app/app/assets/default.r/icon.png (248 x 248, RGBA).

The operator chose the icon on 2026-12-02 ("use the Home Assistant icon, as
AmazHA uses"). AmazHA (https://amazha.app/favicon.svg) shows a white glyph on
a circle of #18bcf2, the Home Assistant brand blue. Its file shows no license,
so this script does not copy it. The glyph is "home-assistant" of Material
Design Icons:
https://raw.githubusercontent.com/Templarian/MaterialDesign/master/svg/home-assistant.svg
(Pictogrammers Free License, downloaded 2026-12-02).

Only Pillow is needed. The script draws the path at 8 times the size with the
even-odd rule, then scales down. The arc helper comes from make_icons.py.
"""
import importlib.util
import os
import re
import sys

from PIL import Image, ImageChops, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(APP, 'app', 'assets', 'default.r', 'icon.png')

SIZE = 248        # the size of the old icon.png; zeus resizes it for the device
BLUE = '#18bcf2'  # the Home Assistant blue (AmazHA favicon)
GLYPH = '#ffffff'
GLYPH_PX = 160    # the 24 x 24 grid of the glyph, in px of the icon
SS = 8            # supersampling

# mdi-home-assistant, viewBox 0 0 24 24.
MDI_HOME_ASSISTANT = (
    'M21.8,13H20V21H13V17.67L15.79,14.88L16.5,15C17.66,15 18.6,14.06 18.6,12.9C18.6,11.74 17.66,10.8 '
    '16.5,10.8A2.1,2.1 0 0,0 14.4,12.9L14.5,13.61L13,15.13V9.65C13.66,9.29 14.1,8.6 14.1,7.8A2.1,2.1 0 '
    '0,0 12,5.7A2.1,2.1 0 0,0 9.9,7.8C9.9,8.6 10.34,9.29 11,9.65V15.13L9.5,13.61L9.6,12.9A2.1,2.1 0 0,0 '
    '7.5,10.8A2.1,2.1 0 0,0 5.4,12.9A2.1,2.1 0 0,0 7.5,15L8.21,14.88L11,17.67V21H4V13H2.25C1.83,13 '
    '1.42,13 1.42,12.79C1.43,12.57 1.85,12.15 2.28,11.72L11,3C11.33,2.67 11.67,2.33 12,2.33C12.33,2.33 '
    '12.67,2.67 13,3L17,7V6H19V9L21.78,11.78C22.18,12.18 22.59,12.59 22.6,12.8C22.6,13 22.2,13 21.8,13'
    'M7.5,12A0.9,0.9 0 0,1 8.4,12.9A0.9,0.9 0 0,1 7.5,13.8A0.9,0.9 0 0,1 6.6,12.9A0.9,0.9 0 0,1 7.5,12'
    'M16.5,12C17,12 17.4,12.4 17.4,12.9C17.4,13.4 17,13.8 16.5,13.8A0.9,0.9 0 0,1 15.6,12.9A0.9,0.9 0 '
    '0,1 16.5,12M12,6.9C12.5,6.9 12.9,7.3 12.9,7.8C12.9,8.3 12.5,8.7 12,8.7C11.5,8.7 11.1,8.3 11.1,7.8'
    'C11.1,7.3 11.5,6.9 12,6.9Z'
)

_spec = importlib.util.spec_from_file_location('make_icons', os.path.join(HERE, 'make_icons.py'))
assert _spec is not None and _spec.loader is not None
_mi = importlib.util.module_from_spec(_spec)
_argv, sys.argv = sys.argv, sys.argv[:1]  # make_icons reads OUT_DIR from sys.argv when it loads
try:
    _spec.loader.exec_module(_mi)
finally:
    sys.argv = _argv
arc_points = _mi.arc_points

NUM = r'-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?'


def subpaths(d, steps=24):
    """Absolute SVG path (M L H V C A Z) to a list of closed point lists."""
    tokens = re.findall(r'[MLHVCAZ]|' + NUM, d)
    out, pts = [], []
    x = y = 0.0
    cmd, i = None, 0

    def take(n):
        nonlocal i
        vals = [float(t) for t in tokens[i:i + n]]
        i += n
        return vals

    while i < len(tokens):
        if re.fullmatch(r'[A-Z]', tokens[i]):
            cmd = tokens[i]
            i += 1
            if cmd == 'Z':
                if len(pts) > 2:
                    out.append(pts)
                pts = []
                continue
        if cmd == 'M':
            if len(pts) > 2:
                out.append(pts)
            x, y = take(2)
            pts = [(x, y)]
            cmd = 'L'
        elif cmd == 'L':
            x, y = take(2)
            pts.append((x, y))
        elif cmd == 'H':
            (x,) = take(1)
            pts.append((x, y))
        elif cmd == 'V':
            (y,) = take(1)
            pts.append((x, y))
        elif cmd == 'C':
            x1, y1, x2, y2, ex, ey = take(6)
            for k in range(1, steps + 1):
                t = k / steps
                u = 1 - t
                pts.append((u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex,
                            u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey))
            x, y = ex, ey
        elif cmd == 'A':
            rx, ry, phi, fa, fs, ex, ey = take(7)
            pts.extend(arc_points(x, y, rx, ry, phi, int(fa), int(fs), ex, ey, steps_per_rad=24))
            x, y = ex, ey
        else:
            raise ValueError('path command not supported: %r' % cmd)
    if len(pts) > 2:
        out.append(pts)
    return out


def make(out):
    big = SIZE * SS
    c = _mi.rgb(BLUE)
    img = Image.new('RGBA', (big, big), c + (0,))
    ImageDraw.Draw(img).ellipse((0, 0, big - 1, big - 1), fill=c + (255,))
    # The glyph: each subpath XOR the mask (even-odd), centered on the 24 grid.
    scale = GLYPH_PX / 24.0 * SS
    off = (big - 24 * scale) / 2
    mask = Image.new('1', (big, big), 0)
    for pts in subpaths(MDI_HOME_ASSISTANT):
        one = Image.new('1', (big, big), 0)
        ImageDraw.Draw(one).polygon([(off + px * scale, off + py * scale) for px, py in pts], fill=1)
        mask = ImageChops.logical_xor(mask, one)
    glyph = Image.new('RGBA', (big, big), _mi.rgb(GLYPH) + (255,))
    img.paste(glyph, (0, 0), mask.convert('L'))
    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    img.save(out, optimize=True)
    return out


if __name__ == '__main__':
    print('wrote %s' % make(OUT))
