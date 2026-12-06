"""HA Menu: make docs/images/hero.png from two docs pictures.

    python3 -I dev/docs/make_hero.py

The hero picture of the README: the Menu tab of the panel (panel-menu-tab.png)
and a list screen of the watch (watch-group.png, the group Kitchen) side by side. The watch sits
in a dark bezel that overlaps the panel a little. The background is a light
grey that reads on the light and on the dark theme of GitHub.

Only Pillow is needed. The script draws the shapes at 2 times the size, then
scales down, so the round edges are smooth.
"""
import os

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
IMAGES = os.path.join(HERE, '..', '..', 'docs', 'images')
PANEL = os.path.join(IMAGES, 'panel-menu-tab.png')
WATCH = os.path.join(IMAGES, 'watch-group.png')
OUT = os.path.join(IMAGES, 'hero.png')

W, H = 1600, 1000          # the size of the picture
BG = (236, 239, 243)
PANEL_H = 800              # the height of the panel picture
PANEL_XY = (60, 100)
PANEL_R = 18               # the corner radius of the panel picture
WATCH_C = (1255, 520)      # the center of the watch
WATCH_D = 390              # the diameter of the watch screen (the picture is 480)
BEZEL_R = 213              # the outer radius of the bezel
BEZEL_W = 16               # the width of the bezel ring
SHADOW = 28                # the blur of the shadows
SS = 2                     # supersampling of the masks and the bezel


def rounded_mask(size, r):
    big = Image.new('L', (size[0] * SS, size[1] * SS), 0)
    ImageDraw.Draw(big).rounded_rectangle((0, 0, big.width - 1, big.height - 1), radius=r * SS, fill=255)
    return big.resize(size, Image.LANCZOS)


def shadow(canvas, box, radius, ellipse=False):
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = box
    off = 10
    if ellipse:
        d.ellipse((x0, y0 + off, x1, y1 + off), fill=(20, 25, 35, 110))
    else:
        d.rounded_rectangle((x0, y0 + off, x1, y1 + off), radius=radius, fill=(20, 25, 35, 70))
    canvas.alpha_composite(layer.filter(ImageFilter.GaussianBlur(SHADOW)))


def main():
    canvas = Image.new('RGBA', (W, H), BG + (255,))

    panel = Image.open(PANEL).convert('RGBA')
    pw = round(panel.width * PANEL_H / panel.height)
    panel = panel.resize((pw, PANEL_H), Image.LANCZOS)
    x, y = PANEL_XY
    shadow(canvas, (x, y, x + pw, y + PANEL_H), PANEL_R)
    panel.putalpha(rounded_mask(panel.size, PANEL_R))
    canvas.alpha_composite(panel, (x, y))

    cx, cy = WATCH_C
    r = BEZEL_R
    shadow(canvas, (cx - r, cy - r, cx + r, cy + r), 0, ellipse=True)
    bezel = Image.new('RGBA', (2 * r * SS, 2 * r * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(bezel)
    d.ellipse((0, 0, bezel.width - 1, bezel.height - 1), fill=(48, 50, 54, 255))
    inner = BEZEL_W * SS
    d.ellipse((inner, inner, bezel.width - 1 - inner, bezel.height - 1 - inner), fill=(0, 0, 0, 255))
    bezel = bezel.resize((2 * r, 2 * r), Image.LANCZOS)
    canvas.alpha_composite(bezel, (cx - r, cy - r))

    watch = Image.open(WATCH).convert('RGBA').resize((WATCH_D, WATCH_D), Image.LANCZOS)
    canvas.alpha_composite(watch, (cx - watch.width // 2, cy - watch.height // 2))

    canvas.convert('RGB').save(OUT, optimize=True)
    print('wrote %s (%d x %d)' % (OUT, W, H))


if __name__ == '__main__':
    main()
