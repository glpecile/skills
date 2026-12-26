"""Token cost of subagents: python3 cost.py <arm>=<agent id>[,<agent id>] ...

Weighted tokens: input 1, output 5, cache read 0.1, cache write 1.25. Reads the Claude Code transcripts.
"""
import glob, json, os, sys
for arg in sys.argv[1:]:
    arm, ids = arg.split('=')
    total = calls = raw = 0
    for agent in ids.split(','):
        path = glob.glob(os.path.expanduser(f'~/.claude/projects/*/*/subagents/agent-{agent}*.jsonl'))[0]
        seen = {}
        for line in open(path):
            message = json.loads(line).get('message') or {}
            if message.get('usage') and message.get('model') != '<synthetic>': seen[message['id']] = message['usage']
        for u in seen.values():
            i, o, r, w = (u.get(k, 0) for k in ('input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'))
            total += i + 5 * o + 0.1 * r + 1.25 * w; raw += i + o + r + w
        calls += len(seen)
    print(f'{arm}: {total / 1000:.0f}k weighted, {raw / 1000:.0f}k raw, {calls} calls, {len(ids.split(","))} agents')
