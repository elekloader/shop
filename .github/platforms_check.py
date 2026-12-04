"""platforms.json, checked: OSMOS's registry of the platforms whose feeds the shop collects (README, "Platforms").

    python .github/platforms_check.py [platforms.json] [catalog.json]

Every platform has the keys below, its id is unique and plain, and its devices' keys are unique. catalog.json here
is elekloader's feed: its "platform" (top level, else "elekloader") and every item's own must be a registered
platform, and every item's device one of that platform's. Standard library only; nothing is fetched.
"""
import json
import re
import sys

KEYS = ('id', 'name', 'vendor', 'status', 'file', 'devices', 'firmware', 'flash', 'recovery', 'builder', 'feed',
        'site', 'submit', 'maintainers')
DEFAULT = 'elekloader'      # an item that names no platform, in a feed that names none, is elekloader's


def check(platforms, catalog):
    bad = []
    if platforms.get('schema') != 1:
        bad.append('platforms.json: "schema" is 1')
    seen = {}
    for p in platforms.get('platforms', []):
        pid = p.get('id', '?')
        bad += ['%s: no "%s"' % (pid, k) for k in KEYS if k not in p]
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', str(pid)):
            bad.append('%r: an id is lower case letters, digits and -' % pid)
        if pid in seen:
            bad.append('%s: listed twice' % pid)
        keys = [d.get('key') for d in p.get('devices', [])]
        if len(set(keys)) != len(keys) or not all(keys):
            bad.append('%s: every device has a key, once' % pid)
        if p.get('status') not in ('live', 'planned'):
            bad.append('%s: "status" is live or planned' % pid)
        if p.get('status') == 'live' and not (p.get('feed') or {}).get('url'):
            bad.append('%s: a live platform publishes a feed (feed.url)' % pid)
        if not (p.get('recovery') or {}).get('url'):
            bad.append('%s: says where to find the way back to stock (recovery.url)' % pid)
        seen[pid] = set(keys)
    if DEFAULT not in seen:
        bad.append('platforms.json: no "%s", the platform this repository\'s catalog.json is the feed of' % DEFAULT)
    top = catalog.get('platform', DEFAULT)
    for it in catalog.get('items', []):
        pid = it.get('platform', top)
        name = it.get('file') or it.get('path') or it.get('repo')
        if pid not in seen:
            bad.append('catalog.json: %s: platform %r is not in platforms.json' % (name, pid))
        elif it.get('device') not in seen[pid]:
            bad.append('catalog.json: %s: device %r is not one of %s\'s' % (name, it.get('device'), pid))
    return bad


def main(argv):
    paths = (argv + ['platforms.json', 'catalog.json'][len(argv):])[:2]
    docs = []
    for p in paths:
        with open(p, encoding='utf-8') as fh:
            docs.append(json.load(fh))
    bad = check(*docs)
    for b in bad:
        print(b)
    print('%s: %d platforms, %s' % (paths[0], len(docs[0].get('platforms', [])), 'checked' if not bad else 'NOT RIGHT'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
