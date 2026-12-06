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

The art: a list of 3 rows (a dot and a bar each), black on the orange accent of the watch
app (0xff9933, page/common/list-view.js). It is drawn here from code. It uses no glyph of
a font and no logo: not the Home Assistant logo, and not its blue.

Only Pillow is needed. The script draws at 8 times the size, then scales down.
"""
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
SS = 8             # supersampling

# The list, in units of the icon size (0 to 1): 3 rows, each a dot and a bar.
ROWS = (0.30, 0.50, 0.70)   # the y of the center of each row
DOT_X = 0.32                # the x of the center of the dot
DOT_R = 0.055
BAR_X = (0.44, 0.73)        # the x of the left and the right end of the bar
BAR_H = 0.095
CORNER = 0.22               # the corner radius of the brand square


def draw_list(draw, size, scale=1.0):
    """Draw the 3 rows in INK, centered, at `scale` of the size of the icon."""
    def u(v):  # a unit of the icon to px, around the center
        return size / 2 + (v - 0.5) * scale * size
    r = DOT_R * scale * size
    h = BAR_H * scale * size
    for y in ROWS:
        cy = u(y)
        draw.ellipse((u(DOT_X) - r, cy - r, u(DOT_X) + r, cy + r), fill=INK + (255,))
        draw.rounded_rectangle((u(BAR_X[0]), cy - h / 2, u(BAR_X[1]), cy + h / 2),
                               radius=h / 2, fill=INK + (255,))


def round_icon(size):
    big = size * SS
    img = Image.new('RGBA', (big, big), ACCENT + (0,))
    draw = ImageDraw.Draw(img)
    draw.ellipse((0, 0, big - 1, big - 1), fill=ACCENT + (255,))
    draw_list(draw, big)
    return img.resize((size, size), Image.LANCZOS)


def brand_icon(size):
    big = size * SS
    img = Image.new('RGBA', (big, big), ACCENT + (0,))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=CORNER * big, fill=ACCENT + (255,))
    draw_list(draw, big, scale=1.1)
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
