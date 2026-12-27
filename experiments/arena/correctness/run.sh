#!/bin/bash
# run.sh <repo folder> <level> <n> <output folder>
# The session can only read files and run the listed git commands. It cannot read ~/Developer or the installed skills.
set -euo pipefail
name="$(basename "$1")-$2-$3"
mkdir -p "$4"
out="$(cd "$4" && pwd)"
cd "$1"
claude -p "/code-review $2 main...HEAD" --model claude-opus-5-6 --output-format json \
  --permission-mode dontAsk --strict-mcp-config \
  --allowedTools "Bash(git log:*)" "Bash(git diff:*)" "Bash(git show:*)" "Bash(git status:*)" Read Grep Glob Agent Skill ReportFindings \
  --disallowedTools Edit Write NotebookEdit "Read(~/Developer/**)" "Read(~/.claude/skills/**)" "Read(~/.claude/projects/**)" \
  "Bash(git *--no-index*)" "Bash(git *Developer*)" "Bash(git *.claude*)" "Bash(git *../*)" < /dev/null > "$out/$name.json"
if jq -r .result "$out/$name.json" | grep -q "^You've hit your .*limit"; then
  mv "$out/$name.json" "$out/$name.limit"
  echo "$name: usage limit, run it again" >&2
  exit 1
fi
