"""HA Menu: make the app icon and the brand images of the integration.

    python3 -I watch-app/tools/make_app_icon.py
    python3 -I watch-app/tools/make_app_icon.py --store OUT_FILE

With no argument, the script writes:
  - watch-app/app/assets/default.r/icon.png          248 x 248: the app icon, a round
                                                     icon with a transparent background.
  - custom_components/ha_menu/brand/icon.png         256 x 256: the brand images of the
  - custom_components/ha_menu/brand/icon@2x.png      512 x 512  integration, a square with
                                                     round corners.

--store writes the icon of the Zepp store to OUT_FILE: the app icon at 240 x 240 (the store
asks for "Icon size: 240 * 240px, image format: PNG", round, with a transparent background).

The art: a house with a list of 3 rows inside (a dot and a bar each). The house is black,
the list is cut out of it, all on the orange accent of the watch app (0xff9933,
page/common/list-view.js). It is drawn here from code. It uses no glyph of a font and no
logo: not the Home Assistant logo (no circuit tree, no chimney), and not its blue.

Only Pillow is needed. The script draws at 4 times the size, then scales down.
"""
import math
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
ROOT = os.path.dirname(APP)
APP_ICON = os.path.join(APP, 'app', 'assets', 'default.r', 'icon.png')
BRAND = os.path.join(ROOT, 'custom_components', 'ha_menu', 'brand')

APP_SIZE = 248     # zeus resizes it for the device
STORE_SIZE = 240   # the icon of the Zepp store
BRAND_SIZES = {'icon.png': 256, 'icon@2x.png': 512}
ACCENT = (0xff, 0x99, 0x33)  # the accent of the watch app
INK = (0x00, 0x00, 0x00)
SS = 4             # supersampling
CORNER = 0.22      # the corner radius of the brand square

# The art, in units of the icon size (0 to 1).
HOUSE = (0.175, 0.435, 0.300, 0.235, 0.770)  # apex y, eave y, eave half width,
                                             # body half width, bottom y
HOUSE_R = 0.035                    # the corner radius of the house
ROWS = (0.435, 0.565, 0.695)       # the y of the center of each row
ROW_X = (0.320, 0.680)             # the x of the left end of the dot and the right end of the bar
DOT_R = 0.045
GAP = 0.045                        # between the dot and the bar
BAR_H = 0.076
ROUND = (1.06, 0.022)   # the round icon: scale, and dy (down, so the margins look equal)
BRAND_ART = (1.16, 0.02)  # the brand square: scale and dy


class Pen:
    """Draw in units of the icon (0 to 1), scaled around the center, moved down by dy."""

    def __init__(self, draw, size, scale=1.0, dy=0.0):
        self.d, self.size, self.scale, self.dy = draw, size, scale, dy

    def x(self, v):
        return self.size / 2 + (v - 0.5) * self.scale * self.size

    def y(self, v):
        return self.size / 2 + (v - 0.5 + self.dy) * self.scale * self.size

    def n(self, v):
        return v * self.scale * self.size

    def p(self, pt):
        return (self.x(pt[0]), self.y(pt[1]))

    def dot(self, c, r, fill):
        cx, cy = self.p(c)
        r = self.n(r)
        self.d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill + (255,))

    def rect(self, x0, y0, x1, y1, fill, radius=0.0):
        box = (self.x(x0), self.y(y0), self.x(x1), self.y(y1))
        self.d.rounded_rectangle(box, radius=self.n(radius), fill=fill + (255,))

    def stroke(self, pts, w, fill, closed=False):
        """A line through pts with round ends and round joins, w wide."""
        seq = list(pts) + ([pts[0]] if closed else [])
        px = [self.p(q) for q in seq]
        h = self.n(w) / 2
        for (ax, ay), (bx, by) in zip(px, px[1:]):   # each segment as an exact rectangle
            ln = math.hypot(bx - ax, by - ay) or 1.0
            nx, ny = -(by - ay) / ln * h, (bx - ax) / ln * h
            self.d.polygon([(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny),
                            (ax - nx, ay - ny)], fill=fill + (255,))
        for q in seq:
            self.dot(q, w / 2, fill)

    def blob(self, pts, r, fill):
        """A filled polygon, grown by r, so that its corners have the radius r."""
        self.d.polygon([self.p(q) for q in pts], fill=fill + (255,))
        self.stroke(pts, 2 * r, fill, closed=True)


def house(apex_y, eave_y, eave_hw, body_hw, bottom):
    """A pitched roof over a body. The eaves are wider than the body. No chimney."""
    return [(0.5, apex_y), (0.5 + eave_hw, eave_y), (0.5 + body_hw, eave_y),
            (0.5 + body_hw, bottom), (0.5 - body_hw, bottom), (0.5 - body_hw, eave_y),
            (0.5 - eave_hw, eave_y)]


def draw_art(pen, ink, under):
    """The house in ink, and the list cut out of it in the colour under it."""
    pen.blob(house(*HOUSE), HOUSE_R, ink)
    x0, x1 = ROW_X
    for cy in ROWS:
        pen.dot((x0 + DOT_R, cy), DOT_R, under)
        bx = x0 + 2 * DOT_R + GAP
        pen.rect(bx, cy - BAR_H / 2, x1, cy + BAR_H / 2, under, radius=BAR_H / 2)


def round_icon(size):
    big = size * SS
    img = Image.new('RGBA', (big, big), ACCENT + (0,))
    draw = ImageDraw.Draw(img)
    draw.ellipse((0, 0, big - 1, big - 1), fill=ACCENT + (255,))
    draw_art(Pen(draw, big, *ROUND), INK, ACCENT)
    img = img.resize((size, size), Image.LANCZOS)
    # LANCZOS leaves a faint ring of alpha outside the circle: remove it.
    px, c = img.load(), (size - 1) / 2
    for yy in range(size):
        for xx in range(size):
            if math.hypot(xx - c, yy - c) > size / 2 + 1.0:
                px[xx, yy] = ACCENT + (0,)
    return img


def brand_icon(size):
    big = size * SS
    img = Image.new('RGBA', (big, big), ACCENT + (0,))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=CORNER * big, fill=ACCENT + (255,))
    draw_art(Pen(draw, big, *BRAND_ART), INK, ACCENT)
    return img.resize((size, size), Image.LANCZOS)


def save(img, out):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    img.save(out, optimize=True)
    print('wrote %s (%d x %d)' % (out, img.width, img.height))


def main(argv):
    if argv[:1] == ['--store']:
        if len(argv) != 2:
            sys.exit(__doc__)
        save(round_icon(STORE_SIZE), argv[1])
        return
    if argv:
        sys.exit(__doc__)
    save(round_icon(APP_SIZE), APP_ICON)
    for name, size in BRAND_SIZES.items():
        save(brand_icon(size), os.path.join(BRAND, name))


if __name__ == '__main__':
    main(sys.argv[1:])
