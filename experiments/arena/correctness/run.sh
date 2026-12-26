#!/bin/bash
# run.sh <repo folder> <level> <n> <output folder>
# The session can only read files and run the listed git commands.
set -euo pipefail
name="$(basename "$1")-$2-$3"
mkdir -p "$4"
out="$(cd "$4" && pwd)"
cd "$1"
claude -p "/code-review $2 main...HEAD" --model claude-opus-5-6 --output-format json \
  --permission-mode dontAsk --strict-mcp-config \
  --allowedTools "Bash(git log:*)" "Bash(git diff:*)" "Bash(git show:*)" "Bash(git status:*)" Read Grep Glob Agent Skill ReportFindings \
  --disallowedTools Edit Write NotebookEdit < /dev/null > "$out/$name.json"
