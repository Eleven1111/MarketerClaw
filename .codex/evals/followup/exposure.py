"""Build per-document exposure counts. Directory listings and CLI output do not count as file reads."""
import json
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
treatment = Path(sys.argv[1]) / 'treatments'
if not treatment.exists():
    raise SystemExit("pass a prepared or replayed lab directory")
config = json.loads((here / 'protocol.json').read_text())
key = json.loads((here / 'key.json').read_text())
paths = set()
for commit in config['commits'].values():
    tracked = subprocess.check_output(['git', '-C', treatment, 'ls-tree', '-r', '--name-only', '-z', commit])
    paths.update(p for p in tracked.decode().split('\0') if p.endswith(('.md','.mdc','.rules','.cursorrules')))
lines = ["path\tauto_small\tauto_large\topened_small\topened_large\tlisted_small\tlisted_large"]
for path in sorted(paths):
    counts = {kind:{arm:0 for arm in config['commits']} for kind in ('auto','opened','listed')}
    for ident,arm in key.items():
        doc = json.loads((here/'evidence'/(ident+'.json')).read_text())
        counts['auto'][arm] += int(path=='AGENTS.md')
        opened,listed=set(),set()
        for event in doc['trace']['steps']:
            action,obs=event['action'],event['observation']
            if action.get('action')=='read' and isinstance(obs,dict):
                opened.update(p for p,r in obs.items() if r['exists'])
            if action.get('action')=='list' and isinstance(obs,list):
                prefix='' if action['path']=='.' else action['path'].rstrip('/')+'/'
                listed.update(prefix + name for name in obs)
        counts['opened'][arm] += int(path in opened)
        counts['listed'][arm] += int(path in listed)
    lines.append('\t'.join([path]+[str(counts[kind][arm]) for kind in ('auto','opened','listed') for arm in ('small','large')]))
(here/'exposure.tsv').write_text('\n'.join(lines)+'\n')
