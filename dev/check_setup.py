"""Check the development setup of HA Menu: what each task needs, and the fix of each gap.

    python3 -I dev/check_setup.py                    all tasks
    python3 -I dev/check_setup.py --task tests       the 4 test suites and the watch app build
    python3 -I dev/check_setup.py --task test-ha     the local test HA of dev/setup.sh
    python3 -I dev/check_setup.py --task spec        the spec page and the icon tools of watch-app/tools
    python3 -I dev/check_setup.py --task watch       an install on a watch (watch-app/tools/deploy.py)
    python3 -I dev/check_setup.py --task watch --bridge
                                                     also look into the bridge room (deploy.py --check:
                                                     it connects to the Zepp relay, installs nothing)

Output: "[ok] ...", "[missing] ... fix: ..." (the task needs it), "[optional] ..." (the task
works without it), "[note] ...". Exit code 0 when the asked task has no "[missing]" line, else 1.

It reads only: it changes nothing in the repository or the state folder, and it never prints a
token or a login. When the test HA runs, --task test-ha sends GET requests to it on 127.0.0.1.
Without --bridge, no request leaves this machine. Standard library only: it runs with the
system python3.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(REPO, 'watch-app', 'app')
DEFAULT_DEV = '~/.cache/zepp-ha-menu'
TASKS = ('tests', 'test-ha', 'spec', 'watch')
NODE_MAJOR = 24  # the tested Node.js version
missing = []
done = set()


def say(tag, msg, fix=None):
    print('[%s] %s%s' % (tag, msg, ' fix: ' + fix if fix else ''), flush=True)
    if tag == 'missing':
        missing.append(msg)


def run(cmd, cwd=None, timeout=60):
    """(exit code, stdout) of cmd; (None, '') when the command is not there."""
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        return None, ''
    return r.returncode, r.stdout


def version_tuple(text):
    return tuple(int(x) for x in re.findall(r'\d+', text)[:3])


def ha_version():
    """HA_VERSION of the environment, else the default in dev/setup.sh."""
    if os.environ.get('HA_VERSION'):
        return os.environ['HA_VERSION']
    with open(os.path.join(REPO, 'dev', 'setup.sh'), encoding='utf-8') as fh:
        m = re.search(r'^HA_VERSION=\$\{HA_VERSION:-([^}]+)\}', fh.read(), re.M)
    return m.group(1) if m else '?'


def python_min():
    with open(os.path.join(REPO, 'pyproject.toml'), encoding='utf-8') as fh:
        m = re.search(r'requires-python\s*=\s*">=\s*([\d.]+)"', fh.read())
    return m.group(1) if m else '3'


def state_folder():
    # An empty value counts as not set, as in dev/setup.sh and the other tools.
    raw = os.environ.get('HA_MENU_DEV') or None
    if raw is None:
        say('ok', 'HA_MENU_DEV is not set: the state folder is the default %s' % DEFAULT_DEV)
        return os.path.expanduser(DEFAULT_DEV)
    if raw.startswith('/absolute/path/'):
        say('missing', 'HA_MENU_DEV has the value of .claude/settings.local.json.example',
            'put your own absolute path there, or remove the line to use %s' % DEFAULT_DEV)
        return raw
    if not os.path.isabs(raw):
        say('missing', 'HA_MENU_DEV=%r is not an absolute path' % raw,
            'set it to an absolute path (no ~), or remove it to use %s' % DEFAULT_DEV)
        return os.path.expanduser(raw)
    say('ok', 'state folder HA_MENU_DEV=%s' % raw)
    return raw


def settings_env():
    """The env keys of .claude/settings.local.json that this shell does not have."""
    path = os.path.join(REPO, '.claude', 'settings.local.json')
    try:
        with open(path, encoding='utf-8') as fh:
            env = json.load(fh).get('env') or {}
    except (OSError, ValueError):
        return
    for key in sorted(env):
        if key.startswith('HA_MENU_') and os.environ.get(key) != env[key]:
            say('note', '.claude/settings.local.json sets %s for Claude Code sessions, and this shell has another '
                        'value. Run the check in a session, or export the same value.' % key)


def check_tests(dev):
    py = os.path.join(dev, 'venv', 'bin', 'python')
    want = ha_version()
    if not os.access(py, os.X_OK):
        say('missing', 'the test venv %s' % os.path.dirname(os.path.dirname(py)), 'dev/setup.sh')
        if not shutil.which('uv'):
            say('missing', 'uv (dev/setup.sh needs it)', 'https://docs.astral.sh/uv/getting-started/installation/')
    else:
        code, out = run([py, '-c', 'import sys, importlib.metadata as m\n'
                                   'print(".".join(map(str, sys.version_info[:3])))\n'
                                   'for p in ("homeassistant", "pytest-homeassistant"):\n'
                                   '    try: print(m.version(p))\n'
                                   '    except m.PackageNotFoundError: print("none")'])
        lines = out.split() if code == 0 else []
        if len(lines) != 3:
            say('missing', 'the test venv %s does not run' % os.path.dirname(os.path.dirname(py)), 'dev/setup.sh')
        else:
            pyv, hav, phv = lines
            need = python_min()
            if version_tuple(pyv) >= version_tuple(need):
                say('ok', 'venv Python %s (needs %s or later)' % (pyv, need))
            else:
                say('missing', 'venv Python %s, needs %s or later' % (pyv, need),
                    'delete %s/venv, then dev/setup.sh' % dev)
            for name, got in (('homeassistant', hav), ('pytest-homeassistant', phv)):
                if got == want:
                    say('ok', '%s %s' % (name, got))
                else:
                    say('missing', '%s %s, the tests need %s' % (name, got, want), 'dev/setup.sh')
    code, out = run(['node', '--version'])
    if code != 0:
        say('missing', 'Node.js (the panel tests, the watch app tests and the build)',
            'install Node.js %d or later with npm' % NODE_MAJOR)
    elif version_tuple(out)[:1] >= (NODE_MAJOR,):
        say('ok', 'Node.js %s' % out.strip())
    else:
        say('missing', 'Node.js %s, the tests need %d or later' % (out.strip(), NODE_MAJOR),
            'install Node.js %d or later' % NODE_MAJOR)
    check_watch_packages()


def check_watch_packages():
    if 'packages' in done:
        return
    done.add('packages')
    if not shutil.which('npm'):
        say('missing', 'npm', 'install Node.js %d or later with npm' % NODE_MAJOR)
        return
    if not os.path.isdir(os.path.join(APP, 'node_modules')):
        say('missing', 'the node packages of the watch app (watch-app/app/node_modules)', 'cd watch-app/app && npm ci')
        return
    code, _ = run(['npm', 'ls', '--depth=0'], cwd=APP)
    if code == 0:
        say('ok', 'watch-app/app/node_modules matches package.json')
    else:
        say('missing', 'watch-app/app/node_modules does not match package.json', 'cd watch-app/app && npm ci')
    if os.access(os.path.join(APP, 'node_modules', '.bin', 'zeus'), os.X_OK):
        say('ok', 'the local Zeus CLI watch-app/app/node_modules/.bin/zeus (npx zeus)')
    else:
        say('missing', 'the local Zeus CLI in watch-app/app/node_modules', 'cd watch-app/app && npm ci')


def read_store(dev, key):
    try:
        with open(os.path.join(dev, 'hass-config', '.storage', key), encoding='utf-8') as fh:
            return json.load(fh).get('data') or {}
    except (OSError, ValueError):
        return None


def test_ha_pid(dev):
    """The pid in dev/hass.pid when that process is the test HA of dev, else None. The pid file
    can be stale: after a reboot or a crash, its pid can be another process (dev/hass.sh, ours)."""
    try:
        with open(os.path.join(dev, 'hass.pid'), encoding='utf-8') as fh:
            pid = int(fh.read().strip())
    except (OSError, ValueError):
        return None
    _, out = run(['ps', '-ww', '-o', 'args=', '-p', str(pid)])
    args = out.split()
    want = os.path.normpath(os.path.join(dev, 'hass-config'))
    if any(a == '-c' and os.path.normpath(b) == want for a, b in zip(args, args[1:])):
        return pid
    say('note', '%s/hass.pid names pid %d, and that process is not the test HA of %s' % (dev, pid, dev))
    return None


def check_test_ha(dev):
    port = os.environ.get('HA_MENU_PORT') or '8123'
    if not os.access(os.path.join(dev, 'venv', 'bin', 'hass'), os.X_OK):
        say('missing', 'the test HA (no %s/venv/bin/hass)' % dev, 'dev/setup.sh')
        return
    cfg = os.path.join(dev, 'hass-config')
    if not os.path.isfile(os.path.join(cfg, 'configuration.yaml')):
        say('missing', 'the test HA config %s' % cfg, 'dev/setup.sh')
        return
    link = os.path.join(cfg, 'custom_components', 'ha_menu')
    if os.path.realpath(link) == os.path.realpath(os.path.join(REPO, 'custom_components', 'ha_menu')):
        say('ok', 'the test HA loads ha_menu from this repository')
    else:
        say('missing', 'the test HA does not load ha_menu from this repository (%s)' % link, 'dev/setup.sh')
    auth = read_store(dev, 'auth')
    if auth and any(u.get('is_owner') for u in auth.get('users', [])):
        say('ok', 'the test HA has an owner ("Make a watch token" works)')
    else:
        say('missing', 'no owner on the test HA ("Make a watch token" fails)', 'dev/setup.sh')
    entries = read_store(dev, 'core.config_entries')
    if entries and any(e.get('domain') == 'ha_menu' for e in entries.get('entries', [])):
        say('ok', 'the ha_menu config entry')
    else:
        say('missing', 'no ha_menu config entry on the test HA', 'dev/setup.sh')
    if os.path.isfile(os.path.join(dev, 'test-token')):
        say('ok', 'the admin token file %s/test-token' % dev)
    else:
        say('missing', 'no admin token file %s/test-token' % dev, 'dev/setup.sh')
    pid = test_ha_pid(dev)
    check_camera_requirements(dev)
    if pid:
        say('ok', 'the test HA runs (pid %d), port %s' % (pid, port))
        check_demo(dev, port)
    else:
        say('note', 'the test HA does not run. Start it: dev/hass.sh start (port %s). The check of the demo '
                    'entities needs it' % port)
    if not os.path.exists('/usr/bin/google-chrome'):
        say('optional', 'no /usr/bin/google-chrome: dev/e2e/panel.py, dev/panel-checks and dev/docs/panel_shots.py '
                        'need it (Playwright uses it)')


def check_camera_requirements(dev):
    """The demo camera imports turbojpeg. Without it the demo integration fails (no demo entities)."""
    code, out = run([os.path.join(dev, 'venv', 'bin', 'python'), '-I', '-c',
                     'import json, os, importlib.metadata as m, homeassistant as h\n'
                     'p = os.path.join(os.path.dirname(h.__file__), "components", "camera", "manifest.json")\n'
                     'for r in json.load(open(p))["requirements"]:\n'
                     '    n, _, v = r.partition("==")\n'
                     '    try: got = m.version(n)\n'
                     '    except m.PackageNotFoundError: got = "none"\n'
                     '    print(r, got, v)'])
    rows = [line.split() for line in out.splitlines()] if code == 0 else []
    if not rows or any(len(r) != 3 for r in rows):
        say('missing', 'cannot read the camera requirements of the HA in the venv', 'dev/setup.sh')
        return
    bad = ['%s (venv: %s)' % (req, got) for req, got, want in rows if got != want]
    if bad:
        say('missing', 'the venv does not have the requirements of the HA camera integration: %s. The demo integration '
                       'of the test HA then fails, and the demo entities of the e2e checks are missing' % ', '.join(bad),
            'dev/setup.sh (it installs them and restarts the test HA)')
    else:
        say('ok', 'the camera requirements of the demo integration: %s' % ', '.join(r[0] for r in rows))


def check_demo(dev, port):
    """GET a demo entity from the test HA on 127.0.0.1. HA loads its integrations after its API is up:
    wait up to 30 s."""
    try:
        with open(os.path.join(dev, 'test-token'), encoding='utf-8') as fh:
            token = fh.read().strip()
    except OSError:
        return
    url = 'http://127.0.0.1:%s/api/states/sensor.outside_temperature' % port
    status = None
    for _ in range(15):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token}),
                                        timeout=5) as r:
                status = r.status
                # An entity of the registry whose integration did not load: state "unavailable", restored.
                if json.load(r).get('state') == 'unavailable':
                    status = 'unavailable'
        except urllib.error.HTTPError as e:
            status = e.code
        except (OSError, ValueError):
            status = None
        if status in (200, 401, 403):
            break
        time.sleep(2)
    log = os.path.join(dev, 'hass-config', 'home-assistant.log')
    if status == 200:
        say('ok', 'the demo entities of the test HA (sensor.outside_temperature)')
    elif status in (401, 403):
        say('missing', 'the HA on 127.0.0.1:%s does not accept the token in %s/test-token' % (port, dev),
            'set HA_MENU_PORT to the port of this test HA, or run dev/setup.sh')
    elif status in (404, 'unavailable'):
        say('missing', 'no demo entities on the test HA (sensor.outside_temperature): the demo integration did not '
                       'load, and the e2e checks fail',
            "read the lines 'Error setting up entry Demo' and 'No module named' in %s, then dev/setup.sh" % log)
    else:
        say('missing', 'the test HA does not answer on 127.0.0.1:%s (HTTP %s)' % (port, status),
            'dev/hass.sh restart, and read %s/hass.log' % dev)


def check_watch():
    check_watch_packages()
    path = os.path.expanduser('~/.zepp/.zeus')
    token = ''
    try:
        with open(path, encoding='utf-8', errors='replace') as fh:
            for line in fh:
                key, _, value = line.strip().partition('=')
                if key.endswith('__token'):
                    token = value.strip()
    except OSError:
        pass
    if token:
        say('ok', 'zeus login: %s has a login token (not checked with the Zepp server)' % path)
    else:
        say('missing', 'no zeus login (%s has no login token)' % path,
            'cd watch-app/app && npx zeus login --no-browser (a Zepp developer account; the same account as the '
            'Zepp App. It prints a login URL; on a machine with a browser, leave out --no-browser)')
    say('note', 'the watch: Developer Mode in the Zepp App, and Bridge on there (Profile, the watch, Developer Mode). '
                'The bridge room: --bridge.')


def check_bridge():
    print('== bridge room (deploy.py --check: it connects to the Zepp relay, installs nothing)', flush=True)
    code = subprocess.call([sys.executable, '-I', os.path.join(REPO, 'watch-app', 'tools', 'deploy.py'), '--check'],
                           stdin=subprocess.DEVNULL)
    if code == 0:
        say('ok', 'the bridge room has a client to install to')
    else:
        say('missing', 'the bridge room check failed (exit code %d)' % code, 'read the [FAIL] line above')


def check_spec():
    """The Python modules of watch-app/tools, in the python3 that runs this check (as `python3 -I`)."""
    import importlib.util
    for mod, pkg, what, need in (('markdown', 'markdown', 'spec_page.py', True),
                                 ('fontTools', 'fonttools', 'spec_page.py and make_icon_font.py', True),
                                 ('PIL', 'pillow', 'make_icons.py and make_app_icon.py', False)):
        if importlib.util.find_spec(mod) is not None:
            say('ok', 'python3 module %s (%s)' % (mod, what))
        elif need:
            # python3 -I does not read the user site folder: a pip install --user is not seen.
            say('missing', 'python3 module %s (%s)' % (mod, what),
                'the python3-%s package of your OS (for example apt install python3-%s), or pip install %s '
                'into the python3 that runs the tools (not --user: python3 -I does not see it)' % (pkg, pkg, pkg))
        else:
            say('optional', 'no python3 module %s: only %s need it (install %s)' % (mod, what, pkg))


def check_artefacts():
    for key, what in (('HA_MENU_SPEC_ARTIFACT', 'the spec page (skill reviewing-ha-app-changes)'),
                      ('HA_MENU_DESIGN_ARTIFACT', 'the design boards (CLAUDE.md, "Design artefact")'),
                      ('HA_MENU_STORE_ARTIFACT', 'the store page (watch-app/store/README.md)')):
        if os.environ.get(key):
            say('ok', '%s is set: the skills publish %s to that artefact' % (key, what))
        else:
            say('optional', '%s is not set: the skills make %s locally and never publish. To publish, put the '
                            'slug of your artefact in .claude/settings.local.json (see the .example file)' % (key, what))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--task', choices=TASKS + ('all',), default='all')
    ap.add_argument('--bridge', action='store_true', help='with the task watch: also check the bridge room')
    a = ap.parse_args()
    tasks = TASKS if a.task == 'all' else (a.task,)
    print('== repository %s' % REPO, flush=True)
    dev = state_folder()
    settings_env()
    if 'tests' in tasks:
        print('== tests: pytest, the panel tests, the watch app tests and the build', flush=True)
        check_tests(dev)
    if 'test-ha' in tasks:
        print('== test-ha: the local test HA of dev/setup.sh, dev/e2e/all.sh', flush=True)
        check_test_ha(dev)
    if 'spec' in tasks:
        print('== spec: the spec page (watch-app/tools/spec_page.py) and the icon tools', flush=True)
        check_spec()
    if 'watch' in tasks:
        print('== watch: an install on a watch (watch-app/tools/deploy.py)', flush=True)
        check_watch()
        if a.bridge and not missing:
            check_bridge()
    print('== optional: the artefacts of the review pages', flush=True)
    check_artefacts()
    if missing:
        print('NOT READY: %d part(s) missing for --task %s.' % (len(missing), a.task))
        sys.exit(1)
    print('READY for --task %s.' % a.task)


if __name__ == '__main__':
    main()
