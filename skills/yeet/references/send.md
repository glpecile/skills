# yeet send

`yeet send` or `yeet light send`, said with the task or later, means: finish the task, then hand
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
   and what yeet must not touch. Preserve the mode and explicit runner on retries. Quote the original request as context only. End with "Run yeet light on this scope" for light or "Run yeet on this scope" otherwise. The recipient owns shipping and must never send again.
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
