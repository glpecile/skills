---
name: yeet
description: Review and ship scoped changes. Use when the user says "yeet" or asks to review and ship.
---

For every request outside an explicitly enabled disposable CLI trial, follow
[the existing workflow](references/legacy.md). This includes light, full,
send, named scores and any named runner.

For a same-thread `yeet yolo` trial with YEET_TRIAL=1, run `yeet yolo`
in the fixture. The CLI owns checks, scoped commits and simulated publishing.
On `fix`, inspect the affected code, make the smallest scoped fix and run
the same command again. Preserve unrelated work. On `confirmed`, report
the proof, gaps, simulated merge, retained work and that no review ran.
Stop and report any other result or error. Never delegate or publish manually.
