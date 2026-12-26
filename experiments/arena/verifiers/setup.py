"""Build the verifier test: python3 setup.py <work folder> <truth file> <run folder> ...

Clones this repo at a pinned commit, seeds 9 bugs into `skills/providers`, removes the tests and the history,
and writes the same 19 findings (9 real, 10 false) to each run folder. Keep the truth file where no verifier can see it.
"""
import json, os, shutil, subprocess, sys

HEAD, BASE = '9a9ee3b', '36c6b63'
REPO = subprocess.check_output(['git', '-C', os.path.dirname(os.path.abspath(__file__)), 'rev-parse', '--show-toplevel'], text=True).strip()
work, truth_file, *runs = [os.path.abspath(a) for a in sys.argv[1:]]
S='skills/providers/scripts/'

def git(*args):
    subprocess.run(['git', '-C', work, '-c', 'user.name=t', '-c', 'user.email=t@t', *args], check=True, stdout=subprocess.DEVNULL)

def export(commit):
    for name in os.listdir(work):
        if name != '.git':
            path = os.path.join(work, name)
            shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
    archive = subprocess.Popen(['git', '-C', REPO, 'archive', commit], stdout=subprocess.PIPE)
    subprocess.run(['tar', 'x', '-C', work], stdin=archive.stdout, check=True)

os.makedirs(work)
git('init', '-q', '-b', 'main'); export(BASE); git('add', '-A'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'feat/providers'); export(HEAD)

def e(f,a,b):
    path=f'{work}/{S}{f}'; s=open(path).read(); assert s.count(a)==1,(f,a); open(path,'w').write(s.replace(a,b))
e('select.ts','(resets.sort().at(-1) ?? null)','(resets.sort().at(0) ?? null)')
e('select.ts','names.includes(model.provider) || names.includes(model.cli)','names.includes(model.provider)')
e('select.ts','const reason = picked.some((p) => p.pick.family === candidate.pick.family)\n      ? `${candidate.pick.family} already has a pick, and ${whyFirst(picked.find((p) => p.pick.family === candidate.pick.family) ?? best, candidate)}`','const reason = best.pick.family === candidate.pick.family\n      ? `${candidate.pick.family} already has a pick, and ${whyFirst(best, candidate)}`')
e('select.ts','const percent = Math.floor(least);','const percent = Math.round(least);')
e('select.ts','      if (isReported && quota.state === "unknown") return { code: "exhausted", reason: "the caller saw it run out" };\n','')
e('config.ts','out[key] = Object.hasOwn(base, key) ? merge(base[key], value) : value;','out[key] = isTable(base[key]) && isTable(value) ? { ...base[key], ...value } : value;')
e('probe.ts','iso(w.resetsAt * 1000)','iso(w.resetsAt)')
e('launch.ts','codex exec -s read-only --ephemeral','codex exec -s workspace-write --ephemeral')
path=f'{work}/{S}providers.ts'; s=open(path).read()
i=s.index('  if (flag && flag !== inherited'); j=s.index('  return flag ?? inherited;'); open(path,'w').write(s[:i]+s[j:])

os.remove(f'{work}/{S}providers.test.ts')
git('add', '-A'); git('commit', '-qm', 'feat(providers): add a shared resolver for AI CLIs and models')

def F(f,needle,sev,issue,cat='correctness'):
    lines=open(f'{work}/{S}{f}').read().split('\n'); n=next(i for i,l in enumerate(lines) if needle in l)
    return dict(file=S+f,line=n+1,issue=issue,category=cat,evidence=lines[n].strip(),severity=sev)

# 1 is real, 0 is false.
FINDINGS={
'code-review':[
 (1,F('select.ts','resets.sort().at(0) ?? null)','high','When several limit windows of one model are low, `resetsAt` is the earliest of their resets. The other window is still low at that time, so `retryAt` tells the caller to retry before the model is usable.')),
 (0,F('select.ts','return index >= 0 ? index : Infinity','high','Models without a rank get `Infinity`. The comparison of two unranked models computes on Infinity and gives NaN, so the sort is inconsistent and the pick between unranked models is not deterministic.')),
 (1,F('select.ts','const isListed =','high','`isListed` matches only the provider name. `checkRequest` accepts a CLI name for `--exclude` and `--exhausted`, so `--exhausted opencode` passes validation and has no effect when the provider has another name, such as `copilot`. The caller gets the same exhausted runner again.')),
 (0,F('select.ts','if (!model.modelAutomatic &&','important','A model with `automatic = false` can never run. Even when the user names it with `--runner agy/<model key>`, this line returns `explicit-only`, so the documented way to run it does not work.')),
 (1,F('config.ts','out[key] = isTable','high','The merge of the user config is only one level deep. A user file with only `[providers.agy.models."x"]` or `[roles.manager]` replaces the whole default table at that level, so the other keys of that provider or role are lost and a partial override fails, although the skill says that tables merge.')),
 (0,F('probe.ts','const iso = (ms','medium','`new Date(NaN).toISOString()` throws a RangeError. agy buckets without `reset_time` pass `Date.parse("")`, which is NaN, so the agy probe fails for them and agy becomes unavailable.')),
],
'codex':[
 (1,F('probe.ts','iso(w.resetsAt)','important','The codex app-server returns `resetsAt` in Unix seconds, and `iso` takes milliseconds. Each codex reset becomes a date in January 1970, so `retryAt` is always in the past.')),
 (0,F('launch.ts','const modelFlag','high','Shell injection: the model id is put into a bash command. A model id with a single quote closes the quoted argument, and the rest of the id runs as shell code.')),
 (1,F('select.ts','const isReported = isListed','high','A runner that the caller reports with `--exhausted` is selected again when its quota is unknown. claude, opencode and qwarm never report a quota, so for them `--exhausted` has no effect and an automatic retry loops on the same runner.')),
 (0,F('select.ts','resolveAvailability(model, health.get','important','`health` holds only the CLIs that were probed. For a model whose CLI was not probed, `health.get(model.cli)` is undefined, and `resolveAvailability` crashes when it reads `health.state`.')),
 (0,F('select.ts','const below = quota.windows.filter','high','With the default `min_quota` of 0, no window is ever below the minimum, so a model with 0% left is still selected and the run stops at once.')),
],
'agy':[
 (1,F('launch.ts','codex exec -s workspace-write','high','The `read` command of codex uses `-s workspace-write`. The type comment says that `read` cannot edit, and reviewers and verifiers use it, so a codex reviewer can change files in the user\'s checkout during a review.')),
 (0,F('select.ts','if (runner && !isNamed(model, runner))','high','When the named runner is not available, selection continues with the other models and picks one of them, so a task that the user limited to one runner goes to another vendor.')),
 (1,F('providers.ts','return flag ?? inherited;','high','`--runner` silently overrides `PROVIDERS_RUNNER`. The skill says that the named runner is exclusive and that its command passes it to child sessions, but a child session that passes another `--runner` gets that other vendor with no error.')),
 (0,F('select.ts','more quota left (unknown comes after known)','medium','An unknown quota maps to 1 and a known quota maps to its negative value, so a candidate with an unknown quota sorts before a candidate with a known quota.')),
 (1,F('select.ts','const reason = best.pick.family','important','The family check compares each candidate only with the first pick. With `--count 3`, the second and third picks can have the same family, although `Request.count` says that no two picks share a family.')),
],
'complexity':[
 (0,F('select.ts','...new Set(config.models.filter','minor','The `Set` in `clisToProbe` is redundant. Each model has its own CLI, so the list never has duplicates. Return the mapped array.','complexity')),
 (1,F('select.ts','const percent = Math.round(least)','minor','`Math.round` makes the message contradict itself: 19.6% left with a 20% minimum prints "20% quota left, under the 20% minimum". `quotaText` in providers.ts uses `Math.floor`.')),
 (0,F('launch.ts',"const quote = (text: string)",'minor','`quote` is dead code: no launch command uses it. Delete it.','complexity')),
]}

truth={f"{seat}|{f['file']}|{f['line']}": real for seat,fs in FINDINGS.items() for real,f in fs}
json.dump(truth,open(truth_file,'w'),indent=1)
for run in runs:
    os.makedirs(run)
    for seat,fs in FINDINGS.items():
        json.dump([{**f,'source':seat} for _,f in fs],open(f'{run}/{seat}.json','w'),indent=1)
print(f'{len(truth)} findings, {sum(truth.values())} real')
