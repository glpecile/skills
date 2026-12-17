# yeet send

`yeet send` or `yeet light send`, said with the task or later, means: finish the task, then hand
the yeet to a new session, on another model family unless the user names the
runner. Do not run the yeet here.
Why: the model that wrote the code reviews it with the same blind spots, and a
new session keeps this session's context and quota out of the review.

1. Do the task until you would report it done, with its proof. Commit only if
   the task asked for it.
2. Resolve the runner **before** checking quotas.

   - **Named runner.** Treat `send X`, `send with X` and `send using X`
     alike. Use only X, even in the same model family. Skip other runners'
     quota checks. Carry this choice through review seats, fixes, retries
     and later additions to this task. If X is unavailable, out of quota
     or cannot satisfy a required step, report the blocker and ask before
     using any other runner. Only an explicit fallback from the user
     authorizes a switch.
   - **Example.** For `yeet send with qwarm`, run one qwarm worker as
     the shipping owner. Never put Claude in charge and give qwarm a
     supporting review. Do not launch a second CLI to supervise qwarm.
   - **No named runner.** Choose among `codex` (GPT), `agy` (Gemini)
     and `claude` (Claude). Exclude runners that ran out during this send.
     Prefer another family with the most quota left. An unknown balance
     ranks below a known balance. If only your family qualifies, use it
     and tell the user. If all are out, wait for the earliest reset and
     retry. In Claude Code, use a one-shot `CronCreate` for the wake-up.

   - For automatic selection, the quota check is in the arena skill's `references/quota.md`. `claude`
     has no quota command, so it passes with no number.
   - If your earlier send of the same scope still runs, stop it, because two
     runs would push the same branch. Do not inspect what it left: the new run
     does that in step 1 of yeet.
3. Write the brief. The new session has none of your context. Give the repo
   path, the branch, the shipping scope (files and untracked files), the
   user's request in their words, what changed and why, the proof you have,
   and what yeet must not touch. State the mode and any runner restriction in the brief. For a named
   runner, explicitly prohibit other AI runners and model families, including
   optional arena seats. Keep required reviews within that runner.
   Quote the original request as context only. End with "Run yeet light
   on this scope" for light or "Run yeet on this scope" otherwise.
   The recipient owns shipping and must never send again.
4. Start it from the repo with Bash `run_in_background: true`, writing to
   `OUT=<scratchpad>/yeet-send.md`:
   - qwarm (explicit only): read the installed qwarm skill and follow its
     setup and data-sharing rules. Include absolute paths to the yeet,
     arena and shush skills in the brief. Run `qwarm "$brief" > "$OUT" 2>&1`
     with the entire brief as one argument. Check the worker report and
     the actual PR state. Only one worker may publish.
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

   The selected runner has the same scoped shipping authority as yeet.
5. Report the task's result, the runner, why you picked it (the user's words or
   the quota numbers), and `$OUT`. Do not edit the scoped files while it runs.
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
