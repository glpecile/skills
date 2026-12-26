# yeet send

`yeet send` or `yeet light send`, said with the task or later, means: finish the task, then hand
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
   - **No script or no `bun`.** With a named runner, go on: its CLI reports a
     missing login or quota itself. Without one, do not pick by hand. Stop and
     give the fix: `npx skills add glpecile/skills --skill providers`, and Bun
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
   on this scope" for light or "Run yeet on this scope" otherwise.
   The recipient owns shipping and must never send again.
4. Start it from the repo with Bash `run_in_background: true`, writing to
   `OUT=<scratchpad>/yeet-send.md`. Use the command for the pick's `cli`, with
   its `model`. When the model is `default`, leave the model flag out. For a
   named runner, set `PROVIDERS_RUNNER=X` on the command, so every providers
   call below it stays on X:
   - qwarm (explicit only): read the installed qwarm skill and follow its
     setup and data-sharing rules. Include absolute paths to the yeet,
     arena and shush skills in the brief. Run `qwarm "$brief" > "$OUT" 2>&1`
     with the entire brief as one argument. Check the worker report and
     the actual PR state. Only one worker may publish.
   - codex: `codex exec -s danger-full-access -C <repo> [-m <model>] -o "$OUT" "<brief>"`
   - agy: `agy --log-file "$LOG" --dangerously-skip-permissions --model <model> -p "<brief> The skills are not installed for agy: read <skills dir>/yeet/SKILL.md and follow it. When it names another skill, read <skills dir>/<name>/SKILL.md." > "$OUT" & p=$!`,
     where `LOG=<scratchpad>/yeet-send-agy.log`. In the same Bash command, watch the
     log, because an agy whose subagents hit the quota waits for them forever:

     ```sh
     while kill -0 $p 2>/dev/null; do
       sleep 15
       grep -qs 'Individual quota reached' "$LOG" && kill $p 2>/dev/null && echo "STOPPED: quota"
     done
     wait $p
     ```
   - claude: `claude -p --permission-mode bypassPermissions [--model <model>] "<brief>" > "$OUT"`
   - opencode: `opencode run --auto -m <model> "<brief>" > "$OUT" 2>&1`

   The selected runner has the same scoped shipping authority as yeet.
5. Report the task's result, the runner, why you picked it (the user's words or
   the pick's `reasons`), and `$OUT`. Do not edit the scoped files while it runs.
6. If a named runner hits a quota or cannot finish, keep the report and
   follow the named-runner rule in step 2. Never rotate automatically.
   For a completed handoff, verify the PR and merge and report the score.
   Use the following retry logic only for automatic selection:

   ```
   Did its quota run out (`STOPPED: quota`, or a usage limit error)?
   ├── Yes → repeat steps 2 to 5 at once, with a new `$OUT`. Do not ask whether
   │         to wait or to switch. Tell the user about the swap or the wait in
   │         one line.
   └── No → Does `$OUT` show a PR and its merge?
       ├── Yes → give its final response: the score, the PR link and the merge
       │         status.
       └── No → report the blocker.
   ```

   After a quota stop, add to the brief: the path of the old run's output (for
   codex, the output file of the background Bash task, because codex writes
   `$OUT` only at the end), and that the run stopped partway, so its fixes can
   be uncommitted, committed or already in a PR.
