---
name: yeet
description: Review and ship scoped changes. Use when the user says "yeet" or asks to review and ship.
compatibility: Requires arena, shush, git and GitHub CLI gh. Full review and independent reinspection need a subagent tool. Light UI reviews require ui-review, find-animation-opportunities, review-animations and break-ui, plus animate for accepted motion work. yeet send needs the providers skill, Bun, and one signed-in CLI that it supports. Uses the harness's built-in review skill (code-review in Claude Code) when one exists.
---

# Yeet

## Mode

Default to full. `yeet light` selects a single combined review with risk-based
reinspection. Carry the mode through every step. For `yeet send` or
`yeet light send` (optionally followed by a runner), follow [send](references/send.md)
and stop here. Only the recipient runs the remaining steps.

A named runner is exclusive. `yeet send with qwarm` means qwarm owns
the whole handoff, including reviews, retries and follow-ups. Never start
Claude, Codex, Gemini or another runner alongside it or as a fallback
without explicit user approval. Pass this restriction to the recipient, and
to `arena` as its runner.

## Dependencies

Require `arena` and `shush` before editing or publishing. Full mode also
requires a subagent tool. Stop if a required dependency is unavailable.
Light needs a subagent only for an independent repeat review.

Other skills are optional unless required by the mode in step 2.
Accept Emil Kowalski's skills under either their plain or `emil-` names.
Report missing optional skills and continue.

Own the review-to-ship workflow. Follow the selected review mode, apply the fixes
yourself, and verify before publishing. Invoking this skill authorizes scoped
commits, pushes, PR creation, and merging. It does not authorize unrelated
changes or bypassing repository protections.

## Score

Run the fix loop as a hill climb. Measure first, fix second. Make one change,
measure again, and keep it only when the score improves and nothing else gets
worse. Otherwise revert it in full. A change that "might help" is not kept, and
reading the code is not a measurement.

**Default score:** the number of actionable review findings plus the number of
failing checks (including flow QA, tests, lint, type checks and `git diff --check`). Lower is better.
It works as a ratchet: no kept change may raise it, and shipping needs 0.

**Named score:** when the user names something to score, such as "score the
bundle size" or "hillclimb the test runtime", that metric is the score and the
default score becomes the gate. Before step 2, write down:

- The command that prints the metric as a number, and whether higher or lower
  is better. If no command prints it, ask for one. Do not estimate it.
- The stop rule: a target plus a minimum number of attempts, so a lucky early
  win cannot end the run, for example "20% under baseline and at least 5
  attempts". Use the user's numbers when given, otherwise propose them.

Then freeze the command. Changing how you measure halfway resets the baseline.
Keep candidate changes inside the shipping scope unless the user widens it.

For both:

- Record the baseline before any edit: the default score after step 2, a named
  score after step 1 together with a green run of the gate checks.
- One change per step: one finding fix, or one hypothesis for a named score.
  Two changes measured together hide which one helped, so a bad one rides along.
  A named-score hypothesis names its mechanism ("lazy-load the chart library
  because it is in the entry chunk"), not "try memoizing something".
- Before a step, copy each file it touches to the scratchpad. To revert, copy
  the files back. Do not revert with `git stash` or `git checkout`, which can
  drop unrelated work.
- For a noisy metric (timing, memory, a nondeterministic build), run each side
  at least five times, alternating before and after, and use the median. Keep a
  change only when it beats the current best by more than the run-to-run spread.
- Before you trust a gain, rule out that the number measured something else:
  errors, cached or skipped work, or code that never ran.
- Do not move the score by weakening what it measures. Skipping or deleting
  tests, loosening lint rules, and declining findings without a written reason
  do not count as improvements. Correctness and simplicity outrank the number:
  revert a gain that breaks behavior, and keep a simplification that holds it.
- For a named score, log every attempt in a scratchpad `climb.tsv`: hypothesis,
  change, before, after, delta, verdict. Read it before each attempt so you do
  not retry a failed idea. On a stall of three rejects in a row, try a different
  category of change before you call the hill climbed. Stop at the stop rule,
  or when only marginal ideas remain. Never relax the stop rule to meet it.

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
code, and count as follow-ups. A BLOCKING RESHAPE is a finding: add its check,
see it fail on the violation it names, and only then ship.

**Light.** Run `arena light` on the full scope in this session, including
when this session received a send. Skip the full panel instructions below.
Keep the React and motion scope rules and **Break** below. For user-facing
changes require the three arena UI and motion skills plus `break-ui`.
Include visible effects of changes outside component files. For fixed
copy, exercise the affected screen at narrow widths and large text. Require `animate` for accepted motion work. Stop before
publishing if a required check cannot run. Reuse the same app and evidence
for overlapping checks. Run skills inline and sequentially.

**Full.** Run `arena` (Skill) on the same scope, with skill `yeet` and no base. It
seats the correctness, complexity, React, UI, motion, flake and other-model
reviewers that apply to the diff, checks each finding with a fresh agent, and
returns the seats, one table and the default score.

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
rows are findings and count toward the default score. Its Fragile rows and its
"Decisions for you" go in the follow-ups, with its recommendation.

Resolve blocking findings from every review before shipping. In both modes, correctness wins over complexity.

### Flow QA in both modes

Run QA yourself before scoring the baseline, even if review finds nothing. Use the repository's QA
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
  Count a failed scenario as a failing check. Fix and rerun it in the
  normal loop. If a required flow is blocked, report the gap and stop
  before publishing. For changes with no executable behavior, explain
  why flow QA does not apply and verify the changed material directly.

## 3. Fix and verify

Apply each finding with the smallest behavior-preserving change, one climb step
at a time (see Score). After each step, run the checks it can affect. If a check
that passed now fails, revert the step. Inspect callers and tests before
removing code. If a finding would break a requirement, explain
why and give that evidence to the reviewer rather than following it blindly.

Keep the diff at the size the user's goal needs. Review loops grow a PR one
cheap-looking fix at a time. Fix real bugs in the intended case. Decline the
rest with a written reason and list them as follow-ups: unneeded tests, guards
for edge cases that do not matter, extra compatibility, and small performance
costs. A declined finding is not actionable. Prefer the fix that deletes or
narrows code.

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
self-check. If you cannot prove a change, stop shipping and say what is unproved.
Do not delete tests to satisfy the complexity review. Report unavailable checks;
do not claim they passed. Stop shipping if validation fails or cannot establish
that the changes work.

### Light reinspection

Keep the default score and proof requirements above. Separately decide
how much to review again. Before fixing, count distinct confirmed actionable
findings across arena, Break and QA once per root cause per round. Include
accepted polish. Grade Break and QA failures by impact. A blocked user task is high,
degraded behavior medium and cosmetic damage minor. Exclude duplicates, rejected suggestions and follow-ups.

- Repeat the full scoped **light** review for any critical, important or
  high finding, or when `2 × medium + minor >= 6` (three medium, six minor,
  or two medium and two minor). Also repeat if fixes substantially change
  the design, a shared contract, permissions or data integrity.
- Otherwise recheck the fixes, affected callers and tests inline. If the
  recheck uncovers another defect, include it in this round's trigger and
  fix and verify it too. If that fix introduces another defect, stop.
  Skip reinspection when there are no edits and no findings.
- For a repeat, use one fresh read-only agent with just the target, diff
  instructions and arena light brief. Exclude temporary fixture changes.
  Wait for it before doing more work.
  Keep fixtures in the parent. Rerun affected UI and motion checks after
  edits. Never expand into the full panel. A missing or incomplete reviewer
  blocks shipping.
- Compare each repeat's default score with the previous round. Stop on a
  plateau or if another repeat is due after three rounds. Stop on unresolved
  risks, failed proof or remaining actionable findings. A low point total
  never waives a fix or a check. Report the trigger and coverage briefly.
  Skip panel logging. Continue to the named-score rule or final QA.

### Full review loop (full mode only)

After edits, run the next arena round on the updated full scoped diff, with
no base (the fixes are not committed yet), and include the disposition of
earlier findings. Each round recounts the default score. If a round's score is
not lower than the previous round's (an arena plateau), the fixes are making new
findings as fast as they close old ones: stop with the remaining findings. Allow
at most three review rounds total. Log each row of each round with the arena
log line: `fixed`, or `pushed-back` with its written reason for a declined
finding. Ship only
when no actionable findings remain. If a disagreement remains unresolved, stop
with the remaining findings.

### Named score in either mode

For a named score, climb it after the default score reaches 0, then run one
more review round in the selected mode on the final diff, because each kept change is new code.

### Final QA before publishing

After all edits, including fixture removal and named-score work, confirm
flow QA covers the final diff. Rerun affected flows and check any newly
exposed paths. Return failures to step 3 under the same review limits.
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
  push or rewrite existing commits. A rejected push is a blocker, not permission
  to reset or rebase the user's work.
- Do not publish directly to the default or a protected branch unless the user
  explicitly requested that destination.

## 5. Create or reuse a PR, then merge

After pushing, look again for an open PR matching the verified head branch and
repository, so a PR opened during the review is reused rather than duplicated.
If none exists, create one with `gh pr create`, explicitly setting the base and
head. Follow the title conventions in recently merged PRs and Git history.
Open the body with the problem, in the terms of the user's request, then the
fix in one or two sentences. Do not lead with a list of edited files or
functions. Add one line that says how you proved the change. For a named score,
add one line with the metric from baseline to final. Record the new
PR's number and URL. If creation fails, stop and report the blocker; do not
merge locally or fall back to a direct push.

Never post the body, a summary, or the proof as a PR comment. That repeats the
description under the user's name. Submit one PR review per PR, and only to
record review findings, whether fixed or declined. Open it with who wrote it,
such as "Review findings from <model name>, posted on behalf of <name>",
using your model name and the name from `git config user.name`. GitHub shows
the review under the user's account, so readers need to know it came from an agent.

When no actionable findings remain and validation passed, approve with
`gh pr review <number> --approve`, putting the findings in `--body` if there
are any. GitHub rejects approving your own PR, so when `gh pr view --json author`
matches `gh api user`, use `--comment` for findings instead and skip the
approval. Your approval does not replace approvals the repository requires
from others.

Re-fetch PR metadata. Verify that its base matches the reviewed base and that the
remote head SHA equals the reviewed local HEAD. Wait for required checks on that SHA, and inspect mergeability,
draft status, and required approvals. Stop on failed checks, conflicts, missing
approvals, or a changed head. Never use an admin override or dismiss reviews.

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
  this run's `arena-yeet-*` folders and climb copies. Keep `climb.tsv`, any
  evidence linked in the final response, and any retained worktree.

When yeet stops before the merge, only stop the background processes. Keep
everything else, so the user can pick up where it stopped.

## Final response

Report the score from baseline to final, light coverage and repeat reasons or the full arena's `Ran` and `Skipped` lines
(with `shush` and, on UI diffs, `break-ui` and `animate` added), the fixes, the proof for each change, QA results and coverage gaps, declined
findings as follow-ups, validation results, commit and push status, whether you approved, and PR merge status
or blocker. For a named score, also give the target, the percent change, the
attempts kept and reverted, the `climb.tsv` path, and the next idea you would
try. Include the PR link when available and say whether the checkout is
back on updated `main` and whether you removed the worktree. Report any leftover stashes or temporary files from this run and why you kept them. Do not describe a queued merge as merged.
