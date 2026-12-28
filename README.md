# Skills

Agent skills for coding agents.

They come from my day-to-day work with Claude Code, Cursor, Codex and OpenCode. Each skill is a workflow I kept repeating by hand: it gives the agent a process to follow and the checks to run before it says it is done.

## Skills

- [**arena**](./skills/arena/SKILL.md): Reviews a diff or PR with a **panel of reviewers** in parallel: correctness, complexity, React, UI, motion, a **flake** check that runs changed tests 5 times, and **other vendors' models** (Codex and Antigravity's Gemini) on a wide change, picked by the **providers** skill. **Fresh agents** check each finding against the code, the survivors merge into **one table** with one **score** and the **skills that ran**, and a shared **hill-climb log** drops findings already settled and proposes an edit for a rule that keeps losing. Other skills call it (yeet, blast-radius) and add their own seats. Turn seats on or off in the call (`/arena 123 -codex`). It never edits or posts. The seats on other models need the `providers` skill and Bun. Without them the arena runs the other seats.
- [**bento-taste**](./skills/bento-taste/SKILL.md): Styles web pages and components as soft color **bento tiles** that match their peers' height. Colors come only from **CSS variables**, with light and dark themes. It draws **no decorative lines**, and gives every interactive element a small **playful microinteraction**, with no zoom, shake or tilt. Ends with a review checklist.
- [**delegate**](./skills/delegate/SKILL.md): Plans at session level, hands implementation to **cheaper model subagents**, and verifies each task with a **runnable acceptance check** in a goal loop. Each task prompt carries **STOP conditions** and asks for a **fixed report**, so a wrong plan comes back as a STOP, not a workaround. Handoff and review rules adapted from [improve](https://github.com/shadcn/improve).
- [**figma-self-review**](./skills/figma-self-review/SKILL.md): Checks UI you already built against its **Figma frame**. A **script** checks counts, widths and truncation, a **pixel diff** finds the hot regions, and the agent reads only **cropped regions** and traces each one to an **exact property**. It fixes the difference and repeats for up to 3 rounds. Figma reads are **cached** on disk for the next run, and a **cleanup** step reverts mock state and keeps captures out of git. Needs the Figma MCP, ImageMagick 7, and agent-browser 0.38+ or another headless browser.
- [**find-haptic-opportunities**](./skills/find-haptic-opportunities/SKILL.md): Audits a mobile app for **missing haptics**. It runs each candidate through **meaning, frequency, ownership, timing and comfort gates**, then proposes **exact recipes** that reuse the app's existing haptic vocabulary, with **rejected candidates** and a verification checklist. Read-only.
- [**ketchup**](./skills/ketchup/SKILL.md): Catches you up on an existing chat. Say "ketchup", "back online" or "what's next here?". It **checks the live state** of every PR, Jira ticket, Notion page and board the chat touched, and whether the work is **still needed**. It **fixes what broke** when the fix needs no human, and updates the boards the chat already keeps. Then it gives a short report: who is blocking what, the decisions that need you with a pick and a risk, and the **next action**. When the work is merged or nobody needs it, one "go" **closes it out**. To add the steps of your own workplace to that, write a skill named `mop`, and ketchup runs it. Say "prompt" to copy the next task for another chat. Say "ketchup visual" to get a local page with the **before and after** of each change, marks on what changed, and a short video. Ideas from `catch-up` in [tstack](https://github.com/t3dotgg/tstack) and `ketchup` in [pstack](https://github.com/cursor/plugins/tree/main/pstack).
- [**providers**](./skills/providers/SKILL.md): Picks which **AI CLI and model** runs a task, and says why. It checks the install, login, models and quota of Codex, Antigravity, Claude Code, OpenCode and qwarm **without sending a prompt**, then ranks them by role (manager, reviewer, verifier), **model family**, your preference and quota left. Each pick comes with the **exact command** to run it. A runner you name is **exclusive**: it never falls back to another. Works with no setup, and `~/.config/providers.toml` overlays the defaults, with a JSON Schema for the editor. Arena and yeet use it. Needs Bun.
- [**react-taste**](./skills/react-taste/SKILL.md): My **DOs and DON'Ts** for React. Decision trees for **effects**, **where state lives**, **async state** with `useTransition`, **Suspense** loading states, component APIs, **destructive actions** behind a dialog and **memoization** under React Compiler.
- [**scrub**](./skills/scrub/SKILL.md): Steps through a **screen recording** frame by frame. It finds the moment with **scene-change times** and overview sheets, extracts **every real frame** of a variable-frame-rate recording, and reports each **jump, flash or overlap** with its time range. It never calls an odd frame "normal", and a fix counts only after a **new recording** of the same window is clean. Needs `ffmpeg`.
- [**shu-font-perf**](./skills/shu-font-perf/SKILL.md): Shrinks a site's **web fonts** without changing how any page looks. It cuts each font to the **characters, axes and features in use**, splits it into a small **preloaded core** and an extended file behind **`unicode-range`**, and proves it with before/after **pixel diffs**. The font work is a script you run by hand, outside the build. Needs `uv` and a headless browser. Adapted from [Shu Ding's prompt](https://x.com/shuding/status/2115855028737200211).
- [**shush**](./skills/shush/SKILL.md): Deletes code comments that **narrate** or **justify**. A **decision tree** keeps only license headers, tool directives, contracts, TODO ticket keys, labels for opaque values and settings headers. It edits comments only: each deleted reason that guarded code becomes a **RESHAPE** line for the commit message and the PR body, with the check or rename that would make the code say it. A deleted reason that guarded security, data loss or a hard limit is a **BLOCKING** RESHAPE: the caller adds the check before it ships. Rules adapted from Comment Sicko in [pstack](https://github.com/playcsgo/pstack_plugins) and no-prose in [Cursor pstack](https://github.com/cursor/plugins/tree/main/pstack).
- [**yeet**](./skills/yeet/SKILL.md): Runs an **arena** with the harness's built-in **code review** for correctness and `ponytail-review` for **complexity**, fixes every **major** finding and failing check, defers minor ones that are not cheap to fix, or runs a **hill climb** on a metric you name ("yeet and score the bundle size"), **proves each change** with observed evidence, then **commits, pushes**, **creates a PR** if none exists and **squash-merges** it. Needs arena, shush, Git and `gh`. Full reviews require subagents. In full mode the other review skills are **optional**, so yeet skips a missing one and says so. On UI diffs it also runs Emil Kowalski's skills, under their plain or `emil-` names: the **motion chain** (`find-animation-opportunities` → `animate` → `review-animations`). On React diffs it also runs **`react-taste`**, and on UI diffs Emil's **`break-ui`** with worst-case data, when installed. In light and full it runs **`shush`** on comments before the reviews. After the merge it **cleans up** the background processes it started, the checkout, the worktree and its scratchpad. Say **`yeet send`** with a task to have the agent finish it, then hand the yeet to a **headless session on another model family** (Codex, Gemini or Claude), picked by the **providers** skill. When no other family is eligible, its own family runs it.

## Flow QA

In every mode the session running yeet exercises changed behavior before fixes and checks the final diff before publishing. It verifies the main task, relevant failure and recovery paths, and affected callers. Yeet publishes only after every required flow passes. Changes without executable behavior get a direct check instead. Arena stays read-only.

## Goal loop

Yeet loops until the original request works and is merged. It has no attempt limit. When a fix fails, it changes the approach, or removes code that the request does not need. It fixes failed CI jobs and merge conflicts too. It asks you only for what a person must give, such as access, an approval or a product decision.

## Yolo

`yeet yolo` keeps flow QA, tests, lint, type checks and fixes in the current thread. It hands off remaining work only when usage is running low or you explicitly ask for `yeet yolo send`. It fixes what is broken, then ships when CI passes. No review runs, and the PR body says so.

## Light reviews

Use `arena light 123` for a read-only review in one session. Use `yeet light` to review and ship, or `yeet light send claude` to hand it off. Omit the runner to allow automatic selection. `yeet send with qwarm` uses only qwarm for the handoff, including follow-ups. Switching runners requires explicit approval.

Light and full always run `shush`. Light runs the relevant checks in sequence. User-facing changes require UI review, motion discovery and review, and `break-ui`. Accepted motion work requires `animate`. Tests, runtime proof and merge requirements stay in place.

## When a review is done

Light and full use the exit rule of [NASA-STD-8739.9](https://ntrs.nasa.gov/api/citations/20180004877/downloads/20180004877.pdf), the NASA standard for software inspections. Every major defect (critical, important, high or a failing check) needs a verified fix. Medium and minor findings get a fix when it is cheap, and otherwise become follow-ups.

The standard asks each project to set its own trigger for another review. Yeet's trigger: the round fixed one high or worse finding, three medium, six minor, or a mix worth six points (medium counts twice). Substantial changes to the design or a shared contract also trigger one. From round two on, yeet fixes only majors.

## Install

```bash
npx skills add glpecile/skills
```

Or a single skill:

```bash
npx skills add glpecile/skills --skill figma-self-review
```

A single skill does not bring the skills it calls. For yeet and arena with reviewers on other models, which need [Bun](https://bun.sh):

```bash
npx skills add glpecile/skills --skill yeet arena shush providers
```

Without `providers` or Bun, arena skips the seats on other models, and `yeet send` stops. Everything else works.

## Personal setup

How I install these on my own machines, alongside third-party skills: [PERSONAL_SETUP.md](./PERSONAL_SETUP.md).

## License

[MIT](./LICENSE)
