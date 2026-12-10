---
name: delegate
description: Plan the work, hand it to cheaper model subagents, and verify what comes back. Use when the user asks to delegate work or run a goal loop with subagents.
---

# Delegate

The session model plans, reviews, and verifies, and cheaper subagents write the
planned tasks. Why: inline implementation fills the planner's context and costs
more per token for work a cheaper model does well. Work inline only where step 6
and the model table below say so: design decisions, ambiguous requirements,
debugging, and a task that failed twice.

## Loop

1. Write the plan as numbered tasks. Each task gets:
   - **Files**: every path it may create, edit, or delete.
   - **Blocked by**: the tasks it needs output from, plus any earlier task
     that lists one of the same files. Two tasks in flight never share a file,
     so every changed path maps to exactly one task.
   - **Check**: a command that exits 0 (test, typecheck, grep). A task without
     a runnable check cannot be delegated; split or rewrite it until it has one.
     Keep the check's test file out of Files, or the subagent can weaken the
     test until it passes. If writing that test is the task, read what it
     asserts before you accept it.
   - **STOP if**: the facts that would make the plan wrong for this task, such
     as "`parseDate` already handles time zones" or "the fix needs an
     edit outside Files". Write ones specific to this task's risks, not
     boilerplate.
2. Snapshot the working tree, untracked files included, without touching the
   real index:
   `GIT_INDEX_FILE="$(git rev-parse --git-dir)/delegate.idx" sh -c 'git add -A && git write-tree'`
   Save the printed tree hash.
3. Dispatch the frontier: every task whose blockers have all passed, in one
   message so they run in parallel. Spawn each on a cheaper model (Claude Code:
   `Agent` with `model: "sonnet"`; elsewhere, the harness's subagent tool and
   its mid-tier model). The prompt must be self-contained. The subagent has
   none of your context — anything not in the prompt does not exist. Write it
   for a model that follows instructions well but fills gaps badly. It holds:
   - why the change matters, in two to five sentences, so the subagent can
     make the right call when a detail is off;
   - Files, plus the related-looking files it must not touch, and why;
   - excerpts of the current code with `file:line`, from your own reads;
   - one existing file whose convention to match;
   - the change, the check command, and the STOP conditions, with "on a STOP,
     stop and report; do not work around it";
   - this report format, and "before you report, match every claim to a
     tool result from this session":
     ```
     STATUS: COMPLETE | STOPPED
     STOPPED BECAUSE: the STOP condition and what you saw (STOPPED only)
     FILES CHANGED: paths
     NOTES: deviations from the prompt and why
     ```
4. When the batch returns, snapshot again and run
   `git diff --name-only <before> <after>`. Every path must belong to one
   task's Files. Revert any other path and treat its owner's task as failed —
   a passing check does not show the subagent stayed in scope.
5. Run each task's check yourself. Never trust the subagent's claim that it
   passed — subagents report success optimistically.
6. STOPPED → the plan was wrong, not the subagent. Rewrite the task from
   what the report says, with excerpts read again from the current code,
   then dispatch it fresh. A second STOP on the same
   task → do it inline. A deviation that is not in NOTES fails the task.
   Check fails → re-delegate once with the failure output appended. If the
   harness can message a finished subagent (Claude Code: `SendMessage` with
   its agent id), send the failure to the same subagent: it keeps its
   context, so the retry costs less. Elsewhere, spawn a new one.
   Fails again → do that task inline yourself. Never a third delegation:
   two failures means the task needs judgment, not retries.
7. Back to step 2 with the new frontier until no tasks remain.
8. All checks pass → one final review of the whole diff at session level.

## Model choice per task

Mechanical (rename, apply pattern, boilerplate, port) → cheapest tier (haiku)
Normal implementation against a clear spec → mid tier (sonnet)
Design decisions, ambiguous requirements, debugging → don't delegate; do inline
