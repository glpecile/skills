# Full arena

Make the run folder `RUN=<scratchpad>/arena-<skill>-<PR number or branch>`. Each seat writes `$RUN/<seat>.json`, an array of `{file, line, issue, category, evidence, severity, source}`. `severity` is on the scale `critical > important > high > medium > minor`. `evidence` is the quoted code or the command output that the seat saw.

## 1. Read the log

The log is `LOG=${XDG_STATE_HOME:-$HOME/.local/state}/glpstack/hillclimb.jsonl`, shared by every skill that runs an arena. Section 6 has the row format.

Find the rules that keep losing:

```sh
jq -sc 'group_by(.skill + " " + .source + " " + .rule) | map({skill: .[0].skill, source: .[0].source, rule: .[0].rule, fixed: map(select(.outcome == "fixed")) | length, rejected: map(select(.outcome == "rejected" or .outcome == "pushed-back")) | length, dropped: map(select(.outcome | startswith("dropped"))) | length, kept: map(select(.outcome == "posted" or .outcome == "fixed")) | length, declined: any(.outcome == "declined"), notes: map(select(.note != "" and .note != null) | .note)}) | map(select((.declined | not) and ((.rejected >= 3 and .rejected > .fixed) or (.dropped >= 5 and .kept == 0)))) | .[]' "$LOG"
```

For each group, propose one line to the user. When rejected wins, propose a section 4 line that drops or lowers the rule, and quote the notes. When it is only dropped, propose a brief edit so the seat stops raising it. Never edit a skill file in the run without the user's yes. The user says no → log a row with that `skill`, `source` and `rule`, and `outcome` `declined`. Why: a rule that keeps losing costs a round on every PR, and only a count across runs shows it.

## 2. Seat the panel

Emil Kowalski's skills install as `<name>` from `emilkowalski/skills` or as `emil-<name>` from Ai for UI. A seat that names one (`ui-review`, `find-animation-opportunities`, `review-animations`) uses whichever is installed.

| Seat | When | How |
|---|---|---|
| correctness | always | `code-review` (Skill) in this session, with `high <PR number>`, or `high` for a local diff. Always pass the level: without one, the skill uses the last level that the user typed. Never pass `--fix` or `--comment`. Do not call `ReportFindings`, even when its instructions say so. Write its findings to `$RUN/code-review.json`. No built-in review skill → a read-only subagent that reviews correctness and security only. |
| complexity | `ponytail-review` is installed | Lens: over-engineering only. |
| react | the diff changes a `.tsx` or `.jsx` file or a `use*.ts` hook, and `react-taste` is installed | Lens: the code the diff adds or changes, against every rule. `high` when the quoted lines lose user data, `medium` when they show another real bug (a stale value, a double fetch, a race), else `minor`. |
| ui | the diff changes web or React Native UI (components, styles, templates), and `ui-review` is installed | Lens. Skip ui and motion for game engines, canvas, shaders and other non-DOM UI, where their rules misfire. |
| motion | the same UI diffs, and `find-animation-opportunities` and `review-animations` are installed | Two lenses: `motion` with `review-animations`, and `opportunities` with `find-animation-opportunities`. Each proposal is a `minor` finding. |
| flake | the diff adds or changes a test file (`*.test.*`, `*.spec.*`, `__tests__/`, `test_*.py`, `*_test.go`, `*Test.kt`, `*Tests.swift`) | Subagent with [`references/flake-brief.md`](flake-brief.md). |
| other models | the change is wide, or there is a question | One seat per pick of the resolver, named after its `provider`. Bash with `run_in_background: true`, below. |

A seat whose skill is missing is skipped, and the arena goes on without it. Section 5 reports it.

**Lenses.** Complexity, react, ui and the two motion skills are lenses on the same diff. Keep the lenses whose "When" is true, then:

```
Is the change wide (more than 400 changed lines or 10 files, or the caller says so)?
├── No  → one subagent for all the lenses, in the order of the table.
└── Yes → one subagent per lens.
```

The prompt for one subagent with several lenses adds: "Take the lenses one at a time. Read the skill whole, review the whole diff against every rule of that skill and only that skill, and write `$RUN/<lens>.json` before you start the next lens. Do not write a finding again that an earlier lens wrote." It replies with the count per lens. Each lens keeps its own name in the seat overrides, `Source`, `Ran` and `Skipped`. Why: each subagent loads the diff again. On a 375-line diff with 28 seeded problems, one subagent found all of them, as five did, for half the tokens. Wide diffs are not tested.

**Subagent seats.** Give each one a self-contained prompt: the repo path, the target and its diff command, the scoped files, the path of that skill's `SKILL.md` with an order to read it whole, the question when there is one, and its output file. Naming a skill does not load it into a fresh agent. Each seat is read-only: it never edits, commits, posts or spawns agents. It replies with one line: `<seat>: N findings`.

**Other models.** Different models find different real bugs. The `providers` skill decides which ones run. Its script is next to this skill's folder:

```sh
bun --no-env-file --config=/dev/null "<skills dir>/providers/scripts/providers.ts" select --role reviewer --count 2 --session-family <the family of the model you are> --json
```

- `-<provider>` in the arguments adds `--exclude <provider>`. `+<provider>` for a seat that is not in the picks is one more call with `--runner <provider>`.
- The caller named an exclusive runner → every call takes `--runner <it>`, and `+<seat>` for another runner is refused.
- Run every pick in `selected`, and only those. Put each `excluded` entry that is not `outranked`, `not-named` or `explicit-only` in the `Skipped` line with its reason. A pick from this session's own family is still worth a seat: say so in one line.
- Exit 3 → no outside seat, with the reasons. Exit 2 → show the error and go on without the seat.
- No script or no `bun` → skip the seat, and give the fix: `npx skills add glpecile/skills --skill providers`, and Bun from https://bun.sh.

Make the folder `$RUN/outside`, because each `.json` directly in `$RUN` is a findings file. Save the output of the select there as `picks.json`, with another name for each extra call. Each pick has the exact read-only `command` for its CLI. Run it as it is:

1. **Checkout.** For a PR, check the head out: `git fetch origin +pull/<n>/head:arena-<n> && git worktree add "$RUN/wt" arena-<n>`. For a local diff, use the repo.
2. **Diff.** For a PR: `git diff origin/<baseRefName>...HEAD > "$RUN/outside/target.diff"` in that checkout. For a local diff: `git diff <comparison base> -- <scoped files> > "$RUN/outside/target.diff"`, then add each scoped untracked file with `git diff --no-index /dev/null <file> >> "$RUN/outside/target.diff"`. A question with no diff skips this step.
3. **Prompt.** One file for every pick, `$RUN/outside/prompt.md`: "Read-only review. Do not edit any file. The diff is in `<absolute $RUN>/outside/target.diff`, and the code is in the current folder. <the question, or: Report correctness bugs only>. For each finding give file, line, the quoted code and why it breaks."
4. **Run.** For pick `<i>`, with absolute paths:

   ```sh
   cd <checkout> && PROMPT_FILE="$RUN/outside/prompt.md" OUT_FILE="$RUN/outside/<provider>-<i>.md" bash -c "$(jq -r '.selected[<i>].command' "$RUN/outside/picks.json")"
   ```

Turn each answer into `$RUN/<provider>-<i>.json` yourself, quote by quote. When every outside seat and every verifier is done, remove `$RUN/wt` and the `arena-<n>` branch if this run created them. Remove temporary files and directories these seats created, including those outside `$RUN`. Keep findings and evidence for the caller. If a tool created a stash, verify ownership and drop it only if its contents are preserved or disposable. Leave unrelated or uncertain stashes alone.

**Dispatch.** Send every subagent seat in one message with `run_in_background: true`, and start the commands of the other-model seats. Then run the in-session seats here while they work: correctness, and each caller seat that must run in session. Why: a subagent has no `Agent` tool, so a review skill that dispatches its own agents falls back to one inline pass in a subagent, with no warning.

## 3. Check every finding

Wait for every seat. A seat that wrote no file after its agent stopped is a dropout.

**Settled first.** Before you verify, drop a finding as `dropped: settled` when a row of this target has its `file`, a `line` within 3, an outcome `pushed-back`, `deferred`, `rejected` or `dropped: …`, and those lines did not change since that row's head. For a PR, read the file's patch in `gh api repos/O/R/compare/<row head>...<head> --jq '.files[] | select(.filename == "<file>") | .patch'`. For a local diff, `git diff <row head> -- <file>`. Find the rows:

```sh
jq -sc --arg repo O/R --arg key <PR number or branch> --arg file <file> --argjson line <line> 'map(select(.repo == $repo and ((.pr // .branch) | tostring) == $key and .file == $file and (.outcome == "pushed-back" or .outcome == "deferred" or .outcome == "rejected" or (.outcome | startswith("dropped"))) and (((.line | tonumber? // -99) - $line) as $d | $d <= 3 and $d >= -3)))' "$LOG"
```

Why: the user or the author already answered it, and asking again costs a fix check or a round.

**Verify.** Dispatch one fresh verifier for all the remaining findings, with [`references/verify-brief.md`](verify-brief.md). Keep only `REAL` findings, at `severity_final`. `FALSE_POSITIVE` → `dropped: <reason>`. `UNCERTAIN` → `dropped: uncertain, <settle>`. Why: this session ran the correctness seat, so it is anchored on its findings. A fresh agent reads the code with no stake in them.

Flake findings: accept a run count only with the failure output. A flake seen in 1 to 4 of 5 runs is `high`. A test that fails 5 of 5 is broken, not flaky: `important`. A static pattern with no failed run is `minor`, and only when the quoted line shows it.

## 4. Merge

Run these on the `REAL` findings, in order:

- **Head.** For a PR, read `headRefOid` again. If it moved, diff `old...new`, drop what the push fixed, and move the rest to the new head.
- **Still true.** Open each file at head and confirm the line says what the finding claims.
- **New diff only.** With a base, keep a finding only when its line is in the `base...head` diff. A `critical` on older code stays. Why: a new finding on code the last round passed restarts the loop for nothing. After a rebase `base` is not in the history: no base.
- **Past rejections.** A finding whose `rule` has `rejected` or `pushed-back` rows on other targets: read their notes and derive the finding again against each one at head. Keep it only when no note holds. Why: the author already gave that answer on another PR.
- **Same point.** Two or more seats within 3 lines that make the same point → one row, at the highest tier, with each seat in `Source` joined by `+`. Why: two seats that find it on their own make it more likely true, and one row costs less than two.
- **Conflicts.** Correctness beats complexity: keep a guard that the correctness seat asked for. A seat the caller marks as the team's rules beats a personal taste seat (react): drop the taste finding and tell the user the conflict in one line.
- **Every copy.** Grep the head for the pattern of each survivor. Put every copy in that row as `also: path:line, path:line`. Why: a copy found next round costs one more round.
- **Ties go to dropping.**

## 5. Score

The score of a round is the number of `REAL` rows after section 4, plus the failing checks the caller ran (tests, lint, type checks, `git diff --check`). Lower is better. The caller decides what is done: it can ship with open medium and minor rows.

A round climbs only when its score is lower than the round before. A round that is not lower is a plateau: the fixes add findings as fast as they close them. The caller sets what a plateau and the round cap do (stop, ask the user or revert). Arena reports, the caller decides.

End in chat with one line (`arena <skill> round <r>: score <s>`, and the last score when the caller gave it), then the seats, then the table, in English.

The seats are two lines, on every round, even with no findings. Each seat of section 2 and each caller seat is on exactly one of them. `Ran` gives the skill the seat loaded, or the model or brief when it loads none. `Skipped` gives the reason, dropouts included:

```
Ran: correctness (code-review), complexity (ponytail-review), <provider> (<model>)
Skipped: react (no React in the diff), ui and motion (no UI in the diff), flake (no tests changed), <provider> (4% quota left, under the 10% minimum)
```

Why: a clean score from two seats is weaker than one from six, and only this shows which one it is.

In the table, kept rows come first, by tier, then dropped rows:

| # | Tier | Where | Source | Finding | Result |
|---|---|---|---|---|---|
| 1 | medium | `src/a/Form.tsx:42` | code-review + react | Name says list, holds one item | REAL |
| 2 | minor | `src/a/useA.ts:10` | react | `useEffect` derives state | dropped: settled |

With no findings, write `No findings.` in place of the table. The caller turns `REAL` into its own outcome (`posted`, `fixed`, `deferred`, `pushed-back`) and logs each row.

## 6. Log

One JSON line per table row, appended by the caller after it sets the outcome:

```sh
LOG=${XDG_STATE_HOME:-$HOME/.local/state}/glpstack/hillclimb.jsonl; mkdir -p "${LOG%/*}"
jq -nc --arg skill <skill> --arg repo O/R --argjson pr <n or null> --arg branch "<branch>" --arg round "<round>" --arg head <head> --arg source "<source>" --arg tier <tier> --arg rule <rule> --arg outcome "<outcome>" --arg note "<note>" --arg file "<file>" --arg line "<line>" '{ts: (now | todate), $skill, $repo, $pr, $branch, $round, $head, $source, $tier, $rule, $outcome, $note, $file, $line}' >> "$LOG"
```

- `rule` is a short kebab name for the pattern, not the instance: `useeffect-derives-state`, not `form-line-42`. List the names in use first (`jq -r .rule "$LOG" | sort -u`) and reuse the name of the same pattern. Why: section 1 counts by name, and two names for one pattern hide its count.
- `source` is the `Source` cell, unless the caller sets its own.
- `outcome` is `posted`, `fixed`, `rejected` (the author's reason held), `pushed-back` (the user kept the code), `deferred` (real, and left for later), `reverted`, `repeat`, `declined`, `clean` or `dropped: <reason>`. A round with no rows logs one row with `rule` `clean-pass` and `outcome` `clean`, so the next round finds its head.
- `note` is empty, except on `rejected`, `pushed-back` and `deferred`: the reason in 120 characters or fewer.
- A caller can add fields of its own. It never renames these.

## Question mode

With a question (blast-radius step 6, for example), every seat answers that question about the target, in the same findings format, and the other-model seats run. Sections 3 and 4 run as written. Report the merged answer in the caller's format, with the table under it. Log nothing: a question has no outcome to climb.

## Red flags

| Thought | Fact |
|---|---|
| "The seats agree, so skip the verifiers" | Agreement is a reason to merge, not proof. Section 3 runs on every finding. |
| "Run code-review in a subagent to save context" | It needs the `Agent` tool. Run it in this session. |
| "A finding is real, so I fix it now" | Arena reports. The caller fixes, posts or asks. |
| "The log says this rule is noise, I edit the skill" | Propose the edit. The user decides. |
| "The round found as many as the last one, run another" | That is a plateau. Report it, and the caller's rule decides. |
