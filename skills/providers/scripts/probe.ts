import { parse, type Capability, type Cli, type Schema } from "./schema.ts";

export interface QuotaWindow {
  /** Percent left, 0 to 100. */
  readonly remaining: number;
  readonly resetsAt: string | null;
  /** Whether this is the limit of a week. */
  readonly isWeekly: boolean;
}
export type Quota = { readonly state: "known"; readonly windows: readonly [QuotaWindow, ...QuotaWindow[]] } | { readonly state: "unknown"; readonly reason: string };

export type Health =
  | { readonly state: "missing" }
  | { readonly state: "unauthenticated" }
  | { readonly state: "unavailable"; readonly reason: string }
  | { readonly state: "offline"; readonly reason: string }
  | {
      readonly state: "ready";
      /** In the CLI's own order. null when the CLI has no list command. */
      readonly models: readonly { readonly id: string; readonly quota: Quota }[] | null;
      /** The quota of the CLI's default model. */
      readonly quota: Quota;
    };

export type RunResult =
  | { readonly state: "exited"; readonly code: number; readonly stdout: string; readonly stderr: string }
  | { readonly state: "timeout"; readonly stdout: string }
  | { readonly state: "failed"; readonly reason: string };
export type GetResult = { readonly state: "ok"; readonly text: string } | { readonly state: "unreachable" };

/** Everything a probe can touch. Tests replace it. */
export interface Host {
  which(command: string): string | null;
  /** `until` ends the run as soon as stdout satisfies it. */
  run(argv: readonly string[], options?: { input: string; until: (stdout: string) => boolean }): Promise<RunResult>;
  get(url: string): Promise<GetResult>;
}

const AGENT = ["headless", "tools", "subagents", "structured-output"] as const;

/** `readLacks` lists the capabilities that the CLI's read-only command does not have. */
export const CLI_FACTS: Readonly<Record<Cli, { readonly capabilities: readonly Capability[]; readonly readLacks: readonly Capability[]; readonly login: string }>> = {
  codex: { capabilities: AGENT, readLacks: [], login: "codex login" },
  agy: { capabilities: AGENT, readLacks: [], login: "agy login" },
  claude: { capabilities: AGENT, readLacks: ["subagents"], login: "claude auth login" },
  opencode: { capabilities: ["headless", "tools", "subagents"], readLacks: ["subagents"], login: "opencode auth login" },
  qwarm: { capabilities: ["headless", "tools", "subagents"], readLacks: [], login: "qwarm status" },
};

const PROBES: Readonly<Record<Cli, (host: Host) => Promise<Health>>> = { codex, agy, claude, opencode, qwarm };

/** Reads local state and account endpoints. Never sends a prompt and never starts a server that bills. */
export async function probe(cli: Cli, host: Host): Promise<Health> {
  if (!host.which(cli)) return { state: "missing" };
  try {
    return await PROBES[cli](host);
  } catch (error) {
    return unavailable(`the ${cli} probe failed: ${error instanceof Error ? error.message : error}`);
  }
}

const unavailable = (reason: string): Health => ({ state: "unavailable", reason });
const unknown = (reason: string): Quota => ({ state: "unknown", reason });

const iso = (ms: number) => (Math.abs(ms) <= 8.64e15 ? new Date(ms).toISOString() : null);

function known(windows: readonly QuotaWindow[]): Quota {
  const [first, ...rest] = windows;
  return first ? { state: "known", windows: [first, ...rest] } : unknown("the CLI reported no limit windows");
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function describe(command: string, result: RunResult): string {
  switch (result.state) {
    case "timeout":
      return `${command} timed out`;
    case "failed":
      return `${command} did not start: ${result.reason}`;
    case "exited": {
      const detail = result.stderr.trim().split("\n").at(-1) || "unexpected output";
      return `${command} exited ${result.code}: ${detail.slice(0, 160)}`;
    }
  }
}

const WEEK_MINUTES = 7 * 24 * 60;

const REPLY = { type: "object", required: ["id"], properties: { id: { type: "number" } } } as const satisfies Schema;
const CODEX_ACCOUNT = {
  type: "object",
  required: ["result"],
  properties: {
    result: {
      type: "object",
      required: ["account", "requiresOpenaiAuth"],
      properties: { account: { anyOf: [{ type: "object", properties: {} }, { type: "null" }] }, requiresOpenaiAuth: { type: "boolean" } },
    },
  },
} as const satisfies Schema;
const CODEX_MODELS = {
  type: "object",
  required: ["result"],
  properties: {
    result: {
      type: "object",
      required: ["data"],
      properties: { data: { type: "array", items: { type: "object", required: ["id"], properties: { id: { type: "string" } } } } },
    },
  },
} as const satisfies Schema;
const CODEX_WINDOW = {
  anyOf: [
    {
      type: "object",
      required: ["usedPercent"],
      properties: { usedPercent: { type: "number", minimum: 0 }, windowDurationMins: { anyOf: [{ type: "number" }, { type: "null" }] }, resetsAt: { anyOf: [{ type: "number" }, { type: "null" }] } },
    },
    { type: "null" },
  ],
} as const satisfies Schema;
const CODEX_LIMITS = {
  type: "object",
  required: ["result"],
  properties: {
    result: {
      type: "object",
      required: ["rateLimits"],
      properties: { rateLimits: { type: "object", properties: { primary: CODEX_WINDOW, secondary: CODEX_WINDOW } } },
    },
  },
} as const satisfies Schema;

async function codex(host: Host): Promise<Health> {
  const requests = [
    { id: 1, method: "initialize", params: { clientInfo: { name: "providers", version: "1" } } },
    { method: "initialized" },
    { id: 2, method: "account/read", params: {} },
    { id: 3, method: "account/rateLimits/read" },
    { id: 4, method: "model/list", params: {} },
  ];
  const replies = (stdout: string) =>
    new Map(
      stdout.split("\n").flatMap((line) => {
        const value = json(line);
        const reply = parse(REPLY, value);
        return reply.ok ? [[reply.value.id, value] as const] : [];
      }),
    );
  const result = await host.run(["codex", "app-server"], {
    input: requests.map((r) => `${JSON.stringify(r)}\n`).join(""),
    until: (stdout) => [2, 3, 4].every((id) => replies(stdout).has(id)),
  });
  const byId = replies(result.state === "failed" ? "" : result.stdout);

  const account = parse(CODEX_ACCOUNT, byId.get(2));
  if (account.ok) {
    if (!account.value.result.account && account.value.result.requiresOpenaiAuth) return { state: "unauthenticated" };
  } else {
    const status = await host.run(["codex", "login", "status"]);
    if (status.state !== "exited") return unavailable(describe("codex login status", status));
    if (status.code !== 0) return { state: "unauthenticated" };
  }

  const limits = parse(CODEX_LIMITS, byId.get(3));
  const quota = limits.ok
    ? known(
        [limits.value.result.rateLimits.primary, limits.value.result.rateLimits.secondary].flatMap((w) =>
          w ? [{ remaining: Math.max(0, 100 - w.usedPercent), resetsAt: w.resetsAt ? iso(w.resetsAt * 1000) : null, isWeekly: w.windowDurationMins === WEEK_MINUTES }] : [],
        ),
      )
    : unknown("codex app-server returned no rate limits");
  const models = parse(CODEX_MODELS, byId.get(4));
  return { state: "ready", models: models.ok ? models.value.result.data.map(({ id }) => ({ id, quota })) : null, quota };
}

const AGY_USAGE = {
  type: "object",
  required: ["command"],
  properties: {
    command: {
      type: "object",
      required: ["data"],
      properties: {
        data: {
          type: "object",
          required: ["groups"],
          properties: {
            groups: {
              type: "array",
              items: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string" },
                  buckets: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: { remaining_fraction: { type: "number", minimum: 0, maximum: 1 }, reset_time: { type: "string" }, window: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} as const satisfies Schema;

async function agy(host: Host): Promise<Health> {
  const [list, usage] = await Promise.all([host.run(["agy", "models"]), host.run(["agy", "usage", "--json"])]);
  if (list.state === "exited" && /sign in/i.test(list.stderr)) return { state: "unauthenticated" };
  if (list.state !== "exited" || list.code !== 0) return unavailable(describe("agy models", list));
  const ids = [...list.stdout.matchAll(/^([\w.-]+)\t/gm)].flatMap((match) => match[1] ?? []);
  if (ids.length === 0) return unavailable("agy models printed no model list");

  const parsed = parse(AGY_USAGE, usage.state === "exited" ? json(usage.stdout) : undefined);
  const quotaOf = (id: string): Quota => {
    if (!parsed.ok) return unknown(usage.state === "exited" && usage.code === 0 ? "agy usage printed unexpected output" : describe("agy usage", usage));
    const isGemini = id.startsWith("gemini-");
    const group = parsed.value.command.data.groups.find(({ name }) => /gemini/i.test(name) === isGemini);
    return known((group?.buckets ?? []).flatMap((b) =>
        b.remaining_fraction === undefined ? [] : [{ remaining: b.remaining_fraction * 100, resetsAt: iso(Date.parse(b.reset_time ?? "")), isWeekly: b.window === "weekly" }],
      ),
    );
  };
  return { state: "ready", models: ids.map((id) => ({ id, quota: quotaOf(id) })), quota: unknown("agy does not say which model is its default") };
}

const CLAUDE_STATUS = { type: "object", required: ["loggedIn"], properties: { loggedIn: { type: "boolean" } } } as const satisfies Schema;

/** Prints the usage of the account. Claude Code answers it itself, with no model call. */
const CLAUDE_USAGE = ["claude", "-p", "/usage", "--safe-mode", "--no-session-persistence"];

/** The local time that claude prints, such as "Jan 2, 2027 at 9:30pm". It leaves out the current year. */
function claudeReset(text: string): string | null {
  const [, day, year = new Date().getFullYear(), hour, minute = "00", half] = /^(\w+ \d+)(?:, (\d{4}))? at (\d+)(?::(\d+))?(am|pm)/.exec(text) ?? [];
  return day ? iso(Date.parse(`${day}, ${year} ${hour}:${minute} ${half}`)) : null;
}

function claudeQuota(result: RunResult): Quota {
  if (result.state !== "exited" || result.code !== 0) return unknown(describe("claude /usage", result));
  const windows = [...result.stdout.matchAll(/^Current (session|week \(all models\)): (\d+)% used(?:.*? resets (.*))?$/gm)];
  if (windows.length === 0) return unknown("claude /usage printed no limits");
  return known(windows.map(([, name, used, reset = ""]) => ({ remaining: Math.max(0, 100 - Number(used)), resetsAt: claudeReset(reset), isWeekly: name !== "session" })));
}

async function claude(host: Host): Promise<Health> {
  const [result, usage] = await Promise.all([host.run(["claude", "auth", "status"]), host.run(CLAUDE_USAGE)]);
  const status = parse(CLAUDE_STATUS, result.state === "exited" ? json(result.stdout) : undefined);
  if (!status.ok) return unavailable(describe("claude auth status", result));
  if (!status.value.loggedIn) return { state: "unauthenticated" };
  return { state: "ready", models: null, quota: claudeQuota(usage) };
}

async function opencode(host: Host): Promise<Health> {
  const result = await host.run(["opencode", "models"]);
  if (result.state !== "exited" || result.code !== 0) return unavailable(describe("opencode models", result));
  const ids = result.stdout.split("\n").filter((line) => /^[\w.-]+\/\S+$/.test(line));
  if (ids.length === 0) return unavailable("opencode models printed no model list");
  const quota = unknown("opencode has no quota command");
  return { state: "ready", models: ids.map((id) => ({ id, quota })), quota };
}

const MODEL_LIST = {
  type: "object",
  required: ["data"],
  properties: { data: { type: "array", items: { type: "object", required: ["id"], properties: { id: { type: "string" } } } } },
} as const satisfies Schema;

async function qwarm(host: Host): Promise<Health> {
  const response = await host.get("http://127.0.0.1:8080/v1/models");
  if (response.state === "unreachable") return { state: "offline", reason: "the Colab server is off" };
  const list = parse(MODEL_LIST, json(response.text));
  if (!list.ok || !list.value.data.some(({ id }) => id.startsWith("qwen"))) return unavailable("another program answers on port 8080");
  return { state: "ready", models: null, quota: unknown("Colab units are not checked. Run qwarm status") };
}

const TIMEOUT_MS = 15_000;

export const systemHost: Host = {
  which: (command) => Bun.which(command),
  run: (argv, options) => runProcess(argv, TIMEOUT_MS, options),
  async get(url) {
    try {
      return { state: "ok", text: await (await fetch(url, { signal: AbortSignal.timeout(2_000) })).text() };
    } catch {
      return { state: "unreachable" };
    }
  },
};

export async function runProcess(argv: readonly string[], timeoutMs: number, options?: { input: string; until: (stdout: string) => boolean }): Promise<RunResult> {
  let child: Bun.Subprocess<"pipe", "pipe", "pipe">;
  try {
    child = Bun.spawn([...argv], { stdin: "pipe", stdout: "pipe", stderr: "pipe", env: { ...process.env, NO_COLOR: "1" } });
  } catch (error) {
    return { state: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
  let stdout = "";
  let stderr = "";
  const satisfied = Promise.withResolvers<number>();
  const collect = async (stream: ReadableStream<Uint8Array>, add: (text: string) => void) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) add(decoder.decode(chunk, { stream: true }));
  };
  const finished = Promise.all([
    collect(child.stdout, (text) => {
      stdout += text;
      if (options?.until(stdout)) satisfied.resolve(0);
    }),
    collect(child.stderr, (text) => {
      stderr += text;
    }),
    child.exited,
  ]).then(([, , code]) => code);
  if (options) child.stdin.write(options.input);
  if (options) child.stdin.flush();
  else child.stdin.end();

  const timeout = Promise.withResolvers<null>();
  const timer = setTimeout(() => timeout.resolve(null), timeoutMs);
  const code = await Promise.race([finished, satisfied.promise, timeout.promise]);
  clearTimeout(timer);
  child.kill();
  return code === null ? { state: "timeout", stdout } : { state: "exited", code, stdout, stderr };
}
