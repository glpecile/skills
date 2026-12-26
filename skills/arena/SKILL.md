---
name: arena
description: Review a diff or PR. Use when the user asks for an arena review or another skill calls arena.
compatibility: Seats on other models need the providers skill, Bun, and at least one signed-in CLI (codex, agy or claude). Without them the arena runs the other seats.
argument-hint: "[light] [PR or branch] [+seat] [-seat] [+<skill>]"
---

# Arena

By default a panel of reviewers looks at the same diff at the same time. Fresh agents then check each finding against the code. What survives goes into one table with one score. The caller (yeet, a PR review loop, blast-radius, or the user) decides what to do with it: fix, post or report. Arena never edits, commits, posts or pushes.

## Inputs

The caller gives these. When the user calls arena, take the PR of the current branch, else the local diff against the default branch.

- **Target.** A PR (`O/R#<n>` at its `headRefOid`), or a local diff: repo path, comparison base, scoped files, untracked files included.
- **Skill.** The caller's name, for the log. `arena` when the user calls it.
- **Base.** Optional. The head that the last round reviewed.
- **Seats.** Optional. Extra seats the caller adds, each with how it runs and its findings file, and default seats it turns off. In the arguments (from the user or a caller):
  - `-<seat>` turns a seat off, for example `-codex`. `+<seat>` turns a seat on when its skill or tool is there, even when its "When" is false, for example `+codex` on a small diff. The seats on other models are named after their provider: `codex`, `agy`, `claude`.
  - `+<skill>` adds the seats that skill defines for an arena, with its seats turned off. Read that skill's `SKILL.md` and take its arena seats as written, for example `/arena 123 +team-review -codex`. The skill is not installed → skip it and say so in one line.
  - A word wins over a caller default: the caller's `+codex` turns on a seat it turned off.
- **Runner.** Optional. The only AI runner the caller allows. Every seat on another model stays within it.
- **Question.** Optional. A question that every seat answers in place of a general review, for example "what can this change break?".
- **Wide.** The caller says the change is big or wide, or the diff has more than 400 changed lines or more than 10 files.

## Choose the review

Use light only on explicit request, including `arena light 123` and a caller passing `light`. Otherwise follow [the full panel](references/panel.md), including question mode and seat overrides.

## Light

Review the entire target once in the current session. Do not load the panel, run a nested review command, dispatch specialists or verifiers, or consult the history. Use the caller's question if given. Remain read-only.

- Trace changed behavior through callers and tests. Check correctness, security, unnecessary complexity, React state and effects where relevant, and changed tests for flakiness. Reproduce suspected failures before claiming a flake.
- For user-facing changes, including fixes outside component files that change visible behavior, apply `ui-review`, `find-animation-opportunities` and `review-animations` inline to the affected flows. Accept the `emil-` prefix. Check existing motion and opportunities for polish. Mark proposals minor. Report missing skills. Yeet owns fixtures and edits.
- Verify each candidate against the actual lines, guards and callers. Merge duplicates and copies by root cause at the highest supported severity. Recheck the PR head before reporting. Flag changed heads or incomplete coverage to the caller and never count them as clean.
- Return one short list with severity (`critical > important > high > medium > minor`), file, line, evidence and consequence. Separate unresolved risks from confirmed findings. Give the count and checks performed. Leave the decision to fix or repeat to the caller. Stop here.
