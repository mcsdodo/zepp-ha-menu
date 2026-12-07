"""Scan HA logs for errors of HA Menu. Splits the log into records (a record
starts with a timestamp). Flags: each ERROR or CRITICAL record, each record
with a traceback, each blocking-call warning. Prints the flagged records and
marks the ones that name ha_menu (logger, frame or text). The path of the
state folder is removed first: its default name has "ha-menu" in it, and so
has each venv frame of a traceback. Exit code: the count of flagged ha_menu
records.
Usage: logscan.py <log> [<log> ...]"""
import os, re, sys

TS = re.compile(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d+")
NOISE = ("haffmpeg", "FFmpeg", "No such file or directory: 'ffmpeg'")
DEV = os.path.realpath(os.environ.get("HA_MENU_DEV") or os.path.expanduser("~/.cache/zepp-ha-menu"))
bad = 0
for path in sys.argv[1:]:
    recs, cur = [], []
    for line in open(path, errors="replace"):
        if TS.match(line) and cur:
            recs.append("".join(cur)); cur = []
        cur.append(line)
    if cur:
        recs.append("".join(cur))
    flagged = []
    for r in recs:
        head = r.split("\n", 1)[0]
        is_err = " ERROR " in head or " CRITICAL " in head or "Traceback (most recent call last)" in r or "Detected blocking call" in r
        if not is_err:
            continue
        if any(n in r for n in NOISE):
            continue
        text = r.replace(DEV, "<state>")
        hm = ("ha_menu" in text) or ("ha-menu" in text)
        flagged.append((hm, head[:220]))
        bad += 1 if hm else 0
    print(f"{path}: {len(recs)} records, {len(flagged)} flagged, {sum(1 for f in flagged if f[0])} with ha_menu")
    for hm, head in flagged:
        print(("  HA_MENU " if hm else "  other   ") + head)
sys.exit(bad)
