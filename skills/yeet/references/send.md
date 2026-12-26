# yeet send

`yeet send`, `yeet light send` or `yeet yolo send`, said with the task or later, means: finish the task, then hand
the yeet to a new session, on another model family unless the user names the
runner. Do not run the yeet here.
Why: the model that wrote the code reviews it with the same blind spots, and a
new session keeps this session's context and quota out of the review.

1. Do the task until you would report it done, with its proof. Commit only if
   the task asked for it.
2. Resolve the runner with the `providers` skill. It is the only place that
   ranks runners and reads logins and quotas. `<skills dir>` is the folder that
   holds this skill's folder:

   ```sh
   bun "<skills dir>/providers/scripts/providers.ts" select --role manager --session-family <the family of the model you are> --json
   ```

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
3. Write the brief. The new session has none of your context. Give the repo
   path, the branch, the shipping scope (files and untracked files), the
   user's request in their words, what changed and why, the proof you have,
   and what yeet must not touch. State the mode and any runner restriction in the brief. For a named
   runner, explicitly prohibit other AI runners and model families, including
   optional arena seats. Tell it to pass `--runner X` on every providers call.
   Keep required reviews within that runner.
   Quote the original request as context only. End with "Run yeet light
   on this scope" for light, "Run yeet yolo on this scope" for yolo, or "Run yeet
   on this scope" otherwise.
   The recipient owns shipping, loops until the request is merged, and must never send again. Add: "If your CLI does
   not have a skill, read `<skills dir>/<name>/SKILL.md` and follow it", with the
   absolute path of `<skills dir>`.
4. Save the brief as `<scratchpad>/yeet-brief.md` and the output of the select as
   `<scratchpad>/yeet-pick.json`. The pick has the exact `command` for its CLI,
   with its model and any runner restriction. Start it from the repo with Bash
   `run_in_background: true`, with absolute paths and
   `OUT=<scratchpad>/yeet-send.md`:

   ```sh
   cd <repo> && PROMPT_FILE="<scratchpad>/yeet-brief.md" OUT_FILE="$OUT" bash -c "$(jq -r '.selected[0].command' "<scratchpad>/yeet-pick.json")"
   ```

   If a skill with the name of the pick's `cli` is installed (qwarm has one),
   read it first and follow its setup and data-sharing rules. Only one worker
   may publish. Check its report and the actual PR state.

   The selected runner has the same scoped shipping authority as yeet.
5. Report the task's result, the runner, why you picked it (the user's words or
   the pick's `reasons`), and `$OUT`. Do not edit the scoped files while it runs.
6. If a named runner hits a quota or cannot finish, keep the report and
   follow the named-runner rule in step 2. Never rotate automatically.
   For a completed handoff, verify the PR and merge and report the findings and QA results.
   Use the following retry logic only for automatic selection:

   ```
   Did its quota run out (`STOPPED: quota`, or a usage limit error)?
   ├── Yes → repeat steps 2 to 5 at once, with a new `$OUT`. Do not ask whether
   │         to wait or to switch. Tell the user about the swap or the wait in
   │         one line.
   └── No → Does `$OUT` show a PR and its merge?
       ├── Yes → give its final response: the findings, the PR link and the merge
       │         status.
       └── No → report the blocker.
   ```

   After a quota stop, add to the brief: the path of the old run's `$OUT` and of the
   output file of its background Bash task (some CLIs write `$OUT` only at the end), and that the run stopped partway, so its fixes can
   be uncommitted, committed or already in a PR.
