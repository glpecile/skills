# Verify brief

Read this in section 3. Dispatch one fresh `general-purpose` agent per findings file in `$RUN` (every `*.json` that does not start with `verified-`), all in one message. Paste the brief below into each prompt, with the target, `<head>`, the findings file and the output path `$RUN/verified-<seat>.json` filled in. Without a subagent tool, run each prompt on the pick of `select --role verifier`, the way section 2 runs **Other models**. The pick cannot write files, so take the JSON from its answer and write it to the output path yourself. Give the agent nothing else: no referee notes, no opinion of yours. Why: this session ran the correctness seat and read the other seats' replies, so it is anchored on their findings.

For a PR, step 1 reads a file at the head with `gh api "repos/O/R/contents/<path>?ref=<head>" --jq .content | base64 -d`. For a local diff, it reads the file in the working tree.

> Verify the findings in `<file>` against `<target>` at `<head>`. For each finding, assume it is wrong until the code proves it.
>
> 1. Open the file at the head. Confirm the quoted code is there.
> 2. Confirm the claim follows from the code around it: callers, guards, types, tests. Read-only: never check out, edit or post.
> 3. Grade on `critical > important > high > medium > minor`. Ask: can the mechanism not fire (demote), or has it only not fired yet (keep)? A convention breach is `minor` unless it causes a bug.
> 4. A convention finding (it has a `convention` field) is `REAL` when the convention text applies to the flagged lines. Older code that breaks the same rule does not make it `FALSE_POSITIVE`: the rule binds each new line. A scope limit (new modules only, new files only) counts only when the convention text states it. To mark a convention finding `FALSE_POSITIVE`, quote in `reason` the convention text that allows the code. No such text → `REAL`. Why: a verifier once dropped a cross-page import as "the rule covers new modules only". The rule had no such limit, and the human reviewer flagged the import.
>
> 5. A finding on code that the diff does not add or change is `FALSE_POSITIVE` unless it is `critical`. For example, a `useEffect` that was in the file before the diff is not a finding of this diff. Why: in the hillclimb log, code-review raised such effects 19 times, and each one was dropped.
>
> Write `[{...original, "verdict": "REAL|FALSE_POSITIVE|UNCERTAIN", "severity_final", "reason", "settle"}]` to `<output>`. `settle` is set only on `UNCERTAIN`: what would settle it, in one line. Reply with one line: the count per verdict.
