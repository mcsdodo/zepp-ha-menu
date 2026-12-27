"""HA Menu: make the files of the Zepp store form, and check the package.

    python -I watch-app/tools/store_kit.py [--out DIR | --page DIR] [--package FILE.zab]

Default DIR: $HA_MENU_DEV/store (HA_MENU_DEV default ~/.cache/zepp-ha-menu). Keep it outside the
repository. The form and the steps: watch-app/store/README.md.

The script writes to DIR:
  - icon-240.png            the store icon, from make_app_icon.py
  - screenshots/N-NAME.png  360 x 360, round, transparent outside the circle, from docs/images/
  - LANG/name.txt, profile.txt, details.txt, whats-new.txt   from watch-app/store/LANG.md
  - privacy.txt             docs/privacy.md as plain text
  - review-notes.txt        from watch-app/store/review-notes.md
  - permissions.txt         the permissions of app.json
  - index.html              all of this on one page, with a Copy button for each text

--page DIR writes the files to DIR/X.Y.Z, and DIR/index.html with a tab for each release in DIR.
The folders of the older releases stay as they are.

The script stops (exit 1) if the part "New in X.Y.Z" of LANG.md is not for the version of
watch-app/app/app.json: each store version needs its own text. It also stops if a text is longer than
the Zepp form takes.

--package reads the manifest.json of a `zeus build` package. The script stops (exit 1) if its
version or its watches are not those of watch-app/app/app.json.

Other PNG files in DIR/screenshots are removed: a picture of an older run must not go to the store.

Only Pillow is needed (the venv of dev/setup.sh has it).
"""
import argparse
import html
import json
import os
import re
import subprocess
import sys
import zipfile

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
ROOT = os.path.dirname(APP)

# The order of the form.
SHOTS = ('demo', 'group', 'cover', 'level', 'history', 'select', 'card-demo', 'card-confirm')
SHOT_SIZE = 360    # "The output size" of the store
SS = 4             # supersampling of the circle
LANGUAGES = ('en-US', 'sk-SK')
PARTS = {'App name': 'name', 'Profile': 'profile', 'Details': 'details', 'New in': 'whats-new'}
LABELS = {'name': 'App name', 'profile': 'App profile', 'details': 'App details', 'whats-new': 'New Version Introduction'}
LIMITS = {'name': 30, 'profile': 100, 'details': 1500, 'whats-new': 200, 'privacy': 2000}    # the form cuts a longer text
COMMON = {'privacy': 'Privacy statement', 'review-notes': 'Review notes', 'permissions': 'Calling permissions'}


def read(*path):
    with open(os.path.join(ROOT, *path), encoding='utf-8') as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text.strip() + '\n')


def fail(text):
    sys.exit('store_kit.py: ' + text)


def round_shot(src):
    """The watch picture at the store size, with nothing outside the circle."""
    img = Image.open(src).convert('RGBA').resize((SHOT_SIZE, SHOT_SIZE), Image.LANCZOS)
    big = SHOT_SIZE * SS
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    out.paste(img, mask=mask.resize(img.size, Image.BOX))
    return out


def sections(name):
    """The parts of watch-app/store/NAME.md: {heading: text}."""
    return dict(re.findall(r'^## (.+)\n+((?:(?!## ).*\n?)*)', read('watch-app', 'store', name + '.md'), re.M))


def parts(lang):
    """The parts of watch-app/store/LANG.md, {file name: text}, and the version of its part "New in X.Y.Z"."""
    found, version = {}, None
    for heading, text in sections(lang).items():
        new = re.fullmatch(r'New in (\d+\.\d+\.\d+)', heading)
        if new:
            heading, version = 'New in', new[1]
        found[heading] = text
    if sorted(found) != sorted(PARTS):
        fail('%s.md must have the parts %s, it has %s' % (lang, ', '.join(PARTS), ', '.join(found)))
    return {PARTS[k]: v.strip() for k, v in found.items()}, version


def shape(text):
    """The kind of each line. Two languages with one content have the same shape."""
    return ['-' if s.startswith('- ') else '1' if re.match(r'\d+\. ', s) else 't' if s else '' for s in text.split('\n')]


def plain(md):
    """Markdown as plain text: no heading marks, no code marks, no links."""
    md = re.sub(r'^#+ ', '', md, flags=re.M)
    md = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1 (\2)', md)
    return md.replace('`', '').replace('**', '')


def form_panel(folder, prefix, version):
    """The form of one release, from the files of its kit. A kit of an older release can have fewer files."""
    def text(*path):
        path = os.path.join(folder, *path)
        if not os.path.exists(path):
            return None
        with open(path, encoding='utf-8') as f:
            return f.read().strip()

    def field(label, value):
        if value is None:
            return ''
        return ('<section><header><h3>%s <small>%d characters</small></h3><button type="button" class="copy">Copy</button></header>'
                '<pre>%s</pre></section>' % (html.escape(label), len(value), html.escape(value)))

    def picture(path):
        name = html.escape(os.path.basename(path))
        return ('<figure><img src="%s" alt="%s"><figcaption>%s</figcaption>'
                '<button type="button" class="save" aria-label="Download %s" hidden>Download</button></figure>'
                % (html.escape(prefix + path), name, name, name))

    body = ['<p>Upload the package HA_Menu-%s.zab. Then copy each text into its field.</p>' % version]
    for lang in LANGUAGES:
        body.append('<h2>%s</h2>' % lang)
        body += [field(label, text(lang, name + '.txt')) for name, label in LABELS.items()]
    body.append('<h2>All languages</h2>')
    body += [field(label, text(name + '.txt')) for name, label in COMMON.items()]
    shots = sorted(os.listdir(os.path.join(folder, 'screenshots')), key=lambda n: int(n.split('-')[0]))
    body.append('<h2>Pictures</h2><p>The same screenshots for each language, in this order.</p><div class="shots">')
    body += [picture('icon-240.png')] + [picture('screenshots/' + n) for n in shots]
    body.append('</div>')
    return '\n'.join(body)


def form_page(app_id, kits):
    """The forms of the releases, [(version, folder, prefix)], newest first, with a tab for each one."""
    tabs, panels = [], []
    for i, (version, folder, prefix) in enumerate(kits):
        key = 'v' + version.replace('.', '-')
        tabs.append('<button type="button" role="tab" id="tab-%s" aria-controls="%s" aria-selected="%s">%s</button>'
                    % (key, key, 'false' if i else 'true', version))
        panels.append('<div role="tabpanel" id="%s" aria-labelledby="tab-%s"%s>\n%s\n</div>'
                      % (key, key, ' hidden' if i else '', form_panel(folder, prefix, version)))
    page = read('watch-app', 'store', 'form.html')
    for key, value in (('APPID', str(app_id)), ('TABS', '\n'.join(tabs)), ('PANELS', '\n'.join(panels))):
        page = page.replace('@%s@' % key, value)
    return page


def release_folders(folder):
    """The folders X.Y.Z in folder, newest first."""
    names = [n for n in os.listdir(folder) if re.fullmatch(r'\d+\.\d+\.\d+', n)]
    return sorted(names, key=lambda n: [int(x) for x in n.split('.')], reverse=True)


def check_package(path):
    app = json.loads(read('watch-app', 'app', 'app.json'))
    want = app['app']['version']
    watches = {p['deviceSource'] for t in app['targets'].values() for p in t['platforms']}
    with zipfile.ZipFile(path) as z:
        zpks = json.loads(z.read('manifest.json'))['zpks']
    for zpk in zpks:
        got = zpk['version']
        if (got['code'], got['name']) != (want['code'], want['name']):
            fail('the package has the version %s (code %s), app.json has %s (code %s). Build it again.'
                 % (got['name'], got['code'], want['name'], want['code']))
    got = {p['deviceSource'] for zpk in zpks for p in zpk['platforms']}
    if got != watches:
        fail('the watches of the package are not those of app.json: missing %s, extra %s. Build it again.'
             % (sorted(watches - got), sorted(got - watches)))
    print('package ok: version %s (code %s), %d device codes' % (want['name'], want['code'], len(got)))


def main():
    dev = os.environ.get('HA_MENU_DEV') or os.path.expanduser('~/.cache/zepp-ha-menu')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=os.path.join(dev, 'store'), help='the folder of the files (default: %(default)s)')
    ap.add_argument('--page', help='the folder of the page with a tab for each release')
    ap.add_argument('--package', help='the .zab of `zeus build` to check')
    args = ap.parse_args()

    if args.package:
        check_package(args.package)
    texts, versions = {}, {}
    for lang in LANGUAGES:
        texts[lang], versions[lang] = parts(lang)
    for lang in LANGUAGES[1:]:
        for name, text in texts[lang].items():
            if shape(text) != shape(texts[LANGUAGES[0]][name]):
                fail('%s.md and %s.md do not have the same lines in "%s"' % (LANGUAGES[0], lang, name))

    for lang, files in texts.items():
        for name, text in files.items():
            if len(text) > LIMITS[name]:
                fail('%s.md: "%s" has %d characters, the Zepp form takes %d. Shorten it.'
                     % (lang, LABELS[name], len(text), LIMITS[name]))

    app = json.loads(read('watch-app', 'app', 'app.json'))
    want = app['app']['version']['name']
    for lang, version in versions.items():
        if version != want:
            fail('%s.md has the part "New in %s", app.json has the version %s. Write what is new in %s.'
                 % (lang, version, want, want))
    privacy = plain(read('docs', 'privacy.md')).strip()
    if len(privacy) > LIMITS['privacy']:
        fail('docs/privacy.md has %d characters as plain text, the Zepp form takes %d. Shorten it.' % (len(privacy), LIMITS['privacy']))
    notes = sections('review-notes')['Text'].strip()
    if args.page:
        args.out = os.path.join(args.page, want)

    for lang, files in texts.items():
        for name, text in files.items():
            write(os.path.join(args.out, lang, name + '.txt'), text)
            print('%s %s: %d characters' % (lang, name, len(text)))
    write(os.path.join(args.out, 'privacy.txt'), privacy)
    write(os.path.join(args.out, 'review-notes.txt'), notes)
    write(os.path.join(args.out, 'permissions.txt'), '\n'.join(app['permissions']))
    shots = os.path.join(args.out, 'screenshots')
    os.makedirs(shots, exist_ok=True)
    for name in os.listdir(shots):
        if name.endswith('.png'):
            os.remove(os.path.join(shots, name))
    for i, name in enumerate(SHOTS, 1):
        round_shot(os.path.join(ROOT, 'docs', 'images', 'watch-%s.png' % name)).save(
            os.path.join(shots, '%d-%s.png' % (i, name)), optimize=True)
    subprocess.run([sys.executable, '-I', os.path.join(HERE, 'make_app_icon.py'), '--store',
                    os.path.join(args.out, 'icon-240.png')], check=True)
    app_id = app['app']['appId']
    write(os.path.join(args.out, 'index.html'), form_page(app_id, [(want, args.out, '')]))
    if args.page:
        kits = [(v, os.path.join(args.page, v), v + '/') for v in release_folders(args.page)]
        write(os.path.join(args.page, 'index.html'), form_page(app_id, kits))
    print('wrote %s' % (args.page or args.out))


if __name__ == '__main__':
    main()
