"""The Developer Bridge of the Zeus CLI, driven from a script. Used by deploy.py.

`zeus bridge` is an interactive shell (vorpal), so it runs here in a pseudo-terminal.
wshook.js (next to this file) writes each message of the bridge relay to a log, because
the terminal does not show all of them (for example the result of an install).

How the bridge works: the CLI, the Zepp App on the phone and the simulator each connect
out to a Zepp cloud relay. The relay puts the clients of one Zepp account in one room. The
CLI sees only its own room. "No connectable online App or Simulator." means: the room has
no phone app and no simulator. It is not a network fault between this machine and the phone.

The relay host has more than one address, and each address has its own room for the same
account. DNS gives the CLI one address at random, so the phone can be in the room of
another address. open_room() tries each address until a room has a client.

End a bridge session with the bridge command `exit`, never with a signal: after a kill,
the phone app can leave the room until Bridge is turned off and on in the Zepp App.

Standard library only: it runs with the system python3.
"""
import json
import os
import pty
import re
import select
import socket
import subprocess
import time

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'wshook.js')
NEVER = rb'(?!x)x'  # a pattern that never matches: read_until(NEVER, n) waits n s
ANSI = re.compile(rb'\x1b\[[0-9;?]*[A-Za-z]')
EXIT_WAIT = 20  # seconds for zeus bridge to end after `exit`


def say(tag, msg):
    print('[%s] %s' % (tag, msg), flush=True)


def zeus_bin(app):
    """The local zeus of the Zeus project in app (npm ci there installs it), or None."""
    path = os.path.join(app, 'node_modules', '.bin', 'zeus')
    return path if os.access(path, os.X_OK) else None


def check_login(app):
    """The userID of the zeus login, or None. zeus status asks the Zepp server."""
    zeus = zeus_bin(app)
    if not zeus:
        say('FAIL', 'no zeus in %s/node_modules. Run `npm ci` in that folder.' % app)
        return None
    out = subprocess.run([zeus, 'status'], cwd=app, capture_output=True, text=True,
                         stdin=subprocess.DEVNULL, timeout=60).stdout
    uid = re.search(r'userID:\s*(\S+)', out)
    if 'login status: logged' not in out:
        say('FAIL', 'zeus is not logged in. In a terminal: `cd %s && npx zeus login --no-browser` (it prints a '
                    'login URL; on a machine with a browser, leave out --no-browser)' % app)
        return None
    say('ok', 'zeus login, userID %s' % (uid.group(1) if uid else '?'))
    return uid.group(1) if uid else '?'


class Bridge:
    """`zeus bridge` in a pseudo-terminal, with the relay messages in a log.

    stamp: the name part of the log files. app: the Zeus project folder (zeus runs there).
    logs: the folder of the logs (never inside app: `zeus dev` rebuilds on each change there).
    host, ip: connect to this address of the relay host, not to the one that DNS gives."""

    def __init__(self, stamp, app, logs, host='', ip=''):
        zeus = zeus_bin(app)
        if not zeus:
            raise RuntimeError('no zeus in %s/node_modules; run `npm ci` there' % app)
        self.wslog = os.path.join(logs, 'bridge-ws-%s.log' % stamp)
        self.out = open(os.path.join(logs, 'bridge-%s.log' % stamp), 'wb')
        env = dict(os.environ, WSLOG=self.wslog, RELAY_HOST=host, RELAY_IP=ip,
                   NODE_OPTIONS=(os.environ.get('NODE_OPTIONS', '') + ' --require ' + HOOK).strip())
        self.buf = b''
        self.ended = self.closed = False
        self.eof = False  # True when the terminal of zeus bridge closed: the session has ended
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(app)
            os.execve(zeus, [zeus, 'bridge'], env)

    def read_until(self, pattern, timeout):
        """Read the terminal until pattern (bytes regex, on text without ANSI codes) or timeout.
        None at once when the session has ended (self.eof): the callers must not wait in a loop then."""
        end = time.time() + timeout
        while time.time() < end and not self.eof:
            r, _, _ = select.select([self.fd], [], [], 0.5)
            if not r:
                continue
            try:
                d = os.read(self.fd, 65536)
            except OSError:
                d = b''
            if not d:
                self.eof = True
                return None
            self.buf += d
            self.out.write(d)
            self.out.flush()
            m = re.search(pattern, ANSI.sub(b'', self.buf))
            if m:
                return m
        return None

    def send(self, line):
        self.buf = b''
        os.write(self.fd, line.encode() + b'\r')

    def key(self, raw):
        os.write(self.fd, raw)

    def messages(self):
        out = []
        if os.path.exists(self.wslog):
            with open(self.wslog, encoding='utf-8', errors='replace') as fh:
                for ln in fh:
                    _, ev, data = (ln.rstrip('\n').split('\t', 2) + ['', ''])[:3]
                    if ev == 'message' and data.startswith('{'):
                        try:
                            out.append(json.loads(data))
                        except ValueError:
                            pass
        return out

    def clients(self):
        """The last client list the relay pushed (sysEventPush clientChange), or None."""
        last = None
        for m in self.messages():
            p = m.get('params') or {}
            if m.get('method') == 'sysEventPush' and isinstance(p, dict) and 'clients' in p:
                last = p['clients']
        return last

    def _reaped(self):
        try:
            pid, _ = os.waitpid(self.pid, os.WNOHANG)
        except ChildProcessError:
            return True
        return pid != 0

    def close(self):
        """End the session with the bridge command `exit` and wait for zeus to end. No signal.
        True: zeus ended. False: it did not end in EXIT_WAIT s. Then it gets a hangup when the
        terminal closes (when this script ends), and the phone app can leave the room."""
        if self.closed:
            return self.ended
        self.closed = True
        try:
            self.send('exit')
        except OSError:
            pass
        end = time.time() + EXIT_WAIT
        while time.time() < end:
            if self._reaped():
                self.ended = True
                break
            self.read_until(NEVER, 0.5)
            if self.eof:
                time.sleep(0.2)
        if self.ended:
            os.close(self.fd)
        else:
            say('note', 'zeus bridge (pid %d) did not end in %d s after `exit`. If the phone app leaves the room, '
                        'turn Bridge off and on in the Zepp App.' % (self.pid, EXIT_WAIT))
        self.out.close()
        return self.ended


def relay_host(b):
    if not os.path.exists(b.wslog):
        return ''
    with open(b.wslog, encoding='utf-8', errors='replace') as fh:
        opened = [ln.rstrip('\n').split('\t')[2] for ln in fh if '\topen\t' in ln]
    return re.sub(r'^wss?://([^/]+).*', r'\1', opened[0]) if opened else ''


def online_debug(clients):
    """The names of the online debug clients (phone apps and simulators), in relay order."""
    return [c['name'] for c in clients or [] if c.get('type') == 'debug' and c.get('status') == 'online']


def pick(debug, wanted):
    """The client to install to. debug: names of the online debug clients, in relay order.
    wanted: a name or a part of a name (--client). Without it: the one client that is not
    the simulator."""
    if wanted:
        hits = [n for n in debug if n.lower() == wanted.lower()] or \
               [n for n in debug if wanted.lower() in n.lower()]
        return hits[0] if len(hits) == 1 else None
    phones = [n for n in debug if n.lower() != 'simulator']
    return phones[0] if len(phones) == 1 else None


def open_room(stamp, wanted, app, logs):
    """A Bridge in the relay room that has a client to install to: (bridge, clients or None, host).

    The address of DNS first, then each address of the relay host, until the room has a client
    that pick() chooses. With none, the last room."""
    host, todo, n = '', [''], 0
    while True:
        ip = todo.pop(0)
        b = Bridge('%s-%d' % (stamp, n) if n else stamp, app, logs, host, ip)
        n += 1
        try:
            started = b.read_until(rb'bridge\$', 60)
            clients, end = None, time.time() + 20
            while started and clients is None and time.time() < end and not b.eof:
                b.read_until(NEVER, 0.5)
                clients = b.clients()
            if n == 1:
                host = relay_host(b)
                if host:
                    todo = sorted({a[4][0] for a in socket.getaddrinfo(host, 443, socket.AF_INET)})
            if pick(online_debug(clients), wanted) or not todo:
                return b, clients, host
        except BaseException:
            b.close()
            raise
        say('info', 'no client in the room of %s, next relay address' % (ip or 'the first address'))
        b.close()


def show_room(clients, host):
    say('info', 'bridge relay %s, clients in the room of this login:' % host)
    for c in clients:
        say('info', '  name=%r type=%s status=%s%s' % (c.get('name'), c.get('type'), c.get('status'),
                                                      ' (this CLI)' if c.get('own') else ''))


def connect(b, debug, name):
    """Connect the bridge session to the client name. True when the CLI says so."""
    b.send('connect')
    if len(debug) > 1:
        b.read_until(rb'online target', 15)
        for _ in range(debug.index(name)):
            b.key(b'\x1b[B')
            time.sleep(0.2)
        b.key(b'\r')
    if not b.read_until(rb'successfully connected to[^\r\n]*|\d+: [^\r\n]*|No connectable[^\r\n]*', 30):
        say('FAIL', 'no answer to connect; see %s' % b.out.name)
        return False
    if b'successfully connected' not in ANSI.sub(b'', b.buf):
        say('FAIL', 'connect: %s' % ANSI.sub(b'', b.buf).decode(errors='replace').strip()[-200:])
        return False
    say('ok', 'connected to %r' % name)
    return True


def install(b, device, timeout=300):
    """Install the Zeus project on the connected client. The result line, or None.

    The relay pushes sysMessagePush "Start install lite app", then "Install lite app result:
    success." (seen with the bridge). The terminal does not always show the result line, so
    the relay messages count too."""
    n0 = len(b.messages())
    b.send('install --device %s' % re.sub(r'[^a-z0-9]+', '', device.lower()))
    end = time.time() + timeout
    line = None
    while line is None and time.time() < end:
        m = b.read_until(rb'Install [\w ]+ result: [^\r\n]*|error: [^\r\n]*|No device is connected[^\r\n]*', 2)
        if m:
            line = m.group(0).decode(errors='replace').strip()
        for msg in b.messages()[n0:]:
            p = msg.get('params')
            c = str(p.get('content', '')) if isinstance(p, dict) else ''
            if re.match(r'Install [\w ]+ result:', c):
                line = c.strip()
        if line is None and b.eof:
            break
    for msg in b.messages()[n0:]:
        if msg.get('method') in ('sysMessagePush', 'sysSettingPush') or msg.get('error'):
            say('relay', json.dumps(msg)[:400])
    return line


def screenshot(b, dst):
    """A screenshot of the watch screen (Zepp OS 2.0 or later) to dst. dst, or the path where the
    CLI left the file if the move failed, or None if no screenshot came in 30 s."""
    if not b.eof:
        b.send('screenshot')
    m = b.read_until(rb'screenShot path:[^\r\n]*|screenShot error[^\r\n]*', 30)
    if b.eof and not m:
        say('FAIL', 'no screenshot: the bridge session ended; see %s' % b.out.name)
        return None
    if not (m and b'path:' in m.group(0)):
        say('note', 'no screenshot in 30 s. Look at the watch.')
        return None
    path = m.group(0).decode(errors='replace').split('path:', 1)[1].strip()
    try:
        os.replace(path, dst)
    except OSError as e:
        say('note', 'screenshot at %s, not moved: %s' % (path, e))
        return path
    say('ok', 'watch screenshot: %s' % dst)
    return dst
