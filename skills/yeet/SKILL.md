---
name: yeet
description: Review and ship scoped changes. Use when the user says "yeet" or asks to review and ship.
---

# Yeet

The `yeet` CLI ships the current branch. It runs the checks and your QA, commits, pushes, opens the PR, waits for CI, merges and cleans up. It stops when it needs your judgment. If `command -v yeet` finds nothing, follow [the manual workflow](references/manual.md) instead.

Look at `git status`, the diff and the repository's instructions. If the user names a PR, check out its branch first. For a bug, see it fail before the fix, and leave a test that fails without the fix when the repository has tests.

Then run the user's own words: `yeet`, `yeet light` or `yeet yolo`, each with an optional `send` or `send with <runner>`. Start with everything you know:

```sh
yeet yolo - <<'E'
{"scope":["src/reader.ts"],"leave":["notes.md"],
 "title":"fix(reader): keep the page on reopen","body":"The problem in the user's words. The fix in a sentence.",
 "qa":[{"flow":"reopen on page 42","run":"bun src/reader.ts 42","expect":"42"},
       {"flow":"before the first page","run":"bun src/reader.ts 0","expect":"1"}]}
E
```

- `scope` is what ships. `leave` is every other changed file. If one file mixes both, commit your hunks yourself and put the file in `leave`.
- `title` and `body` follow the repository's style. Yeet adds the proof line.
- `qa` exercises the request through its real entry point: the main path, and a failure or boundary case. Take `expect` from the request, not from the code. It matches whole output lines. For something only you can look at, use `{"flow","saw"}` when it asks. Use `noQa` with a reason when nothing executes.
- It can take minutes. Use your longest timeout or a background task. A rerun is always safe.

Then act on `next` and run it again until `done`:

- `plan`, `review`, `qa`: give what it names.
- `fix`: find the root cause, make the smallest scoped fix, and reply with `{"commit":"fix(reader): start at page 1"}`. Never weaken a test or a lint rule to pass.
- `wait`: run it again.
- `ask`: ask the user for that one thing.

Do not commit, push or merge this branch by hand, except where it tells you to.

**Send.** Finish the task first. Add `brief`: the request, what changed and why, dead ends, what to leave alone. Run it in the background and end your turn. A named runner is exclusive. Never add or switch runners without the user's yes. If a usage warning shows that you run low during a yolo, tell the user and hand off with `yeet yolo send` and `"exclude":["<your provider>"]`.

**Metric.** For "yeet and score X", also follow [named score](references/named-score.md).

On `done` the state is verified, so your next message is the final report. Give the PR and merge state, the QA and checks, what you fixed, follow-ups, notes, and what stays in the checkout. For yolo, say that no review ran. A queued merge is not merged. Before that, stop processes and delete temporary files that you made.
