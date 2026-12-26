"""Score seat runs: python3 score.py <arm>=<run folder>[,<run folder>] ...

Prints the seeds that each run found and missed, the decoys it flagged, and with -v each finding that matches no seed.
"""
import glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from truth import DECOYS, POOL, SEEDS

def load(folder):
    rows = []
    for path in sorted(glob.glob(f'{folder}/*.json')):
        rows += [{**x, 'lens': os.path.basename(path)[:-5]} for x in json.load(open(path))]
    return rows

def hits(row, files, pattern):
    text = f"{row['issue']} {row.get('evidence', '')}".replace('\n', ' ')
    return any(row['file'].endswith(f) for f in files.split('|')) and re.search(pattern, text, re.I)

verbose = '-v' in sys.argv
for arg in [a for a in sys.argv[1:] if '=' in a]:
    arm, folders = arg.split('=')
    for folder in folders.split(','):
        rows = load(folder)
        found = {s[0]: [r for r in rows if hits(r, s[3], s[4])] for s in SEEDS}
        missed = [s[0] for s in SEEDS if not found[s[0]]]
        majors = [s[0] for s in SEEDS if s[2]]
        decoys = [d[0] for d in DECOYS if any(hits(r, d[1], d[2]) for r in rows)]
        extra = [r for r in rows if not any(r in f for f in found.values())]
        print(f"{arm} {folder}: findings {len(rows)}, seeds {len(SEEDS) - len(missed)}/{len(SEEDS)}, "
              f"majors {sum(bool(found[m]) for m in majors)}/{len(majors)}, missed {missed or 'none'}, decoys flagged {decoys or 'none'}, other findings {len(extra)}")
        pool = {p[0]: any(hits(r, p[2], p[3]) for r in rows) for p in POOL}
        print(f"    pool {sum(pool.values())}/{len(POOL)}, pool majors {sum(pool[p[0]] for p in POOL if p[1])}/{sum(p[1] for p in POOL)}, missed {[k for k, v in pool.items() if not v]}")
        extra = [r for r in extra if not any(hits(r, p[2], p[3]) for p in POOL)]
        if verbose:
            for r in extra:
                print(f"    {r['lens']:14}{r['severity']:10}{r['file'].split('/')[-1]}:{r['line']}  {r['issue'][:170]}")
