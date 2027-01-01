---
name: providers
description: Pick which AI CLI and model runs a task. Use when the user asks which AI providers are available, or another skill needs a runner on another model.
compatibility: Requires Bun. Reads codex, agy, claude, opencode and qwarm when they are installed.
---

# Providers

One CLI decides which model runs a task and says why. It reads installs, logins, model lists and quotas. It never sends a prompt and never starts a server.

Run it from this skill's folder. Skills that sit next to this one use `bun --no-env-file --config=/dev/null <their folder>/../providers/scripts/providers.ts`.

```sh
bun --no-env-file --config=/dev/null scripts/providers.ts list      # the configured models, roles and ranks. Runs no CLI
bun --no-env-file --config=/dev/null scripts/providers.ts doctor    # what works now: install, login, models, quota
bun --no-env-file --config=/dev/null scripts/providers.ts select --role reviewer --session-family anthropic --json
```

`--help` lists every option. Add `--json` when an agent reads the output.

## Select

- `--role`: a `manager` owns a whole review, fix, QA and shipping run. A `reviewer` reports findings. A `verifier` checks findings.
- `--session-family`: the family of the model you are, so another family comes first when both have the same weekly limit left: `anthropic` for Claude, `openai` for GPT, `google` for Gemini, `qwen` for Qwen. The CLI you run in does not tell you: agy also serves Claude.
- `--runner X`: the user named X. Nothing else is ever selected. Pass it on every call of that task, retries and optional seats included, and the pick's `command` passes it to child sessions as `PROVIDERS_RUNNER`.
- `--exhausted X`: you saw X hit its limit in this task. It is left out, and its reset time still counts for `retryAt`.
- `--count 2`: up to two picks, each from another family.

Use `selected` as it is. Each pick has `provider`, `cli`, `model`, `family`, `quota`, `reasons` and `command`. The model `default` means the CLI's own default.

## Run a pick

`command` is the exact bash for that CLI and model. A manager's command can edit, commit and push. A reviewer's or verifier's cannot edit. Write the prompt to a file, and put the files it names in the same folder. Then, from the repo and with absolute paths:

```sh
bun --no-env-file --config=/dev/null scripts/providers.ts select --role reviewer --json > "$RUN/picks.json"
cd <repo> && PROMPT_FILE="$RUN/prompt.md" OUT_FILE="$RUN/answer.md" bash -c "$(jq -r '.selected[0].command' "$RUN/picks.json")"
```

The answer is in `OUT_FILE`. `STOPPED: quota` in the output means that the CLI hit its limit. `providers` itself never runs the command.

After the run, `usage` reads its tokens and the limits that are left. Compare several runs to set `capacity`.

```sh
bun --no-env-file --config=/dev/null scripts/providers.ts usage --cli claude --model claude-opus-5-6 --out "$RUN/answer.md" --json
```

`input` leaves out `cached`, the tokens read from a cache. Codex reports only `total`. opencode and qwarm report none.

## Exit codes

| Exit | Meaning | Do |
|---|---|---|
| 0 | A pick | Run it. Tell the user the reasons in one line. |
| 2 | Bad arguments or config | Show the error. Do not pick by hand. |
| 3 | Nothing eligible | Show the reasons in `excluded`. `retryAt` is the earliest limit reset. With `--runner`, ask before you use another runner. |

An unknown quota is usable. It is not zero.

## Order

1. `--runner`, then what the config disables, keeps explicit-only or limits to other roles.
2. The capabilities that the role and `--require` ask for.
3. Installed, signed in, model offered, and quota at or over `min_quota`.
4. The role's `rank`.
5. The most weekly limit left, times the provider's `capacity`. An unknown week counts as half used.
6. A family other than the session's.
7. The most quota left in the tightest window, known before unknown. Then the name.

## Configure

The defaults in [`defaults.toml`](defaults.toml) work with no setup. `${XDG_CONFIG_HOME:-~/.config}/providers.toml` overlays them: tables merge, and lists and values replace. A mistake in the file is an error, and the defaults do not step in. Credentials stay in each CLI's own login.

```toml
#:schema https://raw.githubusercontent.com/glpecile/skills/main/skills/providers/providers.schema.json

[selection]
min_quota = 20

[roles.manager]
rank = ["claude", "codex"]        # best first, "provider" or "provider/model key"

[providers.agy]
enabled = false

[providers.claude]
capacity = 10                     # its week holds ten times the work of a provider with 1

[providers.work]                  # a second provider behind a CLI
cli = "opencode"
automatic = false                 # runs only with --runner work

[providers.work.models."github-copilot/claude-sonnet-5.6"]
family = "anthropic"
```

A new CLI needs code: its name in `CLIS` (`scripts/schema.ts`), its facts and probe in `scripts/probe.ts`, and its commands in `scripts/launch.ts`. No other skill changes. After a change to the schema, run `bun --no-env-file --config=/dev/null scripts/providers.ts schema > providers.schema.json`. Check with `bun test scripts`.
