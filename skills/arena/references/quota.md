# Quota check

Run this before you start `codex` or `agy`. Each command prints the lowest percent left across that CLI's limit windows (5-hour and weekly).

```sh
# codex: the rate limits in its last saved session. A window past its reset counts as full.
f=$(ls -t ~/.codex/sessions/*/*/*/rollout-*.jsonl 2>/dev/null | head -1)
[ -n "$f" ] && grep '"rate_limits"' "$f" | tail -1 | jq --argjson now "$(date +%s)" '[.. | objects | select(has("used_percent")) | if .resets_at < $now then 100 else 100 - .used_percent end] | min'

# agy: the Gemini group, because the agy runs use a Gemini model.
agy usage --json | jq -r .response | awk -F'\t' '$1 ~ /Gemini/ {sub("%", "", $3); print $3}' | sort -n | head -1
```

- Under 10 → skip that CLI, and say so in one line with the number. Why: a run that hits the limit halfway drops out after the wait, and it spends quota the user wanted for other work.
- No number (no codex session saved yet, or `agy usage` failed) → the check passes. The run fails on its own if the limit is hit.
- The codex number is from the last saved session, so it can be old. A run with `--ephemeral` saves no session.
- Claude has no quota command. Its quota cannot be checked.

Pick the Gemini model for agy with `agy models | awk '$1 ~ /^gemini-.*-high$/ {print $1; exit}'`. Why: agy also serves Claude and GPT models, and those are not another vendor.
