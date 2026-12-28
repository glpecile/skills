---
name: yeet
description: Review and ship scoped changes. Use when the user says "yeet" or asks to review and ship.
compatibility: Requires git and GitHub CLI gh, plus arena and shush except in yolo mode. Full review and independent reinspection need a subagent tool. Light UI reviews require ui-review, find-animation-opportunities, review-animations and break-ui, plus animate for accepted motion work. A handoff needs the providers skill, Bun, and one signed-in CLI that it supports. Uses the harness's built-in review skill (code-review in Claude Code) when one exists.
---

# Yeet

## Mode

```
Which words did the user say?
├── yeet yolo  → run QA and ship in this thread, without review. See "Yolo".
├── yeet light → one combined review in this session.
└── yeet       → full: the arena panel.
Did they also say "send" (`yeet send`, `yeet light send`, `yeet yolo send`)?
├── Yes → follow [send](references/send.md) and stop here. Only the recipient
│         runs the remaining steps.
└── No  → run the steps here.
```

Carry the mode through every step. When the user names a metric to improve,
such as "yeet and score the bundle size", also follow
[named score](references/named-score.md).

A named runner is exclusive. `yeet send with qwarm` means qwarm owns
the whole handoff, including reviews, retries and follow-ups. Never start
Claude, Codex, Gemini or another runner alongside it or as a fallback
without explicit user approval. Pass this restriction to the recipient, and
to `arena` as its runner.

## Dependencies

Light and full require `arena` and `shush` before editing or publishing. Full mode also
requires a subagent tool. Stop if a required dependency is unavailable.
Light needs a subagent only for an independent repeat review.

Other skills are optional unless required by the mode in step 2.
Accept Emil Kowalski's skills under either their plain or `emil-` names.
Report missing optional skills and continue.

Own the workflow until it ships. Follow the selected mode, apply the fixes
yourself, and verify before publishing. Invoking this skill authorizes scoped
commits, pushes, PR creation, and merging. It does not authorize unrelated
changes or bypassing repository protections.

## Goal

The goal is the user's original request, working and merged. Loop until you
reach it, in every mode. The state of the goal ends the loop, not a number of attempts.

```
Is the original request working and merged?
├── Yes → clean up and report.
└── No → What is in the way?
    ├── A problem you can work on: a broken flow, an open major, a failing check
    │   or CI job, a merge conflict, a rejected push, a moved head.
    │   └── Did your last fix for it fail, or did a fix cause it?
    │       ├── No  → fix it, verify it, and go around again.
    │       └── Yes → change the approach. Does the original request need the code
    │                 that causes it?
    │           ├── Yes → find the root cause and try a different fix.
    │           └── No  → remove that code, list it as a follow-up, and go
    │                     around again.
    └── Something only a person can give: access, a required approval, a product
        decision, a change outside the shipping scope, a draft PR to mark ready.
        └── Finish everything else first, then ask for that one thing.
```

Keep the original request in view on each pass. Work that does not bring it
closer to merged is a follow-up. "Go back to the loop" below means this tree.

## Yolo

Do the work yourself in this thread, including flow QA, fixes, reruns and
shipping. Do not delegate QA to another CLI or subagent. With an explicit
`yeet yolo send`, the recipient does all of this in its own thread.

Without `send`, delegate only if a usage warning or quota reading shows
you are running short. Unknown usage, a long task or a large context alone
is no reason to delegate. If low, tell the user what you saw and hand off
the remaining work via [send](references/send.md). A recipient never
sends again. Respect any runner restriction.

1. Do step 1 of yeet.
2. Do Flow QA from step 2 of yeet.
3. Run the repository's relevant tests, lint, and type checks, plus
   `git diff --check`.
4. Fix each issue that QA or a check found with the smallest change. Rerun what
   failed and what the fix touches. Loop until every flow and check passes.
5. When all of them pass on the final diff, do steps 4 to 6 of yeet. CI must pass
   too. In the PR body, say that the proof is flow QA and the checks, and that no
   review ran. Do not approve the PR
   and do not submit a PR review.

Skip `arena`, `shush`, `break-ui` and the rest of steps 2 and 3 of yeet. Mention anything
else you notice as a follow-up.

## Exit standard

Light and full ship on the exit rule for inspections in
[NASA-STD-8739.9](https://ntrs.nasa.gov/api/citations/20180004877/downloads/20180004877.pdf)
(6.2 and 6.3.8): fix and verify every major defect, and fix the others when it is
cheap to do so.

```
Is it a failing check (flow QA, tests, lint, type checks, `git diff --check`)?
├── Yes → major: fix it.
└── No → Is the finding critical, important or high?
    ├── Yes → major: fix it.
    └── No (medium or minor) → Is the fix small, safe and inside the scope?
        ├── Yes → fix it.
        └── No → defer it: list it as a follow-up with a one-line reason.
```

**The exit is met** when no major is open, every fix is verified, and no fix added
a new major. Deferred findings do not block shipping. Zero findings is not the
goal.

- Grade by impact: a blocked user task, data loss or a security hole is high or
  worse, degraded behavior is medium, cosmetic damage is minor.
- Close a major with a fix or with evidence that it is not real. Lower a grade
  only with evidence, and write it down. Skipping tests and loosening lint rules
  close nothing.
- A risk that would be major and that you cannot settle counts as an open major.

## 1. Establish the target

- Read repository instructions. Inspect the branch, status, staged and unstaged
  diffs, untracked files, upstream, and remotes before changing anything.
- Resolve an explicitly named PR first. Otherwise, look for an open PR whose
  head matches the current branch and repository. Record its number, head SHA,
  head repository, head branch, and base branch. Do not confuse forks or similarly
  named branches. If the checkout does not match the requested PR, switch only
  when local changes can be preserved safely; otherwise stop and report it.
- Define the shipping scope from the user's task and its changes. Include
  uncommitted work in that scope, not every dirty file. If ownership is unclear,
  ask which changes to include.
- Without a PR, resolve the intended base branch from the user's request or the
  repository's default branch. If on the default or a protected branch, create
  a feature branch before committing or pushing, preserving local work.
- For a PR, review the full branch diff against its base plus scoped local
  changes and untracked file contents. Without a PR, compare against the intended
  base to include unpublished commits as well as scoped local changes.
  Ask if there is no reliable comparison base. A clean working tree is not proof
  that there is nothing to review.
- If there is no change to review or publish and no open PR, report that and stop.

For each changed behavior, identify the affected flow and expected outcome
from the request and repository requirements. Include callers of shared code.

## 2. Run the reviews

**Comments.** Before the reviews, always run `shush` yourself on
the same scope. It edits only comments, so the reviews see the code without
them. Its RESHAPE lines go in the commit message and the PR body, not in the
code, and count as follow-ups. A BLOCKING RESHAPE is a major: add its check,
see it fail on the violation it names, and only then ship.

**Light.** Run `arena light` on the full scope in this session, including
when this session received a send. Skip the full panel instructions below.
Keep the React and motion scope rules and **Break** below. For user-facing
changes require the three arena UI and motion skills plus `break-ui`.
Include visible effects of changes outside component files. For fixed
copy, exercise the affected screen at narrow widths and large text. Require `animate` for accepted motion work. Publish only
after every required check ran. Reuse the same app and evidence
for overlapping checks. Run skills inline and sequentially.

**Full.** Run `arena` (Skill) on the same scope, with skill `yeet` and no base. It
seats the correctness, complexity, React, UI, motion, flake and other-model
reviewers that apply to the diff, checks each finding with a fresh agent, and
returns the seats, one table and the round's score.

Scope rules for the seats, to give the arena with the target:

- **React.** Only the code the diff adds or changes. An existing effect or
  timeout that the diff only touches goes in the follow-ups, not in the fixes.
- **Motion.** `find-animation-opportunities` covers elements the diff adds or
  changes, and its proposals are findings. In step 3, build accepted proposals
  yourself with the `animate` skill, or in full mode list them as
  follow-ups when it is missing. Recheck changed motion after edits
  with `review-animations` in light mode. In full mode rerun the motion seat
  if it ran, covering the diff's motion
  (transitions, keyframes, springs, animation libraries), including motion
  just added, before shipping.

Neither review's approval replaces tests or required reviews. Keep the
repository's other review methods in place.

**Break.** On UI diffs, if `break-ui` (from `emilkowalski/skills`, not
the `break` skill) is installed, run it on each component the diff adds or
changes that renders data from props, APIs or user input. In light mode
include affected screens even if their component files did not change. Run it yourself, not in a subagent, because it builds
a worst-case fixture and needs the running app. Stop at its report. Do not use
its `+ fix` mode, because step 3 applies fixes after triage. Its Broken and Ugly
rows are findings. Its Fragile rows and its
"Decisions for you" go in the follow-ups, with its recommendation.

Correctness wins over complexity.

### Flow QA in every mode

Run QA yourself before the first fix, even if review finds nothing. Use the repository's QA
instructions and existing end-to-end tests where they cover the real path.
Reuse evidence from this run for the same flow on unchanged code.

- Start at the normal entry point with safe test data. Exercise the main
  task through its observable result. For example, save a setting, reopen
  the screen and check that the value persisted. For a CLI or API, invoke
  it and check the output, status and intended side effects.
- Try a relevant failure or boundary case and recovery where applicable.
  Check other affected paths through shared code and cover each requested
  platform. For transient UI bugs, compare recordings of the same flow
  before and after the fix frame by frame around the transition.
- Record steps, environment, expected and actual results, and evidence.
  Count a failed scenario as a failing check. Fix it and rerun it. If a required flow is blocked, find
  another way to exercise it, and go back to the loop. Publish only after it passes. For changes with no executable behavior, explain
  why flow QA does not apply and verify the changed material directly.

## 3. Fix and verify

Triage each finding with the exit standard. Apply each fix with the smallest
behavior-preserving change, then run the checks it can affect. If a check that
passed now fails, revert the fix. Copy each file to the scratchpad before you
edit it and revert from that copy, because `git stash` and `git checkout` can drop
unrelated work. Inspect callers and tests before removing code. If a finding
would break a requirement, give that evidence to the reviewer instead of
following it.

Keep the diff at the size the user's goal needs. Review loops grow a PR one
cheap-looking fix at a time. Defer unneeded tests, guards for edge cases that do
not matter, extra compatibility, and small performance costs. Prefer the fix
that deletes or narrows code.

Run the repository's relevant tests, lint, and type checks, plus `git diff --check`.

Get proof for every change in the final diff. Proof is evidence you observed in
this session: command output, a reproduction, or a screenshot. For a bug fix,
reproduce the failure, apply the fix, and watch the same reproduction pass. For
UI or runtime behavior, run the app and look at the change, because green
mocked tests do not prove what the user sees. After a `break-ui` fix, flip its
toggle through every state, Demo included, and confirm the break is gone and
the demo data did not regress. Before staging, remove the toggle. Keep the
worst-case fixture as a regression test only when the repository's stories or
visual tests can load it. Otherwise delete it. When the behavior has no test and
the repository has a test setup, add one focused test that fails without the
change. Without a test suite, use at least one smoke test or runnable
self-check. A change without proof does not ship: prove it another way, or remove it if the
request does not need it.
Do not delete tests to satisfy the complexity review. Report unavailable checks;
do not claim they passed. If validation fails, go back to the loop.

### Reinspection in light and full

One review round is the default. The size of the rework decides on another.
Per round, count each root cause you fixed once, across the review, Break and QA.
Deferred and rejected findings do not count.

```
Did this round fix a critical, important or high finding,
or is `2 × medium + minor >= 6` for its fixes,
or did the fixes substantially change the design, a shared contract,
permissions or data integrity?
├── No → recheck the fixes, affected callers and tests yourself. A defect that
│        the recheck finds joins this round: fix it and answer again.
└── Yes → run another round.
```

- **From round two on,** fix only majors and defer every medium and minor
  finding, so that the loop converges on the merge.
- **A round finds as many majors as the one before.** The fixes add majors as
  fast as they close them. Change the approach, as in the goal tree: go back to
  the smallest change that does what the user asked.
- **Another round in light.** Use one fresh read-only agent with just the target,
  diff instructions and arena light brief. Exclude temporary fixture changes and
  keep fixtures in the parent. Wait for it before doing more work. Rerun
  affected UI and motion checks. Never expand into the full panel. Run a missing
  or incomplete reviewer again before shipping. Skip panel logging.
- **Another round in full.** Run arena on the updated full scoped diff, with no
  base (the fixes are not committed yet), and include the disposition of
  earlier findings.
- **Log in full.** Log each row of each round with the arena log line: `fixed`,
  `deferred` for one left for later, or `pushed-back` for one you refuse. The
  last two take a written reason.

### Final QA before publishing

After all edits, including fixture removal and named-score work, confirm
flow QA covers the final diff. Rerun affected flows and check any newly
exposed paths. Return failures to step 3.
Only proceed with a passing result or a justified inapplicable flow.

## 4. Commit and push

- Inspect the final diff for accidental changes and secrets. Stage only the
  scoped files or hunks. Never use blanket staging when unrelated work exists.
  Ensure the commit excludes unrelated changes already in the index; if that
  cannot be done safely, stop and ask rather than altering the user's staging.
- Commit scoped uncommitted work and review fixes with a descriptive message.
  If there are no such changes, do not create an empty commit.
- Push unpublished scoped commits to the verified branch and remote, setting
  an upstream if needed. Confirm what commits will be published. Never force
  push or rewrite existing commits. After a rejected push,
  fetch, merge the remote branch, verify the result and push again. Do not reset
  or rebase the user's work.
- Do not publish directly to the default or a protected branch unless the user
  explicitly requested that destination.

## 5. Create or reuse a PR, then merge

After pushing, look again for an open PR matching the verified head branch and
repository, so a PR opened during the review is reused rather than duplicated.
If none exists, create one with `gh pr create`, explicitly setting the base and
head. Follow the title conventions in recently merged PRs and Git history.
Open the body with the problem, in the terms of the user's request, then the
fix in one or two sentences. Do not lead with a list of edited files or
functions. Add one line that says how you proved the change. Record the new
PR's number and URL. If creation fails, go back to the loop; do not
merge locally or fall back to a direct push.

Never post the body, a summary, or the proof as a PR comment. That repeats the
description under the user's name. Submit one PR review per PR, and only to
record review findings, whether fixed or deferred. Open it with who wrote it,
such as "Review findings from <model name>, posted on behalf of <name>",
using your model name and the name from `git config user.name`. GitHub shows
the review under the user's account, so readers need to know it came from an agent.

In light and full, when the exit standard is met and validation passed, approve with
`gh pr review <number> --approve`, putting the findings in `--body` if there
are any. GitHub rejects approving your own PR, so when `gh pr view --json author`
matches `gh api user`, use `--comment` for findings instead and skip the
approval. Your approval does not replace approvals the repository requires
from others.

Re-fetch PR metadata. Verify that its base matches the reviewed base and that the
remote head SHA equals the reviewed local HEAD. Wait until every CI check on that SHA
passes, required or not, and inspect mergeability,
draft status, and required approvals. Never use an admin override or dismiss reviews.
Then act on what blocks the merge:

- **Failed check.** Read its log, fix the cause and push. Rerun the job without a
  change only when the log shows a flake. An optional check that also fails on
  the base branch does not block: report it.
- **Conflict.** Merge the base branch into the head branch, resolve it so that both
  changes keep their intent, rerun the affected flows and push.
- **Moved head.** Fetch it, review the new commits in the selected mode, and
  verify the result.
- **Missing approval or draft PR.** Ask the user, with the PR link.

After each push, re-fetch the metadata and check again.

Squash and merge PRs by default. Use another merge method only when the user
explicitly requests it. If the repository does not allow squash merging, stop
and report the blocker rather than choosing another method. Merge the explicit
PR number with `gh pr merge <number> --squash --match-head-commit <reviewed-sha>`
so a concurrent push cannot silently change what gets merged. Replace `--squash`
only for an explicitly requested method. Respect merge queues. Auto-merge or queue entry
is pending, not a completed merge. Confirm the PR's actual merged state before
reporting success. Do not delete branches unless asked.

## 6. Clean up

After the merge succeeds, clean up the checkout you worked in and the
scratchpad. If the repository has no `main`, use its default branch. Preserve unrelated local work;
do not stash, reset, clean, or discard changes to make the cleanup succeed. If a
step is unsafe, report that the PR merged but local cleanup is blocked.

- Stop every background process this run started to verify the changes, such
  as dev servers, watchers, and test runners. Stop them first, because a
  running server can hold files in the worktree. In Claude Code, stop each
  background Bash task with `TaskStop`. Otherwise, kill the PIDs you recorded.
  Never stop a process that this run did not start.
- **Main checkout** (`git rev-parse --git-dir` equals
  `git rev-parse --git-common-dir`): return to `main` and run
  `git pull --ff-only`.
- **Linked worktree** (the two differ): the worktree's work is now on `main`,
  so remove it. A leftover worktree holds a merged branch that you cannot
  check out anywhere else, and the worktrees pile up. Remove it only when
  `git status` there is clean and `git log @{u}..` is empty. Otherwise keep
  it and report what it holds. In Claude Code, if the session entered the
  worktree with `EnterWorktree`, leave it with `ExitWorktree` and remove it.
  Otherwise, move to the main checkout (the first entry of
  `git worktree list`) and run `git worktree remove <path>`, then
  `git worktree prune`. Never pass `--force`. Keep the branch, so
  `git worktree add` can restore the worktree. Then, if the main checkout is
  on `main` and clean, run `git pull --ff-only` there.
- Never remove a worktree that this run did not work in.
- Check `git stash list` across the shared repository. Drop each stash this
  run created with `git stash drop <ref>` only after verifying its identity
  and confirming its contents are preserved or disposable. Recheck the ref
  before each drop because stash numbers shift. Never use `git stash clear`.
- Remove all temporary files and directories this run created, including
  those in `$TMPDIR`, `/tmp`, the scratchpad, and the checkout. This includes
  this run's `arena-yeet-*` folders and scratchpad file copies. Keep `climb.tsv`, any
  evidence linked in the final response, and any retained worktree.

When yeet waits for a person before the merge, only stop the background processes. Keep
everything else, so the loop can continue from there.

## Final response

Report the mode, the majors found and closed, the number of rounds and what
triggered each repeat, and light coverage or the full arena's `Ran` and `Skipped` lines
(with `shush` and, on UI diffs, `break-ui` and `animate` added). Then report the
fixes, the proof for each change, QA results and coverage gaps, deferred
findings as follow-ups, validation results, commit and push status, whether you approved, and PR merge status
or blocker. In yolo mode, say that no review ran. Include the PR link when available and say whether the checkout is
back on updated `main` and whether you removed the worktree. Report any leftover stashes or temporary files from this run and why you kept them. Do not describe a queued merge as merged.
