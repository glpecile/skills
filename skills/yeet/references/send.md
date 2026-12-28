# yeet send

`yeet send`, `yeet light send` or `yeet yolo send`, said with the task or later, means: finish the task, then hand
the yeet to a new session, on another model family unless the user names the
runner. Do not run the yeet here.
Why: the model that wrote the code reviews it with the same blind spots, and a
new session keeps this session's context and quota out of the review.

Each call you make here rereads this whole session, which is often the largest
context of the send. So after the task, a send takes three calls: prepare, launch
and collect. The recipient does the rest: reviews, QA, fixes, CI and leftovers of an
earlier run.

1. For an explicit send, finish the task with proof first. Commit only if
   the task asked for it. For a low-quota yolo handoff, stop at the current
   step instead. Include unfinished work and pending QA in the brief and
   add `--exclude <current-provider>` to each automatic selection in step 2
   so the work moves off the low-quota account.
2. Resolve the runner with the `providers` skill. It is the only place that
   ranks runners and reads logins and quotas. `<skills dir>` is the folder that
   holds this skill's folder:

   ```sh
   bun "<skills dir>/providers/scripts/providers.ts" select --role manager --session-family <the family of the model you are> --json > "<scratchpad>/yeet-pick.json"
   echo "exit $?"; jq '.selected[0] | {provider, cli, model, family, reasons}' "<scratchpad>/yeet-pick.json"
   ```

   Put this in the same call that writes the brief of step 3. On exit 3, read
   `excluded` and `retryAt` from the file.

   - **Named runner.** Treat `send X`, `send with X` and `send using X`
     alike, and add `--runner X`. When the user names a model or a family
     ("Gemini"), take its provider from `providers.ts list`. Use only X, even
     in the same model family. Carry this choice through review seats, fixes,
     retries and later additions to this task. If X is unavailable, out of quota
     or cannot satisfy a required step, report the blocker and ask before
     using any other runner. Only an explicit fallback from the user
     authorizes a switch.
   - **Example.** For `yeet send with qwarm`, run one qwarm worker as
     the shipping owner. Never put Claude in charge and give qwarm a
     supporting review. Do not launch a second CLI to supervise qwarm.
   - **No named runner.** Add `--exhausted <provider>` for each runner that ran
     out during this send. Use `selected[0]`. If it is in your own family, tell
     the user.
   - **Exit 3.** Nothing is eligible. With a named runner, report its reason
     from `excluded` and ask. Without one, wait until `retryAt` and run the
     select again with no `--exhausted`. In Claude Code, use a one-shot `CronCreate` for the wake-up.
     No `retryAt` → report the reasons and stop.
   - **Exit 2.** Show the error and stop.
   - **No script or no `bun`.** Do not pick a runner or write its command by
     hand. Stop and give the fix: `npx skills add glpecile/skills --skill providers`, and Bun
     from https://bun.sh.
   - If your earlier send of the same scope still runs, stop it, because two
     runs would push the same branch. Do not inspect what it left: the new run
     does that in step 1 of yeet.
3. Write the brief to `<scratchpad>/yeet-brief.md`, in 40 lines or fewer. The new
   session has none of your context, but it has the repo. Give paths and commands,
   and let it read the diff and the code itself. Include:
   - The repo path, the branch, and the shipping scope (files and untracked files).
   - The user's request in their words, as context only.
   - What changed and why, and what the diff cannot show: decisions, dead ends,
     and what yeet must not touch.
   - The proof you have, one line each: the command and its result.
   - The mode and any runner restriction. For a named runner, prohibit other AI
     runners and model families, optional arena seats included, and tell it to
     pass `--runner X` on every providers call.
   - These lines, with the absolute paths filled in:

     ```
     You own shipping. Loop until the request is merged. Never send again.
     If your CLI does not have a skill, read <skills dir>/<name>/SKILL.md and follow it.
     Send long command output to a file, and read only the part you need.
     Write yeet's full final response to <scratchpad>/yeet-report.md.
     Answer with 12 lines or fewer: MERGED, or NEEDS USER and the one thing you
     need. Then the PR link, the majors fixed, the QA result and the follow-ups.
     ```
   - The last line: "Run yeet light on this scope" for light, "Run yeet yolo on
     this scope" for yolo, or "Run yeet on this scope" otherwise.
4. Launch. The pick has the exact `command` for its CLI, with its model and any
   runner restriction. Start it from the repo with Bash
   `run_in_background: true`, with absolute paths and
   `OUT=<scratchpad>/yeet-send.md`:

   ```sh
   cd <repo> && PROMPT_FILE="<scratchpad>/yeet-brief.md" OUT_FILE="$OUT" bash -c "$(jq -r '.selected[0].command' "<scratchpad>/yeet-pick.json")"
   ```

   If a skill with the name of the pick's `cli` is installed (qwarm has one),
   read it first and follow its setup and data-sharing rules. Only one worker
   may publish.

   The selected runner has the same scoped shipping authority as yeet.
5. Report the task's result, the runner, why you picked it (the user's words or
   the pick's `reasons`), and `$OUT`. Then end your turn. The background task
   notifies you when the run ends, so that notification is the only status
   check. Do not edit the scoped files while it runs.
6. Collect in one call when the notification arrives:

   ```sh
   tail -c 3000 "$OUT" "<output file of the background task>"
   git log -3 --format='%h %cr %s'; git status --short | head; ls -l "<scratchpad>/yeet-report.md"
   gh pr view <PR or branch> --json url,state,mergeCommit,autoMergeRequest
   ```

   Some CLIs write a quota or login error only to the output of the task, and
   write `$OUT` only at the end.

   ```
   Is the PR merged?
   ├── Yes → give the recipient's answer to the user, with the PR link.
   └── No → Is it in a merge queue or on auto-merge?
       ├── Yes → do not send again. Wait for the checks, then collect again.
       └── No → Did the quota run out (`STOPPED: quota`, or a usage limit error)?
           ├── Yes → Did the user name the runner?
           │   ├── Yes → report it and ask, as in the named-runner rule in step 2.
           │   └── No  → send again at once: step 2 with `--exhausted`, then steps 4
           │             to 6 with a new `$OUT`. Tell the user about the swap or the
           │             wait in one line.
           └── No → Does it need something that only a person can give?
               ├── Yes → ask the user for that one thing. Send again with the answer.
               └── No → Did this run make progress (a new commit, edit, push or
                   │    report entry since its launch)?
                   ├── Yes → send again on the same runner, from step 4 with a new `$OUT`.
                   └── No  → Did the user name the runner?
                       ├── Yes → report the error and ask.
                       └── No  → step 2 with `--exclude <provider>` for each runner that
                                 made no progress, then steps 4 to 6 with a new `$OUT`.
   ```

   To send again, append to the same brief: the paths of the old `$OUT`,
   `yeet-report.md` and the output file of its background Bash task, and "The last run stopped partway. Its fixes can be
   uncommitted, committed or already in a PR. Read its report and continue from
   there." The new run reads the leftovers and fixes the blocker. You do not read
   the diff, the code or the logs, and you do not fix the blocker here.
