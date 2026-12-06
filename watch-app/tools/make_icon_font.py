"""HA Menu: make the row icon font of the app from Material Design Icons (MDI).

    python3 -I watch-app/tools/make_icon_font.py MDI_DIR [--pua]

MDI_DIR holds the two MDI npm packages, unpacked (outside the repository):

    mkdir -p "$HA_MENU_DEV/mdi" && cd "$HA_MENU_DEV/mdi"
    npm pack @mdi/font@7.4.47 @mdi/svg@7.4.47
    mkdir font svg
    tar xzf mdi-font-7.4.47.tgz -C font && tar xzf mdi-svg-7.4.47.tgz -C svg

The script writes (SPEC.md, "Row icons"):
  - watch-app/app/assets/default.r/fonts/mdi.ttf  the subset font: the icons with the MDI tag
                                                  "Home Automation", and EXTRA, but not the
                                                  icons with the tag "Brand / Logo".
  - watch-app/app/shared/mdi-glyphs.js            the MDI name of each icon and its code point
                                                  in that font.
  - watch-app/tools/MDI-LICENSE.txt               the license of the MDI package.

MDI puts its icons at U+F0001 and up, above U+FFFF. --pua moves them to U+E000 and up, in
the order of the names. The app needs --pua: on the watch, the system emoji font has its own
glyphs at the MDI code points, and it wins over the font of the app (seen on the watch: the
garage row showed a handshake emoji, the car row a wine glass).

The font has no icon with the MDI tag "Brand / Logo" (in TAG: dolby, home-assistant,
z-wave, zigbee). Pictogrammers: "Icons in the "Brand / Logos" category are not covered by
this license." Their code points stay free, so each other icon keeps its code point (a menu
of an older app version in the cache of the watch keeps its glyphs).

Each icon glyph starts at x = 0, and its advance width is its ink width (set_ink_metrics).
The watch draws a glyph with its left ink edge at the pen position: it ignores the left
side bearing, but it centers the text by the advance width. With the MDI metrics (advance
512, the icon in the middle), each icon sat left of the center of its circle, by its own
left bearing (seen on the watch: the garage 7 px, the door 8.5 px).

Needs fontTools. Do not edit the output files by hand: run this script again.
"""
import json
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

VERSION = '7.4.47'
TAG = 'Home Automation'
# Icons with this tag are not in the font (see the top).
BRAND = 'Brand / Logo'
# Icons that the rules of shared/icons.js give and that are not in TAG.
EXTRA = ['car', 'circle-small']
# The icons of the rules (shared/icons.js ROW_ICONS). The watch keeps their code points
# (ROW_GLYPHS) for a menu of an older app version in its cache (shared/assets.js).
RULE_ICONS = ['garage', 'car', 'door', 'television', 'desktop-tower', 'lightbulb', 'circle-small']

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
OUT_TTF = os.path.join(APP, 'app', 'assets', 'default.r', 'fonts', 'mdi.ttf')
OUT_JS = os.path.join(APP, 'app', 'shared', 'mdi-glyphs.js')
OUT_LICENSE = os.path.join(HERE, 'MDI-LICENSE.txt')


def set_ink_metrics(font):
    """Move each outline to x = 0 and make its advance width its ink width (see the top)."""
    glyf, hmtx = font['glyf'], font['hmtx']
    for name in font.getGlyphOrder():
        g = glyf[name]
        if g.isComposite():
            sys.exit('composite glyph %s: not supported' % name)
        if g.numberOfContours <= 0:
            continue
        g.recalcBounds(glyf)
        x_min, x_max = g.xMin, g.xMax
        g.coordinates.translate((-x_min, 0))
        g.recalcBounds(glyf)
        hmtx[name] = (x_max - x_min, 0)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    pua = '--pua' in sys.argv[1:]
    if len(args) != 1:
        sys.exit(__doc__)
    mdi = args[0]
    for pkg in ('font', 'svg'):
        meta = json.load(open(os.path.join(mdi, pkg, 'package', 'package.json'), encoding='utf-8'))
        if meta['version'] != VERSION:
            sys.exit('MDI %s package is %s, not %s' % (pkg, meta['version'], VERSION))

    icons = json.load(open(os.path.join(mdi, 'svg', 'package', 'meta.json'), encoding='utf-8'))
    by_name = {m['name']: int(m['codepoint'], 16) for m in icons}
    brand = {m['name'] for m in icons if BRAND in m.get('tags', [])}
    missing = [n for n in EXTRA if n not in by_name]
    if missing:
        sys.exit('not in MDI: %s' % ', '.join(missing))
    # slots: the order of the code points, with the brand icons. names: the icons of the font.
    slots = sorted({m['name'] for m in icons if TAG in m.get('tags', [])} | set(EXTRA))
    names = [n for n in slots if n not in brand]

    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    font = TTFont(os.path.join(mdi, 'font', 'package', 'fonts', 'materialdesignicons-webfont.ttf'))
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=[by_name[n] for n in names])
    sub.subset(font)

    cmap = font.getBestCmap()
    glyphs = {}
    if pua:
        new = {}
        for i, n in enumerate(slots):
            if n in brand:
                continue
            new[0xE000 + i] = cmap[by_name[n]]
            glyphs[n] = 0xE000 + i
        for t in font['cmap'].tables:
            t.cmap = dict(new)
        font['cmap'].tables = [t for t in font['cmap'].tables if t.format in (4, 12)]
        # All code points are below U+FFFF now: add the usual BMP table (platform 3,
        # encoding 1, format 4), for a font engine that reads only that one.
        if not any(t.format == 4 for t in font['cmap'].tables):
            bmp = CmapSubtable.newSubtable(4)
            bmp.platformID, bmp.platEncID, bmp.language = 3, 1, 0
            bmp.cmap = dict(new)
            font['cmap'].tables.insert(0, bmp)
    else:
        glyphs = {n: by_name[n] for n in names}
    set_ink_metrics(font)

    missing = [n for n in names if (by_name[n] if not pua else glyphs[n]) not in font.getBestCmap()]
    if missing:
        sys.exit('no glyph in the font for: %s' % ', '.join(missing))

    os.makedirs(os.path.dirname(OUT_TTF), exist_ok=True)
    font.save(OUT_TTF)

    lines = [
        '// Made by tools/make_icon_font.py. Do not edit: run the script again.',
        '// The MDI name of each icon in assets/default.r/fonts/mdi.ttf and its code point',
        '// in that font (SPEC.md, "Row icons"). MDI %s, Apache-2.0 (tools/MDI-LICENSE.txt).' % VERSION,
        '',
        "export const MDI_VERSION = '%s'" % VERSION,
        '',
        'export const MDI_GLYPHS = {',
    ]
    lines += ["  '%s': 0x%x," % (n, glyphs[n]) for n in names]
    lines[-1] = lines[-1].rstrip(',')
    lines += ['}', '',
              '// The code points of the icons of the rules, for the watch (shared/assets.js). A',
              '// separate export, so that the watch pages do not get MDI_GLYPHS.',
              'export const ROW_GLYPHS = {']
    lines += ["  '%s': 0x%x," % (n, glyphs[n]) for n in RULE_ICONS]
    lines[-1] = lines[-1].rstrip(',')
    lines += ['}', '']
    open(OUT_JS, 'w', encoding='utf-8').write('\n'.join(lines))

    with open(os.path.join(mdi, 'font', 'package', 'LICENSE'), encoding='utf-8') as f:
        open(OUT_LICENSE, 'w', encoding='utf-8').write('MDI %s (@mdi/font, @mdi/svg)\n\n%s' % (VERSION, f.read()))

    print('%d icons, %s: %d bytes, code points %s' % (
        len(names), os.path.relpath(OUT_TTF, APP), os.path.getsize(OUT_TTF), 'U+E000 and up' if pua else 'of MDI'))


if __name__ == '__main__':
    main()
