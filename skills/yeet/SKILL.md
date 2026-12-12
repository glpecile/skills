---
name: yeet
description: Review, fix, validate and merge the current changes. Use when the user says "yeet", "/yeet", or "review and ship", or "yeet send" to hand the yeet to another model when the task is done.
compatibility: Requires the arena skill, a subagent tool, git, and GitHub CLI gh for PR operations. Uses the ponytail-review and shush skills, react-taste on React diffs, and find-animation-opportunities, animate, review-animations and break-ui on UI diffs, when installed. yeet send needs the codex, agy or claude CLI. Uses the harness's built-in review skill (code-review in Claude Code) when one exists.
---

# Yeet

## Dependencies

**Required:** the `arena` skill (from this repo) and a subagent tool. Confirm
both before starting. If either is missing, stop and report it. Do not edit,
commit, push, or merge anything, and do not substitute an inline review.

**Optional:** every other skill this workflow or the arena names, such as
`ponytail-review`, `review-animations` or `break-ui`. They are installed
separately. Emil Kowalski's skills (`break-ui`, `animate`,
`find-animation-opportunities`, `review-animations`) can also be installed as
`emil-<name>`: use whichever is installed. When one is missing, continue without
it and name it in the final response. A missing optional skill is never a blocker.

Own the review-to-ship workflow. Delegate the reviews, apply the fixes
yourself, and verify before publishing. Invoking this skill authorizes scoped
commits, pushes, PR creation, and merging. It does not authorize unrelated
changes or bypassing repository protections.

## yeet send

"yeet send", said with the task or later, means: finish the task, then hand
the yeet to a new session, on another model family unless the user names the
runner. Do not run the yeet here.
Why: the model that wrote the code reviews it with the same blind spots, and a
new session keeps this session's context and quota out of the review.

1. Do the task until you would report it done, with its proof. Commit only if
   the task asked for it.
2. Pick the runner from `codex` (GPT), `agy` (Gemini) and `claude` (Claude).
   "Out" means that its quota ran out during this send.

   ```
   Did the user name a runner or model, and is it not out?
   ├── Yes → take it, even from this session's family. No quota check, no
   │         question.
   └── No → Of the other families, which runners are not out and pass the
       quota check?
       ├── One or more → take the one with the most left. A runner with no
       │                 number ranks below one with a number.
       └── None → Is this session's family out?
           ├── No → take its runner. Tell the user that the same family
           │        reviews its own code.
           └── Yes → wait for the earliest reset time that the limit errors
                     give, then start that runner. In Claude Code, set the
                     wake-up with a one-shot `CronCreate`.
   ```

   - The quota check is in the arena skill's `references/quota.md`. `claude`
     has no quota command, so it passes with no number.
   - If your earlier send of the same scope still runs, stop it, because two
     runs would push the same branch. Do not inspect what it left: the new run
     does that in step 1 of yeet.
3. Write the brief. The new session has none of your context. Give the repo
   path, the branch, the shipping scope (files and untracked files), the
   user's request in their words, what changed and why, the proof you have,
   and what yeet must not touch. End it with "Run yeet on this scope."
4. Start it from the repo with Bash `run_in_background: true`, writing to
   `OUT=<scratchpad>/yeet-send.md`:
   - codex: `codex exec -s danger-full-access -C <repo> -o "$OUT" "<brief>"`
   - agy: `agy --log-file "$LOG" --dangerously-skip-permissions --model <Gemini model from quota.md> -p "<brief> The skills are not installed for agy: read <skills dir>/yeet/SKILL.md and follow it. When it names another skill, read <skills dir>/<name>/SKILL.md." > "$OUT" & p=$!`,
     where `<skills dir>` is the folder that holds this skill's folder and
     `LOG=<scratchpad>/yeet-send-agy.log`. In the same Bash command, watch the
     log, because an agy whose subagents hit the quota waits for them forever:

     ```sh
     while kill -0 $p 2>/dev/null; do
       sleep 15
       grep -qs 'Individual quota reached' "$LOG" && kill $p 2>/dev/null && echo "STOPPED: quota"
     done
     wait $p
     ```
   - claude: `claude -p --permission-mode bypassPermissions "<brief>" > "$OUT"`

   Each runner gets full permissions because yeet commits, pushes and merges,
   and a headless session has nobody to approve a prompt. "yeet send" is the
   user's yes to that, the same as "yeet".
5. Report the task's result, the runner, why you picked it (the user's words or
   the quota numbers), and `$OUT`. Do not edit the scoped files while it runs.
6. When the run ends, act on how it ended:

   ```
   Did its quota run out (`STOPPED: quota`, or a usage limit error)?
   ├── Yes → repeat steps 2 to 5 at once, with a new `$OUT`. Do not ask whether
   │         to wait or to switch. Tell the user about the swap or the wait in
   │         one line.
   └── No → Does `$OUT` show a PR and its merge?
       ├── Yes → give its final response: the score, the PR link and the merge
       │         status.
       └── No → report the blocker, also for a runner that the user named.
   ```

   After a quota stop, add to the brief: the path of the old run's output (for
   codex, the output file of the background Bash task, because codex writes
   `$OUT` only at the end), and that the run stopped partway, so its fixes can
   be uncommitted, committed or already in a PR.

## Score

Run the fix loop as a hill climb. Measure first, fix second. Make one change,
measure again, and keep it only when the score improves and nothing else gets
worse. Otherwise revert it in full. A change that "might help" is not kept, and
reading the code is not a measurement.

**Default score:** the number of actionable review findings plus the number of
failing checks (tests, lint, type checks, `git diff --check`). Lower is better.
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

## 2. Run the reviews

**Comments.** Before the reviews, if `shush` is installed, run it yourself on
the same scope. It edits only comments, so the reviews see the code without
them. Its RESHAPE lines go in the commit message and the PR body, not in the
code, and count as follow-ups.

Then run `arena` (Skill) on the same scope, with skill `yeet` and no base. It
seats the correctness, complexity, React, UI, motion, flake and other-model
reviewers that apply to the diff, checks each finding with a fresh agent, and
returns the seats, one table and the default score.

Scope rules for the seats, to give the arena with the target:

- **React.** Only the code the diff adds or changes. An existing effect or
  timeout that the diff only touches goes in the follow-ups, not in the fixes.
- **Motion.** `find-animation-opportunities` covers elements the diff adds or
  changes, and its proposals are findings. In step 3, build accepted proposals
  yourself with the `animate` skill, or list them as follow-ups when it is
  missing. Then, if the motion seat ran, run it again on the diff's motion
  (transitions, keyframes, springs, animation libraries), including motion
  just added, before shipping.

Neither review's approval replaces tests or required reviews. Keep the
repository's other review methods in place.

**Break.** On UI diffs, if `break-ui` (from `emilkowalski/skills`, not
the `break` skill) is installed, run it on each component the diff adds or
changes that renders data: props, API responses, or user input. Skip components
that show only fixed copy. Run it yourself, not in a subagent, because it builds
a worst-case fixture and needs the running app. Stop at its report. Do not use
its `+ fix` mode, because step 3 applies fixes after triage. Its Broken and Ugly
rows are findings and count toward the default score. Its Fragile rows and its
"Decisions for you" go in the follow-ups, with its recommendation.

Resolve blocking findings from every review before shipping. The arena settles
conflicts between seats: correctness wins over complexity.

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

For a named score, climb it after the default score reaches 0, then run one
more review round on the final diff, because each kept change is new code.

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
- Delete this run's scratchpad files: the `arena-yeet-*` run folders and the
  file copies from the climb steps. Keep `climb.tsv`, because the final
  response gives its path.

When yeet stops before the merge, only stop the background processes. Keep
everything else, so the user can pick up where it stopped.

## Final response

Report the score from baseline to final, the arena's `Ran` and `Skipped` lines
(with `shush` and, on UI diffs, `break-ui` and `animate` added), the fixes, the proof for each change, declined
findings as follow-ups, validation results, commit and push status, whether you approved, and PR merge status
or blocker. For a named score, also give the target, the percent change, the
attempts kept and reverted, the `climb.tsv` path, and the next idea you would
try. Include the PR link when available and say whether the checkout is
back on updated `main` and whether you removed the worktree. Do not describe a queued merge as merged.
