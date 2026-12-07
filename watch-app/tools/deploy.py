"""Put the HA Menu watch app on a watch through the Developer Bridge of the Zeus CLI.

    python3 -I watch-app/tools/deploy.py --check          the checks and the bridge room only, installs nothing
    python3 -I watch-app/tools/deploy.py                  install to the one phone app in the bridge room
    python3 -I watch-app/tools/deploy.py --client NAME    install to this bridge client (a name from --check)
    python3 -I watch-app/tools/deploy.py --allow-dirty    also install uncommitted changes in watch-app/app/
    python3 -I watch-app/tools/deploy.py --screenshot     a watch screenshot only, no install
    python3 -I watch-app/tools/deploy.py --screenshot --as ID
                                                          also copy the screenshot to watch-app/spec/shots/ID.png,
                                                          the picture of screen ID on the spec page (ID: an id in
                                                          watch-app/spec/screens.json). --as works with an install too.
    python3 -I watch-app/tools/deploy.py --log SECONDS    install, then keep the bridge session open for SECONDS
                                                          and record the watch log. While it runs, create the file
                                                          $HA_MENU_DEV/shot-now to get a screenshot.

The app is watch-app/app/ of the repository that holds this file. Run it from any folder.
It needs `npm ci` in watch-app/app and a `zeus login` (dev/check_setup.py --task watch checks both).

The files go to $HA_MENU_DEV (default ~/.cache/zepp-ha-menu), never into watch-app/app/
(`zeus dev` rebuilds on every file there): bridge-*.log (the terminal), bridge-ws-*.log (the
relay messages), watch-*.png (screenshots), watchlog-*.txt (--log), and installed.rev (the
commit on the watch, written after each install that the relay confirmed).

Exit codes: 0 installed (or --check passed), 1 a check failed or a wrong option, 2 the bridge failed.

The bridge code is in bridge.py next to this file. A session ends with the bridge command
`exit`, never with a kill.
"""
import argparse
import importlib.util
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(TOOLS))
APP = os.path.join(REPO, 'watch-app', 'app')
SCREENS = os.path.join(REPO, 'watch-app', 'spec', 'screens.json')
SHOTS = os.path.join(REPO, 'watch-app', 'spec', 'shots')
LOGS = os.path.expanduser(os.environ.get('HA_MENU_DEV') or '~/.cache/zepp-ha-menu')
INSTALLED = os.path.join(LOGS, 'installed.rev')
TRIGGER = os.path.join(LOGS, 'shot-now')
DEVICE = 'Amazfit T-Rex 3 Pro (48mm)'  # a device name of the Zeus CLI, not the app.json target

# python3 -I does not put the folder of this file on sys.path: load bridge.py by its path.
_spec = importlib.util.spec_from_file_location('ha_menu_bridge', os.path.join(TOOLS, 'bridge.py'))
bridge = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bridge)
say = bridge.say


def check_tree(allow_dirty):
    """The build uses the working tree of watch-app/app/. Another session can have work in progress there."""
    out = subprocess.run(['git', 'status', '--short', '--', 'watch-app/app'], cwd=REPO,
                         capture_output=True, text=True).stdout.strip()
    if not out:
        say('ok', 'watch-app/app/ is committed')
        return True
    if allow_dirty:
        say('note', 'uncommitted changes in watch-app/app/ go to the watch (--allow-dirty):\n' + out)
        return True
    say('FAIL', 'uncommitted changes in watch-app/app/; the build would take them to the watch. '
                'Commit them, or install them on purpose with --allow-dirty:\n' + out)
    if re.search(r'(^|\s)watch-app/app/\.gitignore$', out, re.M):
        say('note', 'zeus dev rewrites watch-app/app/.gitignore (then git ignores package-lock.json). '
                    'Do not commit that change. Restore the file: git checkout -- watch-app/app/.gitignore')
    return False


def check_no_token():
    """No HA token in the source: the token goes into the Settings App on the phone only."""
    hits = subprocess.run(['grep', '-rlE', r'eyJ[A-Za-z0-9_-]{20,}\.', '--exclude-dir=node_modules',
                           '--exclude-dir=dist', APP], capture_output=True, text=True).stdout.strip()
    if hits:
        say('FAIL', 'a JWT-like string (an HA token?) is in the source: ' + hits.replace('\n', ', '))
        return False
    say('ok', 'no token-like string in watch-app/app/')
    return True


def screen_ids():
    """The screen ids of the spec page, in the order of watch-app/spec/screens.json."""
    with open(SCREENS, encoding='utf-8') as fh:
        return [s['id'] for s in json.load(fh)['screens']]


def shot(b, stamp, as_id=None):
    """A watch screenshot to LOGS/watch-<stamp>.png. as_id: also copy it to SHOTS/<as_id>.png."""
    path = bridge.screenshot(b, os.path.join(LOGS, 'watch-%s.png' % stamp))
    if path and as_id:
        dst = os.path.join(SHOTS, as_id + '.png')
        try:
            os.makedirs(SHOTS, exist_ok=True)
            shutil.copyfile(path, dst)
            say('ok', 'spec picture of screen %r: %s. Check it for personal data before a commit.' % (as_id, dst))
        except OSError as e:
            say('note', 'screenshot not copied to %s: %s' % (dst, e))
    return path


def record_install(dirty):
    rev = subprocess.run(['git', '-C', REPO, 'rev-parse', '--short', 'HEAD'], capture_output=True,
                         text=True).stdout.strip()
    with open(INSTALLED, 'w') as fh:
        fh.write('%s%s %s\n' % (rev, '+dirty' if dirty else '', time.strftime('%Y-%m-%dT%H:%M:%S')))
    say('ok', 'recorded the installed commit in %s: %s%s' % (INSTALLED, rev, ' (+ uncommitted changes)' if dirty else ''))


def record_log(b, secs, stamp, n0):
    """Keep the session open for secs and save the terminal and the relay messages to
    LOGS/watchlog-<stamp>.txt. The bridge shows the watch log (console.log of the app and its
    errors) only for an app that this session installed. A screenshot when TRIGGER exists."""
    if os.path.exists(TRIGGER):
        os.remove(TRIGGER)
    say('info', 'recording the watch log for %d s. Use the app on the watch now. A screenshot: create %s'
        % (secs, TRIGGER))
    start = time.time()
    end, k = start + secs, 0
    try:
        while time.time() < end and not b.eof:
            b.read_until(bridge.NEVER, 1)
            if os.path.exists(TRIGGER) and not b.eof:
                os.remove(TRIGGER)
                k += 1
                shot(b, '%s-%d' % (stamp, k))
    except KeyboardInterrupt:
        say('note', 'stopped before the end of the %d s' % secs)
    finally:
        with open(b.out.name, 'rb') as fh:
            term = bridge.ANSI.sub(b'', fh.read()).decode(errors='replace')
        out = os.path.join(LOGS, 'watchlog-%s.txt' % stamp)
        with open(out, 'w', encoding='utf-8') as fh:
            fh.write('== terminal ==\n' + term + '\n== relay ==\n')
            for m in b.messages()[n0:]:
                fh.write(json.dumps(m, ensure_ascii=False)[:2000] + '\n')
        say('note' if b.eof else 'ok', 'watch log: %s' % out)
    if b.eof:
        say('FAIL', 'the bridge session ended after %d of %d s; the watch log has only that part. See %s'
            % (int(time.time() - start), secs, b.out.name))
        return False
    return True


def run(stamp, a):
    """True: installed (the relay reported success), or --check passed, or the screenshot came."""
    b, clients, host = bridge.open_room(stamp, a.client, APP, LOGS)
    try:
        if clients is None:
            say('FAIL', 'zeus bridge did not start, or the relay sent no client list in 20 s; see %s and %s'
                % (b.out.name, b.wslog))
            return False
        bridge.show_room(clients, host)
        debug = bridge.online_debug(clients)
        if not debug:
            say('FAIL', 'no phone app and no simulator in the room, on all addresses of the relay. The relay groups '
                        'the clients by Zepp account. Compare the account ID in the Zepp App (Profile) with the '
                        'userID above: if they differ, log in the CLI with the account of the app. If they are '
                        'the same: Zepp App, Profile, the watch, Developer Mode, turn Bridge on (or off and on).')
            return False
        if a.check:
            return True
        name = bridge.pick(debug, a.client)
        if not name:
            say('FAIL', 'cannot choose a client from %s; give --client NAME' % debug)
            return False
        if not bridge.connect(b, debug, name):
            return False
        if a.screenshot:
            return shot(b, stamp, a.as_id) is not None
        n0 = len(b.messages())
        line = bridge.install(b, a.device) or ('the bridge session ended' if b.eof else 'no result in 300 s')
        if not re.match(r'Install [\w ]+ result: success', line):
            say('FAIL', 'install: %s; see %s and %s' % (line, b.out.name, b.wslog))
            return False
        say('ok', 'installed on the watch through %r: "%s"' % (name, line))
        record_install(a.allow_dirty)
        shot(b, stamp, a.as_id)
        if a.log:
            return record_log(b, a.log, stamp, n0)
        return True
    finally:
        b.close()


def stop_on_term(signum, frame):
    raise KeyboardInterrupt()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true', help='the checks and the bridge room only, no install')
    ap.add_argument('--client', help='the bridge client to install to (default: the one phone app)')
    ap.add_argument('--allow-dirty', action='store_true', help='install uncommitted changes in watch-app/app/')
    ap.add_argument('--device', default=DEVICE, help='the device name of the Zeus CLI (default: %(default)s)')
    ap.add_argument('--screenshot', action='store_true', help='a watch screenshot only, no install')
    ap.add_argument('--as', dest='as_id', metavar='ID',
                    help='copy the watch screenshot to watch-app/spec/shots/ID.png (ID: a screen id in screens.json)')
    ap.add_argument('--log', type=int, metavar='SECONDS',
                    help='after the install, keep the session open for SECONDS and record the watch log')
    a = ap.parse_args()
    if a.log is not None and (a.log <= 0 or a.check or a.screenshot):
        say('FAIL', '--log needs a number of seconds above 0 and an install: not with --check or --screenshot')
        sys.exit(1)
    if a.as_id is not None:
        if a.check:
            say('FAIL', '--as needs a screenshot: use it with --screenshot or with an install, not with --check')
            sys.exit(1)
        ids = screen_ids()
        if a.as_id not in ids:
            say('FAIL', '--as %r is not a screen id in %s. The ids: %s' % (a.as_id, SCREENS, ', '.join(ids)))
            sys.exit(1)
    raw = os.environ.get('HA_MENU_DEV') or ''  # empty: the default, as in dev/setup.sh
    if raw.startswith('/absolute/path/'):
        say('FAIL', 'HA_MENU_DEV has the value of .claude/settings.local.json.example. Put your own absolute path '
                    'there, or remove the line to use ~/.cache/zepp-ha-menu')
        sys.exit(1)
    if raw and not os.path.isabs(raw):
        say('FAIL', 'HA_MENU_DEV=%r is not an absolute path. Set it to an absolute path (no ~), or remove it to '
                    'use ~/.cache/zepp-ha-menu' % raw)
        sys.exit(1)
    os.makedirs(LOGS, exist_ok=True)
    # A kill or a closed terminal also ends the session with `exit`.
    signal.signal(signal.SIGTERM, stop_on_term)
    signal.signal(signal.SIGHUP, stop_on_term)
    stamp = time.strftime('%Y%m%d-%H%M%S')

    ok = bridge.check_login(APP) is not None
    if not a.screenshot:
        ok = check_tree(a.allow_dirty or a.check) and ok
        ok = check_no_token() and ok
    if not ok:
        sys.exit(1)
    try:
        done = run(stamp, a)
    except KeyboardInterrupt:
        say('note', 'stopped')
        done = False
    sys.exit(0 if done else 2)


if __name__ == '__main__':
    main()
