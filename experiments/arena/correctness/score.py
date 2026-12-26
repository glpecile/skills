"""Score code-review runs: python3 score.py <folder with <target>-<level>-<n>.json> [-v]"""
import collections, glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from truth import BUGS

for path in sorted(glob.glob(f'{sys.argv[1]}/*.json')):
    target, level, n = os.path.basename(path)[:-5].split('-')
    run = json.load(open(path))
    block = re.search(r'```json\s*(\[.*\])\s*```', run['result'], re.S)
    if block:
        lines = [f"{x['file']}:{x['line']} — {x.get('severity', '')} — {x['summary']} {x.get('failure_scenario', '')}" for x in json.loads(block.group(1))]
    else:
        lines = [l for l in re.split(r'\n(?=\S*[\w/-]+\.\w+:\d+)', run['result']) if re.match(r'\W*[\w/.-]+\.\w+`?:\d+', l)]
    found = {b[0]: [l for l in lines if any(f in l[:120] for f in b[2].split('|')) and re.search(b[3], l, re.I)] for b in BUGS[target]}
    majors = [b[0] for b in BUGS[target] if b[1]]
    tokens = sum(u['inputTokens'] + 5 * u['outputTokens'] + 0.1 * u['cacheReadInputTokens'] + 1.25 * u['cacheCreationInputTokens'] for u in run['modelUsage'].values())
    print(f"{target:10}{level:7}{n}  bugs {sum(map(bool, found.values()))}/{len(found)}  majors {sum(bool(found[m]) for m in majors)}/{len(majors)}  "
          f"findings {len(lines):2}  {tokens / 1000:.0f}k  ${run['total_cost_usd']:.2f}  {run['duration_ms'] // 1000}s  missed {[k for k, v in found.items() if not v]}")
    if '-v' in sys.argv:
        for l in lines:
            if not any(l in v for v in found.values()): print('      other:', l[:220].replace('\n', ' '))
