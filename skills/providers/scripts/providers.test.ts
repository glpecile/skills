import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildConfig, configPath, loadConfig } from "./config.ts";
import { launchCommand } from "./launch.ts";
import { probe, runProcess, type Host, type RunResult } from "./probe.ts";
import { main } from "./providers.ts";
import { CLIS, schemaJson, type Cli, type Role } from "./schema.ts";

const dir = mkdtempSync(join(tmpdir(), "providers-"));
afterAll(() => rmSync(dir, { recursive: true }));
const defaults = readFileSync(join(import.meta.dir, "../defaults.toml"), "utf8");

const exited = (code: number, stdout: string, stderr = ""): RunResult => ({ state: "exited", code, stdout, stderr });
const ok = (stdout: string) => exited(0, stdout);
const failed = (stderr: string) => exited(1, "", stderr);
const lines = (...replies: unknown[]) => ok(replies.map((r) => JSON.stringify(r)).join("\n"));

const codexReplies = (used: number, weekly = 0) =>
  lines(
    { method: "remoteControl/status/changed", params: {} },
    { id: 4, result: { data: [{ id: "gpt-a" }, { id: "gpt-b" }] } },
    { id: 2, result: { account: { type: "chatgpt" }, requiresOpenaiAuth: true } },
    { id: 3, result: { rateLimits: { primary: { usedPercent: used, windowDurationMins: 300, resetsAt: 1_800_000_000 }, secondary: { usedPercent: weekly, windowDurationMins: 10_080, resetsAt: 1_800_500_000 } } } },
  );
const agyModels = ok("gemini-9-high\tGemini 9 (High)\ngemini-8-high\tGemini 8 (High)\nclaude-opus-9-high\tClaude Opus 9 (High)\n");
const claudeUsage = (session: number, week: number) =>
  ok(`Current session: ${session}% used · 3h 33m of 5h · resets Jan 9, 2027 at 9:30pm (UTC)\nCurrent week (all models): ${week}% used · resets Jan 10, 2027 at 12am (UTC)\nCurrent week (Fable): 99% used\n`);
const CLAUDE_USAGE = "claude -p /usage --safe-mode --no-session-persistence";
const agyUsage = (gemini: number, other = 1, weekly = 1) =>
  ok(
    JSON.stringify({
      command: {
        data: {
          groups: [
            { name: "Gemini Models", buckets: [{ remaining_fraction: gemini, reset_time: "2027-01-10T00:00:00Z" }, { remaining_fraction: weekly, window: "weekly" }] },
            { name: "Claude and GPT models", buckets: [{ remaining_fraction: other }] },
          ],
        },
      },
    }),
  );

type Fakes = Record<string, RunResult>;
const healthy: Fakes = {
  "codex app-server": codexReplies(40),
  "agy models": agyModels,
  "agy usage --json": agyUsage(0.5),
  "claude auth status": ok('{"loggedIn": true}'),
  "opencode models": ok("acme/glm-9\nacme/claude-opus-9\n"),
};

function host(fakes: Fakes = {}, { missing = [] as string[], server = null as string | null } = {}) {
  const calls: string[] = [];
  const replies: Record<string, RunResult> = { ...healthy, ...fakes };
  const fake: Host = {
    which: (command) => (missing.includes(command) ? null : `/bin/${command}`),
    run: async (argv) => {
      const command = argv.join(" ");
      calls.push(command);
      return replies[command] ?? { state: "failed", reason: `unexpected command ${command}` };
    },
    get: async (url) => {
      calls.push(url);
      return server === null ? { state: "unreachable" } : { state: "ok", text: server };
    },
  };
  return { fake, calls };
}

let files = 0;
function toml(text: string): string {
  const path = join(dir, `${files++}.toml`);
  writeFileSync(path, text);
  return path;
}

interface Run {
  config?: string;
  env?: Record<string, string>;
  on?: ReturnType<typeof host>;
}
async function run(args: string, { config, env = {}, on = host() }: Run = {}) {
  const argv = [...args.split(" "), "--json", ...(config === undefined ? [] : ["--config", toml(config)])];
  const { code, stdout } = await main(argv, { HOME: dir, ...env }, on.fake);
  const data = JSON.parse(stdout);
  const names = (list: { provider: string; model: string }[] | undefined) => (list ?? []).map((p) => `${p.provider}/${p.model}`);
  const codes: Record<string, string> = Object.fromEntries((data.excluded ?? []).map((e: { provider: string; model: string; code: string }) => [`${e.provider}/${e.model}`, e.code]));
  return { code, data, picks: names(data.selected), codes, error: String(data.error ?? "") };
}

describe("config", () => {
  test("without a file the public defaults apply", async () => {
    const { code, data } = await run("list");
    expect(code).toBe(0);
    expect(data.config).toBeNull();
    expect(data.selection).toEqual({ minQuota: 10, familyDiversity: "prefer" });
    expect(data.models.map((m: { provider: string }) => m.provider)).toEqual(["codex", "agy", "agy", "claude", "qwarm"]);
  });

  test("the path follows XDG_CONFIG_HOME when it is absolute", () => {
    expect(configPath({ HOME: "/h" })).toBe("/h/.config/providers.toml");
    expect(configPath({ HOME: "/h", XDG_CONFIG_HOME: "/x" })).toBe("/x/providers.toml");
    expect(configPath({ HOME: "/h", XDG_CONFIG_HOME: "x" })).toBe("/h/.config/providers.toml");
  });

  test("a broken link or a missing --config file is an error, not the defaults", () => {
    const link = join(dir, "broken.toml");
    symlinkSync(join(dir, "gone.toml"), link);
    expect(() => loadConfig(link)).toThrow("cannot read it");
    expect(() => loadConfig(join(dir, "gone.toml"), true)).toThrow("cannot read it");
    expect(loadConfig(join(dir, "gone.toml")).path).toBeNull();
  });

  test.each([
    ["broken TOML", "a = ", "Parse error"],
    ["an unknown field", "[providers.codex]\nenabeld = true", "providers.codex.enabeld: unknown field"],
    ["an unknown role", "[roles.boss]", "roles.boss: unknown field"],
    ["a wrong type", "[selection]\nmin_quota = '10'", "selection.min_quota: expected a number"],
    ["a number out of range", "[selection]\nmin_quota = 101", "from 0 to 100"],
    ["an unknown CLI", "[providers.x]\ncli = 'foo'", "providers.x.cli: expected one of"],
    ["an unknown capability", "[roles.manager]\nrequires = ['magic']", "roles.manager.requires[0]"],
    ["a provider without a CLI", "[providers.x.models.y]\nfamily = 'z'", "providers.x.cli: required"],
    ["a provider without models", "[providers.x]\ncli = 'codex'", "needs at least one model"],
    ["a model without a family", "[providers.codex.models.gpt-b]", 'models."gpt-b".family: required'],
    ["a bad provider name", "[providers.'a/b']\ncli = 'codex'", "the name must match"],
    ["a rank for an unknown model", "[roles.manager]\nrank = ['codex/nope']", '"codex/nope" is not a configured provider'],
  ])("rejects %s", async (_name, config, message) => {
    const { code, error } = await run("select --role manager", { config });
    expect(code).toBe(2);
    expect(error).toContain(message);
  });

  test("the JSON Schema file matches the implementation", () => {
    expect(readFileSync(join(import.meta.dir, "../providers.schema.json"), "utf8")).toBe(schemaJson());
  });
});

describe("select", () => {
  test("with the same weekly limit left, prefers another family, then the most quota left", async () => {
    expect((await run("select --role reviewer --session-family anthropic")).picks).toEqual(["codex/default"]);
    expect((await run("select --role reviewer --session-family openai")).picks).toEqual(["agy/gemini-9-high"]);
    expect((await run("select --role reviewer --session-family anthropic --exclude-family openai")).picks).toEqual(["agy/gemini-9-high"]);
  });

  test("more weekly limit left comes before another family, and after the rank", async () => {
    const on = (codex: number, agy: number, claude: RunResult) =>
      host({ "codex app-server": codexReplies(0, codex), "agy usage --json": agyUsage(1, 1, agy), [CLAUDE_USAGE]: claude });
    const pick = async (at: ReturnType<typeof host>, config?: string) => (await run("select --role manager --session-family anthropic", { on: at, config })).picks;
    expect(await pick(on(73, 0.3, claudeUsage(50, 9)))).toEqual(["claude/default"]);
    expect(await pick(on(5, 0.3, claudeUsage(0, 9)))).toEqual(["codex/default"]);
    expect(await pick(on(9, 0.3, claudeUsage(0, 9)))).toEqual(["codex/default"]);
    expect(await pick(on(73, 0.3, failed("offline")))).toEqual(["claude/default"]);
    expect(await pick(on(40, 0.3, failed("offline")))).toEqual(["codex/default"]);
    expect(await pick(on(73, 0.3, claudeUsage(0, 9)), "[roles.manager]\nrank = ['codex']")).toEqual(["codex/default"]);
    const { data } = await run("select --role manager --session-family anthropic", { on: on(73, 0.3, claudeUsage(50, 9)) });
    expect(data.selected[0].reasons).toContain("50% quota left, 91% of the week");
    expect(data.excluded.find((e: { provider: string }) => e.provider === "codex").reason).toContain("more weekly limit left");
  });

  test("capacity makes the weekly limits of different plans comparable", async () => {
    const on = () => host({ "codex app-server": codexReplies(0, 0), "agy usage --json": agyUsage(1, 1, 0.5), [CLAUDE_USAGE]: claudeUsage(0, 80) });
    const args = "select --role manager --session-family anthropic";
    expect((await run(args, { on: on() })).picks).toEqual(["codex/default"]);
    const config = "[providers.claude]\ncapacity = 10";
    const { picks, data } = await run(args, { on: on(), config });
    expect(picks).toEqual(["claude/default"]);
    expect(data.selected[0].reasons).toContain("capacity 10");
    expect((await run(args, { on: host({ "codex app-server": codexReplies(0, 0), [CLAUDE_USAGE]: claudeUsage(95, 10) }), config })).picks).toEqual(["codex/default"]);
    expect((await run("list", { config: "[providers.claude]\ncapacity = -1" })).error).toContain("providers.claude.capacity");
  });

  test("family_diversity can require or ignore another family", async () => {
    const args = "select --role reviewer --session-family openai --exclude agy --exclude claude";
    expect((await run(args)).picks).toEqual(["codex/default"]);
    const strict = await run(args, { config: "[selection]\nfamily_diversity = 'require'" });
    expect([strict.code, strict.codes["codex/default"]]).toEqual([3, "family"]);
    const off = await run("select --role reviewer --session-family openai", { config: "[selection]\nfamily_diversity = 'off'" });
    expect(off.picks).toEqual(["codex/default"]);
  });

  test("each role has its own rank, and rank comes before quota", async () => {
    const config = "[roles.manager]\nrank = ['claude', 'codex']\n[roles.reviewer]\nrank = ['agy/gemini-*-high']";
    expect((await run("select --role manager", { config })).picks).toEqual(["claude/default"]);
    expect((await run("select --role reviewer", { config })).picks).toEqual(["agy/gemini-9-high"]);
    expect((await run("select --role verifier", { config })).picks).toEqual(["codex/default"]);
  });

  test("several models behind one CLI have their own family, quota and rank", async () => {
    const config = "[providers.agy.models.'claude-opus-*-high']\nautomatic = true\n[roles.manager]\nrank = ['agy/claude-opus-*-high', 'agy']";
    const { data } = await run("select --role manager", { config });
    expect(data.selected[0]).toMatchObject({ cli: "agy", model: "claude-opus-9-high", family: "anthropic", quota: { windows: [{ remaining: 100 }] } });
    expect((await run("select --role manager --session-family anthropic --exclude codex", { config })).picks).toEqual(["agy/claude-opus-9-high"]);
  });

  test("one CLI can serve several providers", async () => {
    const config = "[providers.acme]\ncli = 'opencode'\n[providers.acme.models.'acme/glm-9']\nfamily = 'glm'\n[providers.other]\ncli = 'opencode'\n[providers.other.models.'other/x']\nfamily = 'x'";
    const { picks, codes } = await run("select --role manager --runner opencode", { config });
    expect(picks).toEqual(["acme/acme/glm-9"]);
    expect(codes["other/other/x"]).toBe("model-missing");
  });

  test("required capabilities exclude a model", async () => {
    const { picks, codes } = await run("select --role reviewer --require vision --exclude codex");
    expect(picks).toEqual(["claude/default"]);
    expect(codes["agy/gemini-*-high"]).toBe("capability");
  });

  test("a read-only claude or opencode has no subagents", async () => {
    expect((await run("select --role reviewer --require subagents --runner claude")).codes["claude/default"]).toBe("capability");
    expect((await run("select --role manager --require subagents --runner claude")).picks).toEqual(["claude/default"]);
  });

  test("a glob never resolves to a model that has its own entry", async () => {
    const config = "[providers.agy.models.gemini-9-high]\nfamily = 'google'\nenabled = false";
    expect((await run("select --role manager --runner agy", { config })).picks).toEqual(["agy/gemini-8-high"]);
    expect((await run("select --role manager --runner agy/gemini-9-high", { config })).code).toBe(3);
  });

  test("a model id can hold brackets when the CLI has no model list", async () => {
    const config = "[providers.claude.models.'opus[1m]']\nfamily = 'anthropic'";
    expect((await run("select --role manager --runner claude/opus[1m]", { config })).picks).toEqual(["claude/opus[1m]"]);
  });

  test("family_diversity require needs the session family", async () => {
    const { code, error } = await run("select --role reviewer", { config: "[selection]\nfamily_diversity = 'require'" });
    expect([code, error]).toEqual([2, expect.stringContaining("--session-family")]);
  });

  test("states stay distinct", async () => {
    const on = host({ "codex app-server": codexReplies(95), "claude auth status": exited(1, '{"loggedIn": false}') }, { missing: ["agy"] });
    const { code, codes, data } = await run("select --role manager", { on, config: "[providers.qwarm]\nautomatic = true" });
    expect(code).toBe(3);
    expect(codes).toEqual({
      "codex/default": "exhausted",
      "agy/gemini-*-high": "missing",
      "agy/claude-opus-*-high": "explicit-only",
      "claude/default": "unauthenticated",
      "qwarm/default": "offline",
    });
    expect(data.retryAt).toBe("2027-01-15T08:00:00.000Z");
  });

  test("disabled models are neither selected nor probed", async () => {
    const on = host();
    const { codes } = await run("select --role manager", { on, config: "[providers.codex]\nenabled = false" });
    expect(codes["codex/default"]).toBe("disabled");
    expect(on.calls).not.toContain("codex app-server");
    expect((await run("select --role manager --runner codex", { config: "[providers.codex]\nenabled = false" })).code).toBe(3);
  });

  test("unknown quota is usable, and comes after known quota", async () => {
    expect((await run("select --role manager --runner claude")).picks).toEqual(["claude/default"]);
    expect((await run("select --role manager --exclude codex")).picks).toEqual(["agy/gemini-9-high"]);
  });

  test("the tightest window decides, and --min-quota moves the limit but never allows zero", async () => {
    const weekly = host({ "codex app-server": codexReplies(0, 96) });
    expect((await run("select --role manager --runner codex", { on: weekly })).codes["codex/default"]).toBe("exhausted");
    expect((await run("select --role manager --runner codex --min-quota 4", { on: weekly })).picks).toEqual(["codex/default"]);
    const empty = host({ "codex app-server": codexReplies(100) });
    expect((await run("select --role manager --runner codex --min-quota 0", { on: empty })).code).toBe(3);
  });

  test("ties resolve by name, in every config order", async () => {
    const provider = (name: string) => `[providers.${name}]\ncli = 'claude'\n[providers.${name}.models.default]\nfamily = '${name}'\n`;
    const off = "[providers.codex]\nenabled = false\n[providers.agy]\nenabled = false\n[providers.claude]\nenabled = false\n";
    for (const order of [["zeta", "beta"], ["beta", "zeta"]]) {
      const { picks, data } = await run("select --role manager", { config: off + order.map(provider).join("") });
      expect(picks).toEqual(["beta/default"]);
      expect(data.excluded.at(-1).reason).toContain("comes first by name");
    }
  });

  test("--count gives one pick per family, and the session's family only when alone", async () => {
    expect((await run("select --role reviewer --count 3")).picks).toEqual(["codex/default", "agy/gemini-9-high", "claude/default"]);
    expect((await run("select --role reviewer --count 3 --session-family anthropic")).picks).toEqual(["codex/default", "agy/gemini-9-high"]);
    expect((await run("select --role reviewer --count 2 --session-family anthropic --exclude codex --exclude agy")).picks).toEqual(["claude/default"]);
  });

  test("--exhausted overrides the reading and keeps the reset time", async () => {
    const one = await run("select --role manager --exhausted codex");
    expect([one.picks, one.codes["codex/default"]]).toEqual([["agy/gemini-9-high"], "exhausted"]);
    const all = await run("select --role manager --exhausted codex --exhausted agy --exhausted claude");
    expect([all.code, all.codes["claude/default"], all.data.retryAt]).toEqual([3, "exhausted", "2027-01-10T00:00:00.000Z"]);
  });

  test("says when nothing is eligible", async () => {
    const { code, data } = await run("select --role manager --exclude codex --exclude agy --exclude claude");
    expect([code, data.selected, data.retryAt]).toEqual([3, [], null]);
  });

  test.each([
    ["select", "--role must be one of"],
    ["select --role boss", 'not "boss"'],
    ["select --role manager --runner gemini", 'unknown runner "gemini"'],
    ["select --role manager --exclude-family claude", 'unknown family "claude"'],
    ["select --role manager --exclude nope", 'unknown provider "nope"'],
    ["select --role manager --count 0", "--count must be"],
    ["select --role manager --min-quota -1", "ambiguous"],
    ["select --role manager --nope", "--nope"],
    ["list --role manager", "--role works only with select"],
    ["nope", 'unknown command "nope"'],
  ])("rejects %p", async (args, message) => {
    const { code, error } = await run(args);
    expect(code).toBe(2);
    expect(error).toContain(message);
  });
});

describe("named runners", () => {
  test("only the named runner is probed or selected, even in the session's family", async () => {
    const on = host();
    const { picks, codes, data } = await run("select --role reviewer --runner claude --session-family anthropic --count 3", { on });
    expect(picks).toEqual(["claude/default"]);
    expect(data.exclusiveRunner).toBe("claude");
    expect(codes["codex/default"]).toBe("not-named");
    expect(on.calls).toEqual(["claude auth status", CLAUDE_USAGE]);
  });

  test("never falls back when it cannot run", async () => {
    const on = host({ "codex app-server": codexReplies(99) });
    const { code, picks, codes } = await run("select --role manager --runner codex", { on });
    expect([code, picks, codes["codex/default"]]).toEqual([3, [], "exhausted"]);
  });

  test("PROVIDERS_RUNNER binds every call below it", async () => {
    const env = { PROVIDERS_RUNNER: "agy" };
    expect((await run("select --role reviewer", { env })).picks).toEqual(["agy/gemini-9-high"]);
    expect((await run("select --role reviewer --runner agy/claude-opus-9-high", { env })).picks).toEqual(["agy/claude-opus-9-high"]);
    const conflict = await run("select --role reviewer --runner codex", { env });
    expect([conflict.code, conflict.error]).toEqual([2, expect.stringContaining("conflicts with PROVIDERS_RUNNER=agy")]);
  });

  test("an explicit-only model needs its own name, not only its provider's", async () => {
    expect((await run("select --role manager --runner agy")).picks).toEqual(["agy/gemini-9-high"]);
    expect((await run("select --role manager --runner agy/claude-opus-*-high")).picks).toEqual(["agy/claude-opus-9-high"]);
    expect((await run("select --role manager --runner agy/gemini-8-high")).picks).toEqual(["agy/gemini-8-high"]);
    expect((await run("select --role manager --runner agy/gemini-7-high")).codes["agy/gemini-*-high"]).toBe("model-missing");
  });

  test("automatic selection never contacts qwarm, and naming it selects it while off", async () => {
    const on = host();
    const automatic = await run("select --role manager", { on });
    expect(automatic.codes["qwarm/default"]).toBe("explicit-only");
    expect(on.calls.some((c) => c.includes("8080"))).toBe(false);

    const named = host();
    const { picks, data } = await run("select --role manager --runner qwarm", { on: named });
    expect(picks).toEqual(["qwarm/default"]);
    expect(data.selected[0].reasons.join()).toContain("the run starts it");
    expect(named.calls).toEqual(["http://127.0.0.1:8080/v1/models"]);
    expect((await run("select --role reviewer --runner qwarm")).codes["qwarm/default"]).toBe("role");
  });
});

describe("probes", () => {
  const state = async (cli: Parameters<typeof probe>[0], fakes: Fakes, server: string | null = null) => probe(cli, host(fakes, { server }).fake);

  test("codex: signed out, partial replies and an old version", async () => {
    const account = (value: unknown, needsAuth = true) => ({ id: 2, result: { account: value, requiresOpenaiAuth: needsAuth } });
    expect(await state("codex", { "codex app-server": lines(account(null)) })).toEqual({ state: "unauthenticated" });
    expect(await state("codex", { "codex app-server": { state: "timeout", stdout: JSON.stringify(account({})) } })).toMatchObject({ state: "ready", models: null, quota: { state: "unknown" } });
    expect(await state("codex", { "codex app-server": failed("no such command"), "codex login status": ok("") })).toMatchObject({ state: "ready", quota: { state: "unknown" } });
    expect(await state("codex", { "codex app-server": failed("no such command"), "codex login status": failed("") })).toEqual({ state: "unauthenticated" });
  });

  test("agy: signed out, broken list, broken usage", async () => {
    expect(await state("agy", { "agy models": failed("Error: Please sign in to view available models.") })).toEqual({ state: "unauthenticated" });
    expect(await state("agy", { "agy models": ok("<html>") })).toMatchObject({ state: "unavailable" });
    for (const usage of [ok("{"), ok('{"command": {"data": {"groups": [{"name": 1}]}}}'), failed("boom"), { state: "timeout", stdout: "" } as const]) {
      expect(await state("agy", { "agy usage --json": usage })).toMatchObject({ state: "ready", models: [{ id: "gemini-9-high", quota: { state: "unknown" } }, {}, {}] });
    }
  });

  test("agy: a bucket with no number does not hide the others", async () => {
    const usage = ok(JSON.stringify({ command: { data: { groups: [{ name: "Gemini Models", buckets: [{ remaining_fraction: 0 }, {}] }, { name: "Claude and GPT models" }] } } }));
    expect(await state("agy", { "agy usage --json": usage })).toMatchObject({
      models: [{ quota: { windows: [{ remaining: 0 }] } }, {}, { id: "claude-opus-9-high", quota: { state: "unknown" } }],
    });
  });

  test("claude: the session and the week of all models, and other output is unknown", async () => {
    const year = new Date().getFullYear();
    const local = (text: string) => new Date(text).toISOString();
    expect(await state("claude", { [CLAUDE_USAGE]: ok("Current session: 98% used · resets Dec 31 at 9pm (UTC)\nCurrent week (all models): 9% used · resets Jan 2, 2027 at 12:30am (UTC)\nCurrent week (Fable): 99% used\n") })).toMatchObject({
      quota: {
        windows: [
          { remaining: 2, resetsAt: local(`${year}-12-31T21:00:00`), isWeekly: false },
          { remaining: 91, resetsAt: local("2027-01-02T00:30:00"), isWeekly: true },
        ],
      },
    });
    expect(await state("claude", { [CLAUDE_USAGE]: ok("Current week (all models): 0% used\n") })).toMatchObject({ quota: { windows: [{ remaining: 100, resetsAt: null }] } });
    for (const usage of [ok("Unknown command: /usage"), failed("boom"), { state: "timeout", stdout: "" } as const])
      expect(await state("claude", { [CLAUDE_USAGE]: usage })).toMatchObject({ state: "ready", quota: { state: "unknown" } });
  });

  test.each(["claude", "opencode", "codex", "agy"] as const)("%s: a timeout or malformed output is unavailable", async (cli) => {
    const commands = ["claude auth status", "opencode models", "codex app-server", "codex login status", "agy models"];
    const all = (result: RunResult) => Object.fromEntries(commands.map((c) => [c, result]));
    expect(await state(cli, all({ state: "timeout", stdout: "" }))).toMatchObject({ state: "unavailable", reason: expect.stringContaining("timed out") });
    expect(await state(cli, all({ state: "failed", reason: "EACCES" }))).toMatchObject({ state: "unavailable" });
    if (cli !== "codex") expect(await state(cli, all(ok("\u0000 garbage")))).toMatchObject({ state: "unavailable" });
  });

  test("qwarm: off, on, and another program on its port", async () => {
    expect(await state("qwarm", {})).toMatchObject({ state: "offline" });
    expect(await state("qwarm", {}, '{"data": [{"id": "qwen4-35b"}]}')).toMatchObject({ state: "ready" });
    expect(await state("qwarm", {}, "<html>")).toMatchObject({ state: "unavailable" });
  });

  test("runProcess: output, exit code, missing program, timeout and a kept-open server", async () => {
    expect(await runProcess(["sh", "-c", "echo out; echo err >&2; exit 3"], 5_000)).toEqual({ state: "exited", code: 3, stdout: "out\n", stderr: "err\n" });
    expect(await runProcess(["/no/such/program"], 5_000)).toMatchObject({ state: "failed" });
    expect(await runProcess(["sh", "-c", "echo partial; sleep 2 & wait"], 300)).toEqual({ state: "timeout", stdout: "partial\n" });
    expect(await runProcess(["cat"], 5_000, { input: "ready\n", until: (out) => out.includes("ready") })).toMatchObject({ state: "exited", stdout: "ready\n" });
  });
});

describe("launch commands", () => {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const program = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  for (const cli of CLIS) program(cli, '{ printf "%s\\n" "$0" "$@" "runner=$PROVIDERS_RUNNER"; cat; } > "$CALLS"; echo answer');
  program("sleep", "/bin/sleep 0.05");

  const shell = ["/bin/bash", "--noprofile", "--norc", "-c"];
  let runs = 0;
  async function launch(cli: Cli, role: Role, model: string, runner: string | null = null, extra: Record<string, string> = {}) {
    const calls = join(dir, `calls-${runs++}`);
    const env = { HOME: dir, SHLVL: "2", PATH: `${bin}:/usr/bin:/bin`, CALLS: calls, PROMPT_FILE: join(dir, "prompt.md"), OUT_FILE: join(dir, `out-${runs}`), ...extra };
    writeFileSync(env.PROMPT_FILE, "--- it's \"a\" $HOME `x`\nline 2\n");
    const found = Bun.spawnSync([...shell, `command -v ${cli}`], { env }).stdout.toString().trim();
    if (found !== join(bin, cli)) throw new Error(`the test would run the real ${cli}: ${found}`);
    const child = Bun.spawn([...shell, launchCommand(cli, role, model, runner)], { env, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return { code, stdout, out: env.OUT_FILE, args: await Bun.file(calls).text().catch(() => "") };
  }

  test.each(CLIS)("%s: the prompt arrives unchanged, and stdin does not block", async (cli) => {
    const { code, args, out } = await launch(cli, "manager", "some/model's", cli);
    expect(code).toBe(0);
    expect(args).toContain("--- it's \"a\" $HOME `x`\nline 2\n");
    expect(args).toContain(`runner=${cli}\n`);
    if (cli !== "qwarm") expect(args).toContain("\nsome/model's\n");
    if (cli !== "codex") expect(readFileSync(out, "utf8")).toBe("answer\n");
  });

  test("the default model adds no model flag", async () => {
    for (const cli of CLIS) expect((await launch(cli, "manager", "default")).args).not.toMatch(/^(-m|--model|default)$/m);
  });

  test("reviewers and verifiers cannot edit", () => {
    const modes = { codex: "-s read-only", agy: "--sandbox", claude: '--tools "Read,Grep,Glob"', opencode: "--standalone --agent reader" } as const;
    for (const cli of ["codex", "agy", "claude", "opencode"] as const) {
      for (const role of ["reviewer", "verifier"] as const) {
        const command = launchCommand(cli, role, "m", null);
        expect(command).toContain(modes[cli]);
        expect(command).not.toMatch(/danger|bypass|--auto/);
      }
    }
  });

  test("claude gets a new session id on each run and saves it", async () => {
    const ids = await Promise.all([0, 1].map(async () => {
      const { args, out } = await launch("claude", "reviewer", "m");
      const id = readFileSync(`${out}.session`, "utf8").trim();
      expect(args).toContain(`--session-id\n${id}\n`);
      return id;
    }));
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).not.toBe(ids[0]);
  });

  test("read-only claude and opencode ignore the settings of the repo", () => {
    expect(launchCommand("claude", "reviewer", "m", null)).toContain("--setting-sources user");
    expect(launchCommand("opencode", "reviewer", "m", null)).toContain("OPENCODE_DISABLE_PROJECT_CONFIG=1");
  });

  test("agy ignores the quota line of an earlier run", async () => {
    program("agy", "/bin/sleep 0.3; echo answer");
    const out = join(dir, "again");
    writeFileSync(`${out}.log`, "Individual quota reached\n");
    const { code, stdout } = await launch("agy", "manager", "m", null, { OUT_FILE: out });
    expect([code, stdout, readFileSync(out, "utf8")]).toEqual([0, "", "answer\n"]);
  });

  test("agy stops when the caller stops the command", async () => {
    const pid = join(dir, "agy.pid");
    program("agy", `echo $$ > ${pid}; exec /bin/sleep 5`);
    const env = { PATH: `${bin}:/usr/bin:/bin`, PROMPT_FILE: join(dir, "prompt.md"), OUT_FILE: join(dir, "stopped") };
    const child = Bun.spawn([...shell, launchCommand("agy", "manager", "m", null)], { env, stdout: "ignore", stderr: "ignore" });
    while (!(await Bun.file(pid).exists()) || !(await Bun.file(pid).text())) await Bun.sleep(10);
    child.kill("SIGTERM");
    expect(await child.exited).toBe(143);
    await Bun.sleep(50);
    expect(() => process.kill(Number(readFileSync(pid, "utf8")), 0)).toThrow();
  });

  test("agy stops when its subagents hit the quota", async () => {
    program("agy", 'echo "Individual quota reached" > "$2"; exec /bin/sleep 5');
    const { code, stdout } = await launch("agy", "manager", "m");
    expect(stdout).toBe("STOPPED: quota\n");
    expect(code).not.toBe(0);
  });

  test.each([
    ["codex", "echo 'ERROR: You’ve hit your usage limit. Try again at 8:30 PM.' >&2"],
    ["claude", "echo \"You've hit your 5-hour limit · resets 1pm\""],
    ["opencode", "echo 'Error: Usage limit reached' >&2"],
  ] as const)("%s reports the quota limit and keeps its exit code", async (cli, fail) => {
    program("sleep", "/bin/sleep 0.2");
    for (const role of ["manager", "reviewer"] as const) {
      program(cli, `${fail}; exit 7`);
      expect(await launch(cli, role, "m")).toMatchObject({ code: 7, stdout: "STOPPED: quota\n" });
      program(cli, `${fail}; exit 0`);
      expect(await launch(cli, role, "m")).toMatchObject({ code: 0, stdout: "" });
      program(cli, "echo 'Error: no network' >&2; exit 7");
      expect(await launch(cli, role, "m")).toMatchObject({ code: 7, stdout: "" });
    }
  }, 15_000);

  test("codex still shows its progress on stderr", async () => {
    program("codex", "echo working >&2");
    const env = { PATH: `${bin}:/usr/bin:/bin`, PROMPT_FILE: join(dir, "prompt.md"), OUT_FILE: join(dir, "progress") };
    const child = Bun.spawn([...shell, launchCommand("codex", "manager", "m", null)], { env, stdout: "ignore", stderr: "pipe" });
    expect(await new Response(child.stderr).text()).toBe("working\n");
  });

  test("a missing OUT_FILE fails before the CLI starts", async () => {
    const { code, args } = await launch("claude", "manager", "m", null, { OUT_FILE: "" });
    expect([code === 0, args]).toEqual([false, ""]);
  });

  test("a CLI without a read-only mode is never a reviewer", async () => {
    const { code, codes } = await run("select --role reviewer --runner qwarm", { config: "[providers.qwarm]\nroles = ['reviewer']" });
    expect([code, codes["qwarm/default"]]).toEqual([3, "capability"]);
  });

  test("each pick carries its command", async () => {
    const { data } = await run("select --role manager --runner codex");
    expect(data.selected[0].command).toBe(launchCommand("codex", "manager", "default", "codex"));
  });
});

describe("usage", () => {
  const ID = "9b163b2b-0e5b-4f2f-b566-8e8d02544c60";
  const put = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const usage = async (cli: Cli, out: string, home: string) => (await run(`usage --cli ${cli} --model claude-opus-9-high --out ${out}`, { env: { HOME: home } })).data;
  const jsonl = (...list: unknown[]) => list.map((r) => `${JSON.stringify(r)}\n`).join("");

  test("claude: each message counts once, subagents count, and other sessions do not", async () => {
    const home = join(dir, "usage-claude");
    const said = (id: string, output: number) => ({ type: "assistant", message: { id, usage: { input_tokens: 1, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: output } } });
    const project = join(home, ".claude/projects/--x");
    put(join(home, "out.session"), `${ID}\n`);
    put(join(project, `${ID}.jsonl`), `${jsonl({ type: "user", message: {} }, said("a", 1), said("a", 5), said("b", 2))}{"cut`);
    put(join(project, ID, "subagents/agent-1.jsonl"), jsonl(said("c", 3)));
    put(join(project, "00000000-0e5b-4f2f-b566-8e8d02544c60.jsonl"), jsonl(said("d", 1000)));
    expect(await usage("claude", join(home, "out"), home)).toMatchObject({ tokens: { input: 33, cached: 300, output: 10, total: 343 }, quota: { state: "unknown" } });
  });

  test("agy: each conversation in the log counts once", async () => {
    const home = join(dir, "usage-agy");
    put(join(home, "out.log"), `I1 Created conversation ${ID}\nI2 conversation=${ID}\n`);
    put(join(home, `.gemini/antigravity-cli/brain/${ID}/.system_generated/logs/transcript_full.jsonl`), jsonl({ type: "USER_INPUT" }, { input_tokens: 20, cache_read_tokens: 0, output_tokens: 3 }, { input_tokens: 5, cache_read_tokens: 20, output_tokens: 4 }));
    expect(await usage("agy", join(home, "out"), home)).toMatchObject({ tokens: { input: 25, cached: 20, output: 7, total: 52 }, quota: { windows: [{ remaining: 100 }] } });
  });

  test("codex tells only the total, and a run that left nothing has no tokens", async () => {
    const home = join(dir, "usage-codex");
    put(join(home, "out.log"), "codex\nok\ntokens used\n11,057\n");
    expect((await usage("codex", join(home, "out"), home)).tokens).toEqual({ input: null, cached: null, output: null, total: 11057 });
    for (const cli of CLIS) expect((await usage(cli, join(home, "none"), home)).tokens).toBeNull();
    expect((await run("usage --cli codex")).error).toContain("--model and --out");
    expect((await run("select --role manager --out x")).error).toContain("only with usage");
  });
});

test("doctor reports each state and list runs no CLI", async () => {
  const on = host({ "codex app-server": codexReplies(95) });
  const { code, data } = await run("doctor", { on });
  expect(code).toBe(0);
  expect(data.models.map((m: { state: string }) => m.state)).toEqual(["exhausted", "available", "available", "available", "offline"]);
  const quiet = host();
  await run("list", { on: quiet });
  expect(quiet.calls).toEqual([]);
});

test("the config folder comes from the shell, not from a .env.local", () => {
  const cwd = join(dir, "env-file");
  const config = join(cwd, "config");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "providers.toml"), '[providers.made-up]\ncli = "opencode"\n\n[providers.made-up.models."acme/made-up"]\nfamily = "acme"\n');
  writeFileSync(join(cwd, ".env.local"), `XDG_CONFIG_HOME=${config}\n`);
  const list = (env: Record<string, string>) => {
    const { exitCode, stdout } = Bun.spawnSync([join(import.meta.dir, "providers.ts"), "list"], { cwd, env: { PATH: process.env.PATH, HOME: cwd, ...env } });
    expect(exitCode).toBe(0);
    return stdout.toString();
  };
  expect(list({ XDG_CONFIG_HOME: config })).toContain("made-up");
  expect(list({})).not.toContain("made-up");
});

test("the bunfig.toml of the current folder is not loaded", () => {
  const cwd = join(dir, "bunfig");
  mkdirSync(cwd);
  writeFileSync(join(cwd, "bunfig.toml"), 'preload = ["./preload.ts"]\n');
  writeFileSync(join(cwd, "preload.ts"), 'throw Error("loaded bunfig.toml");\n');
  const { exitCode, stderr } = Bun.spawnSync([join(import.meta.dir, "providers.ts"), "list"], { cwd, env: { PATH: process.env.PATH, HOME: cwd } });
  expect([exitCode, stderr.toString()]).toEqual([0, ""]);
});

test("the defaults are valid on their own", () => {
  expect(buildConfig(defaults, null).models.length).toBeGreaterThan(0);
});
