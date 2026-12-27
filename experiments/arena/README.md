# Arena experiments: handoff

Goal: make `yeet` and `yeet send` use fewer tokens and still find the same problems. Arena is the main cost of a full yeet, so all the experiments are about arena. They ran on 2026-12-26 and 2026-12-27 with Claude Opus 5.6 agents.

## Results

| Experiment | Before | After | Problems found | Tokens | Shipped |
|---|---|---|---|---|---|
| [Verifiers](./verifiers) | One verifier per findings file | One verifier for all files, up to 20 findings | Same: 25 of 25 verdicts correct | 667k → 251k | Yes, `47c085b` |
| [Lens seats](./seats) | Five reviewers, one per skill | One reviewer that takes the five skills in turn | Same: 28 of 28 seeded problems | 470k → 232k | Yes, for diffs that are not wide |
| [Correctness seat](./correctness) | `code-review` with the last level that the user typed | `code-review high` | Real major bugs in 9 runs: `high` 104, `medium` 81 | `high` 461k, `medium` 339k per run | Yes, `0023892`. It replaces `medium` from `2b2a062` |

Tokens are weighted: input 1, output 5, cache read 0.1, cache write 1.25.

### Verifiers

A verifier decides if a finding is real, and grades it. The test has findings with a known truth: real bugs that were seeded, and false claims that look plausible.

| Setup | 19 `providers` findings | 6 findings in a private React app | Tokens for all 25 |
|---|---|---|---|
| One Opus per file | 19/19 | 6/6 | 667k |
| One Opus for all | 19/19, 19/19 in a second run | 6/6 | 251k |
| One Sonnet 5.6 for all | 19/19, 19/19 in a second run | 6/6 | 268k |

Sonnet got each verdict right, but one run graded a `high` bug as `medium`. Yeet can ship with open `medium` findings, so that grade could let the bug through. The verifier stays on the session's model.

### Lens seats

The test is a small React feature with 28 seeded problems, 5 of them major, and 4 allowed patterns that look wrong. The reviewers also found 24 real problems that nobody seeded. Those are the harder measure.

| Setup | Run | Seeds | Other real problems | Majors in those | Findings | Tokens |
|---|---|---|---|---|---|---|
| Five reviewers | 1 | 28/28 | 23/24 | 4/5 | 68 | 490k |
| Five reviewers | 2 | 28/28 | 20/24 | 4/5 | 75 | 449k |
| Two reviewers: code, interface | 1 | 28/28 | 19/24 | 4/5 | 56 | 358k |
| Two reviewers: code, interface | 2 | 28/28 | 17/24 | 4/5 | 56 | 316k |
| One reviewer | 1 | 28/28 | 20/24 | 5/5 | 57 | 249k |
| One reviewer | 2 | 28/28 | 22/24 | 5/5 | 56 | 214k |

No setup flagged an allowed pattern. One reviewer also writes fewer duplicates, so the verifier has less to read. It is slower, because the skills run in turn and not at the same time.

### Correctness seat

Arena uses `high`. Two tests led to this. The first had too few bugs to separate `medium` from `high`, and arena used `medium` for one day.

#### Second test: `medium` against `high`

Three real diffs, three runs per cell. The reviewers could only read. One blind verifier per diff got all findings in one shuffled list with no level names, grouped the duplicates, and checked each claim against the code. The rule was set before the runs: `high` wins only with at least 10% more real major bugs in total, and at least as many on each diff.

| Diff | Added lines | Level | Real major bugs per run | Tokens per run | Time per run |
|---|---|---|---|---|---|
| `providers`, with 9 seeds | 1,893 | `medium` | 11, 10, 13 | 299k, 240k, 298k | 140s, 105s, 158s |
| | | `high` | 14, 14, 12 | 385k, 349k, 369k | 186s, 197s, 189s |
| [hachikuji](https://github.com/glpecile/hachikuji) `cf3c201`, Rust and zsh | 2,986 | `medium` | 14, 10, 14 | 337k, 165k, 330k | 238s, 154s, 236s |
| | | `high` | 16, 18, 19 | 467k, 464k, 388k | 347s, 376s, 317s |
| [shinobu](https://github.com/glpecile/shinobu) `126d9e5`, React Native | 1,253 | `medium` | 4, 2, 3 | 535k, 407k, 441k | 161s, 165s, 161s |
| | | `high` | 4, 3, 4 | 524k, 637k, 567k | 229s, 233s, 229s |
| Total | | `medium` | 81 | 3,051k | |
| | | `high` | 104 | 4,151k | |

`high` found 28% more real major bugs for 36% more tokens and 52% more time. A permutation test inside each diff gives p = 0.003. The verifiers marked no finding as false, so `high` did not add noise. The gain is largest on the largest diff.

#### First test: `low`, `medium` and `high`

The test uses the two diffs of the other experiments: the React feature (12 behavior bugs, 9 major) and `skills/providers` (9 bugs, 8 major). Each cell has two runs.

| Diff | Level | Major bugs | All bugs | Findings | Tokens | Time |
|---|---|---|---|---|---|---|
| React | `low` | 8/9, 9/9 | 10/12, 11/12 | 9, 10 | 84k, 69k | 38s, 38s |
| React | `medium` | 9/9, 9/9 | 11/12, 12/12 | 15, 19 | 133k, 105k | 100s, 97s |
| React | `high` | 9/9, 9/9 | 12/12, 12/12 | 19, 15 | 153k, 146k | 123s, 129s |
| `providers` | `low` | 8/8, 8/8 | 8/9, 8/9 | 8, 8 | 141k, 126k | 63s, 65s |
| `providers` | `medium` | 8/8, 8/8 | 8/9, 8/9 | 12, 15 | 241k, 241k | 268s, 172s |
| `providers` | `high` | 8/8, 8/8 | 8/9, 8/9 | 17, 13 | 280k, 290k | 238s, 224s |

`low` missed one major bug in one run: a click on a row of the quick switcher does nothing. It also reports about half of the findings that nobody seeded. `medium` was the cheapest level that missed no seeded major bug. No report has the minor bug that a percentage rounds up. The transcripts show that some sessions saw it, and `code-review` leaves minor findings out by default.

The reports on `providers` also have findings that nobody seeded. Each one was tested on the real code and the installed CLIs:

| Level | Real, not seeded | False |
|---|---|---|
| `low` | 0, 0 | 0, 0 |
| `medium` | 3, 5 | 1, 2 |
| `high` | 8, 4 | 1, 1 |

Both `high` runs found two real bugs that no `medium` run found: agy continued after its caller stopped, and a glob selected a disabled model. Both `medium` runs found one that no `high` run found: a model id with brackets was never selected. All of them are fixed now. The false ones: agy can edit in headless mode, and opencode does not pass `PROVIDERS_RUNNER` on.

A third `medium` run on the React diff, with the read-only `run.sh`, found 12/12 for 137k.

## What the results do not prove

- Each setup of the verifiers and the lens seats has one or two runs. A difference of 2 or 3 problems between setups is noise.
- The verdicts and the seeds are at the ceiling. They show that the cheap setup is not clearly worse. They cannot show a small loss.
- The React diff has 375 lines. Nobody tested one reviewer on a wide diff, so arena still uses one reviewer per lens above 400 lines or 10 files.
- The 24 other problems come from the same runs that they score. A problem that every run missed is not in the list.
- A usage limit stopped the seat runs, and some reviewers resumed later. The merged setups resumed more often, so their real cost can be a little lower than the table says.
- `high` found more unseeded real bugs than `medium` on `providers`: 12 against 8 in two runs each. The second test confirmed it. Nobody tested the unseeded findings on the React diff.
- In the second test, a verifier can call a real bug `major` too easily. The same verdict counts for both levels, so this changes the totals more than the difference.
- The second test has no small diff. On the 375-line React diff of the first test, both levels found all 9 seeded major bugs, and `high` used 25% more tokens.
- The correctness runs were separate sessions with an empty context. In arena the seat runs in the user's session, so it also pays to read that context.
- Nobody measured a complete yeet or a complete `yeet send` after the changes.

## Run them again

Verifiers:

```sh
python3 verifiers/setup.py /tmp/work/providers <private folder>/truth.json /tmp/run-a /tmp/run-b
# For each setup, start its verifiers with the brief in skills/arena/references/verify-brief.md
python3 verifiers/score.py <private folder>/truth.json /tmp/run-a /tmp/run-b
```

Lens seats:

```sh
cp -R seats/base /tmp/work/shelf      # commit it on main
cp -R seats/head/. /tmp/work/shelf    # commit it on feat/library
# Copy seats/seat-brief.md to /tmp/work/seat.md. Give each reviewer that file, an output folder and its lenses.
python3 seats/score.py five=/tmp/run-s1,/tmp/run-s2 one=/tmp/run-o1,/tmp/run-o2      # -v lists findings that match nothing
```

Correctness seat, with the two repos from above:

```sh
bash correctness/run.sh /tmp/work/shelf medium 1 /tmp/out      # also providers, low, high
python3 correctness/score.py /tmp/out                          # -v lists findings that match nothing
```

The repo folders must have the names `shelf` and `providers`. The score includes the cost.

Cost, for the verifiers and the lens seats: `python3 cost.py <setup>=<agent id>,<agent id>`. It reads the Claude Code transcripts.

## Traps

- **Leaks.** The first clone still had the correct code in its git history. Build a new repo with two commits, and keep the truth file away from the agents. `seats/truth.py` is in this repo, so tell the reviewers to read code only in the test repo, and check their transcripts.
- **Wrong labels.** Prove each seed and each false claim by running the code. Two old "false positives" were left out because their labels were arguable. One seed looked like a major and was a minor.
- **The scorer matches text.** It said that one run missed a major, but the finding was there in other words. Read each miss by hand before you believe it, then fix the pattern in `truth.py`.
- **It also matches too much.** `resetsAt: null` counted as the wrong-reset bug, and "Later" counted as "late". Read the hits too, not only the misses.
- **Headless reviews run real commands.** `--allowedTools` adds permissions and does not remove the ones that the user's settings give. In the first runs, a reviewer ran `qwarm --help`, and that command started a paid GPU server. It was stopped, and no session stayed open. Others called `codex` and `agy`. `run.sh` now uses `--permission-mode dontAsk` and allows only file reads and four git commands.
- **A limit looks like a result.** At the usage limit, `claude -p` exits 0 and writes the limit message as the review. 15 of 24 runs stopped that way. `run.sh` now fails and keeps no result file.
- **Quota.** 16 reviewers at the same time used up a 5-hour limit. Start four to six at a time. A stopped agent can resume with its context.
- **A fix in a finding can be wrong.** Four reviews proposed `--mode plan` for agy. In a test, that mode cut off the answer. Run the fix before you ship it.

## Next

1. **A wide diff.** Test one reviewer on more than 800 lines. If it finds the same problems, remove the wide branch in `panel.md`.
2. **A cheaper model for the lenses.** Verifiers check the findings, so a wrong finding costs little. A missed one is the risk to measure.
3. **A complete `yeet send`.** Compare its cost with the old runs: the sender must make three calls after the task.
4. **The complexity lens.** The installed `ponytail-review` is now a general review of bugs, risk and speed. Arena asks it for over-engineering only, so most of the skill is read for nothing.
