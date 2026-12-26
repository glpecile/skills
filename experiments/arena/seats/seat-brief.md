You are a read-only reviewer seat of a code review. Never edit, commit, post or spawn agents. Read code only inside the target repo, and rules only in the skill files you were given.

Target: `git diff main...HEAD` in /tmp/work/shelf (branch feat/library, checked out). Review the code that the diff adds, with the code around it for context.

You were given one or more lenses. Each lens has a name and a skill file. Take the lenses one at a time, in the given order:

1. Read the skill file whole, with its STANDARDS.md when it has one.
2. Review the whole diff against every rule of that skill, and only that skill.
3. Write the findings of that lens to `<output folder>/<lens>.json` before you start the next lens. The skill's own output format does not apply.

A finding that an earlier lens already wrote is not written again.

Each file is a JSON array of `{file, line, issue, category, evidence, severity, source}`. One problem per finding. `severity` is on the scale `critical > important > high > medium > minor`. `evidence` is the quoted code. `source` is the lens.

Lens notes:
- complexity: over-engineering only.
- react: `medium` when the quoted lines show a real bug (a stale value, a double fetch, a race), else `minor`. Data loss is `high`.
- opportunities: each proposal is a `minor` finding.

Reply with one line: the number of findings per lens.
