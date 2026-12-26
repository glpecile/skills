"""Score verifier runs: python3 score.py <truth file> <run folder> ..."""
import glob, json, os, sys

truth = json.load(open(sys.argv[1]))
for run in sys.argv[2:]:
    missed, alarms, grades, n = [], [], {}, 0
    for path in glob.glob(f'{run}/verified-*.json'):
        seat = os.path.basename(path)[len('verified-'):-len('.json')]
        for x in json.load(open(path)):
            key = f"{seat}|{x['file']}|{x['line']}"
            n += 1
            if truth[key] and x['verdict'] != 'REAL': missed.append(key)
            if not truth[key] and x['verdict'] != 'FALSE_POSITIVE': alarms.append(key)
            if truth[key]: grades[key.split('/')[-1]] = x.get('severity_final')
    print(f'{run}: {n}/{len(truth)} judged, missed {missed or "none"}, false alarms {alarms or "none"}\n    grades {grades}')
