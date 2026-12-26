# Named score

A hill climb on a metric the user names, such as "score the bundle size" or
"hillclimb the test runtime". Measure first, fix second. Make one change, measure
again, and keep it only when the metric improves and every gate check still
passes. Otherwise revert it in full.

Before step 2 of yeet, write down:

- The command that prints the metric as a number, and whether higher or lower
  is better. If no command prints it, ask for one. Do not estimate it.
- The stop rule: a target plus a minimum number of attempts, so a lucky early
  win cannot end the run, for example "20% under baseline and at least 5
  attempts". Use the user's numbers when given, otherwise propose them.

Then freeze the command. Changing how you measure halfway resets the baseline.
Record the baseline with a green run of the gate checks: tests, lint, type
checks and flow QA. Keep candidate changes inside the shipping scope unless
the user widens it.

Start the climb after the exit standard is met:

- One hypothesis per step, with its mechanism ("lazy-load the chart library
  because it is in the entry chunk"), not "try memoizing something".
- For a noisy metric (timing, memory, a nondeterministic build), run each side
  at least five times, alternating before and after, and use the median. Keep a
  change only when it beats the current best by more than the run-to-run spread.
- Before you trust a gain, rule out that the number measured something else:
  errors, cached or skipped work, or code that never ran.
- Correctness and simplicity outrank the number: revert a gain that breaks
  behavior, and keep a simplification that holds it.
- Log every attempt in a scratchpad `climb.tsv`: hypothesis, change, before,
  after, delta, verdict. Read it before each attempt so you do not retry a
  failed idea. On a stall of three rejects in a row, try a different category
  of change before you call the hill climbed. Stop at the stop rule, or when
  only marginal ideas remain. Never relax the stop rule to meet it.

Each kept change is new code. After the climb, run one more review round in the
selected mode on the final diff, or Flow QA in yolo mode, and meet the exit
standard again.

Add one line to the PR body with the metric from baseline to final. In the final
response give the target, the percent change, the attempts kept and reverted,
the `climb.tsv` path, and the next idea you would try.
