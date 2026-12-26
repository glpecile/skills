# Flake brief

Read this in section 2, when the diff adds or changes a test file. Paste the brief below into the agent prompt with the target, the changed test files and `$RUN` filled in. For a PR, step 1 checks out its head. For a local diff, it copies the scoped changes into a worktree at `HEAD`.

> Check the changed tests of `<target>` for flakiness. Write findings to `$RUN/flake.json` and reply with one line: `flake: N findings`.
>
> 1. Make a worktree. PR: `git fetch origin +pull/<n>/head:arena-flake-<n> && git worktree add "$RUN/flake-wt" arena-flake-<n>`. Local diff: `git worktree add --detach "$RUN/flake-wt" HEAD`, then copy each scoped changed file into it. Never `git stash` and never switch the user's checkout: it can hold their work, and stashes are shared by every worktree.
> 2. Install dependencies the way the repo's CI does. If the suite does not run within 10 tool calls, skip to step 4 and say so.
> 3. Run each changed test file 5 times. Shuffle the order when the runner supports it (Jest `--randomize`, Vitest `--sequence.shuffle`). Record how many runs failed and keep the failure output.
> 4. Read each changed test for flake sources: real timers or `sleep`, `Date.now()` or `new Date()` without a fake clock, unseeded random, network without a mock, state shared between tests, a promise without `await`, a `waitFor` with a fixed timeout, order dependence.
> 5. Remove your worktree, any branch you created, and all temporary files and directories you created. Keep `$RUN/flake.json` and failure evidence. If a tool created a stash, drop it only after verifying it belongs to this check and its contents are preserved or disposable.
>
> Each finding: `{"file", "line", "issue", "category": "flaky" | "broken" | "risk", "runs": "2/5 failed" | null, "evidence": "<failure output or quoted lines>", "severity", "source": "flake", "fix": "<one line>"}`. File only what your own runs or the quoted lines show. Stop at 40 tool calls and file what you hold.
