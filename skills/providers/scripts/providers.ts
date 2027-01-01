#!/usr/bin/env -S bun --no-env-file --config=/dev/null
import { parseArgs } from "node:util";
import { configPath, loadConfig, modelRef, UsageError, type Config } from "./config.ts";
import { tokensOf } from "./tokens.ts";
import { probe, systemHost, type Health, type Host, type Quota } from "./probe.ts";
import { CAPABILITIES, CLIS, ROLES, schemaJson, type Cli } from "./schema.ts";
import { checkRequest, clisToProbe, resolveAvailability, select, type ExclusionCode, type Request, type Selection } from "./select.ts";

const HELP = `Usage: providers <command> [--config <path>] [--json]

  list      Show the configured models, roles and ranks. Runs no CLI.
  doctor    Check the config, and the install, login, models and quota of each enabled CLI.
  select    Pick a model for a role and say why.
  usage     Read what a finished run of a pick spent: its tokens, and the limits that are left.
  schema    Print the JSON Schema of providers.toml.

usage options:
  --cli <cli>                The cli of the pick. Required.
  --model <model>            The model of the pick. Required.
  --out <file>               The OUT_FILE of the run. Required.

select options:
  --role <role>              ${ROLES.join(", ")}. Required.
  --runner <name[/model]>    Use only this provider or CLI. Never falls back to another.
  --session-family <family>  The family of the model that asks. Another family wins a tie on weekly limit.
  --exclude <name>           Leave out a provider or CLI. Repeatable.
  --exhausted <name>         A provider or CLI you saw run out. Its reset still counts. Repeatable.
  --exclude-family <family>  Leave out a model family. Repeatable.
  --require <capability>     ${CAPABILITIES.join(", ")}. Repeatable.
  --min-quota <percent>      Override selection.min_quota.
  --count <n>                Up to n picks, each from another family. Default: 1.

Each pick has a bash command. Run it from the repo with PROMPT_FILE and OUT_FILE set to
absolute paths. A manager's command can edit and push. The other roles are read-only.

PROVIDERS_RUNNER=<name> has the effect of --runner on every select call below it.
Config: \${XDG_CONFIG_HOME:-~/.config}/providers.toml, over the built-in defaults.
Exit codes: 0 done, 2 bad arguments or config, 3 nothing eligible.
`;

export interface Output {
  readonly code: 0 | 2 | 3;
  readonly stdout: string;
  readonly stderr: string;
}

export async function main(argv: readonly string[], env: Record<string, string | undefined>, host: Host): Promise<Output> {
  const isJson = argv.includes("--json");
  try {
    return await run(argv, env, host, isJson);
  } catch (error) {
    const isParseError = error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS");
    if (!(error instanceof UsageError) && !isParseError) throw error;
    return { code: 2, stdout: isJson ? `${JSON.stringify({ error: error.message }, null, 2)}\n` : "", stderr: isJson ? "" : `providers: ${error.message}\n` };
  }
}

async function run(argv: readonly string[], env: Record<string, string | undefined>, host: Host, isJson: boolean): Promise<Output> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      config: { type: "string" },
      role: { type: "string" },
      runner: { type: "string" },
      "session-family": { type: "string" },
      exclude: { type: "string", multiple: true },
      exhausted: { type: "string", multiple: true },
      "exclude-family": { type: "string", multiple: true },
      require: { type: "string", multiple: true },
      "min-quota": { type: "string" },
      count: { type: "string" },
      cli: { type: "string" },
      model: { type: "string" },
      out: { type: "string" },
    },
  });
  const [command, ...extra] = positionals;
  const print = (code: Output["code"], data: unknown, text: string): Output => ({ code, stdout: isJson ? `${JSON.stringify(data, null, 2)}\n` : text, stderr: "" });
  if (values.help) return { code: 0, stdout: HELP, stderr: "" };
  if (extra.length) throw new UsageError(`unexpected argument "${extra[0]}"`);
  const ofUsage = ["cli", "model", "out"];
  const stray = Object.keys(values).find((key) => !["json", "config"].includes(key) && command !== (ofUsage.includes(key) ? "usage" : "select"));
  if (stray) throw new UsageError(`--${stray} works only with ${ofUsage.includes(stray) ? "usage" : "select"}`);
  if (command === "schema") return { code: 0, stdout: schemaJson(), stderr: "" };

  const load = () => loadConfig(values.config ?? configPath(env), values.config !== undefined);
  switch (command) {
    case "list": {
      const config = load();
      return print(0, { config: config.path, ...listData(config) }, listText(config));
    }
    case "doctor": {
      const config = load();
      const report = await diagnose(config, host);
      return print(report.some((r) => r.state === "available" && r.automatic) ? 0 : 3, { config: config.path, models: report }, doctorText(config, report));
    }
    case "usage": {
      const cli = oneOf("--cli", values.cli, CLIS);
      const { model, out } = values;
      if (!model || !out) throw new UsageError("usage needs --model and --out");
      const health = await probe(cli, host);
      const quota: Quota =
        health.state === "ready" ? (health.models?.find(({ id }) => id === model)?.quota ?? health.quota) : { state: "unknown", reason: `${cli} is ${health.state}` };
      const data = { cli, model, tokens: tokensOf(cli, out, env), quota };
      return print(0, data, `${JSON.stringify(data, null, 2)}\n`);
    }
    case "select": {
      const config = load();
      const request: Request = {
        role: oneOf("--role", values.role, ROLES),
        runner: resolveRunner(values.runner, env.PROVIDERS_RUNNER),
        exclude: values.exclude ?? [],
        exhausted: values.exhausted ?? [],
        sessionFamily: values["session-family"] ?? null,
        excludeFamilies: values["exclude-family"] ?? [],
        require: (values.require ?? []).map((c) => oneOf("--require", c, CAPABILITIES)),
        minQuota: numberIn("--min-quota", values["min-quota"], 0, 100) ?? config.minQuota,
        count: numberIn("--count", values.count, 1, 10) ?? 1,
      };
      checkRequest(config, request);
      const selection = select(config, request, await probeAll(clisToProbe(config, request), host));
      return print(selection.selected.length ? 0 : 3, selection, selectText(selection));
    }
    default:
      if (command) throw new UsageError(`unknown command "${command}". Run: providers --help`);
      return { code: 2, stdout: "", stderr: HELP };
  }
}

function oneOf<const T extends string>(flag: string, value: string | undefined, options: readonly T[]): T {
  const match = options.find((option) => option === value);
  if (!match) throw new UsageError(`${flag} must be one of ${options.join(", ")}${value === undefined ? "" : `, not "${value}"`}`);
  return match;
}

function numberIn(flag: string, value: string | undefined, min: number, max: number): number | null {
  if (value === undefined) return null;
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < min || number > max) throw new UsageError(`${flag} must be a whole number from ${min} to ${max}, not "${value}"`);
  return number;
}

function resolveRunner(flag: string | undefined, inherited: string | undefined): string | null {
  if (flag === "") throw new UsageError("--runner needs a name");
  if (!inherited) return flag ?? null;
  if (flag && flag !== inherited && !flag.startsWith(`${inherited}/`)) {
    throw new UsageError(`--runner ${flag} conflicts with PROVIDERS_RUNNER=${inherited}. The named runner is exclusive for this task`);
  }
  return flag ?? inherited;
}

const probeAll = async (clis: readonly Cli[], host: Host): Promise<Map<Cli, Health>> =>
  new Map(await Promise.all(clis.map(async (cli) => [cli, await probe(cli, host)] as const)));

const listData = ({ minQuota, familyDiversity, roles, models }: Config) => ({
  selection: { minQuota, familyDiversity },
  roles,
  models: models.map((m) => ({
    provider: m.provider,
    cli: m.cli,
    model: m.key,
    family: m.family,
    enabled: m.enabled,
    automatic: m.providerAutomatic && m.modelAutomatic,
    roles: m.roles,
    capacity: m.capacity,
    capabilities: [...m.capabilities],
  })),
});

interface Diagnosis {
  readonly provider: string;
  readonly cli: Cli;
  readonly model: string;
  readonly family: string;
  readonly automatic: boolean;
  readonly state: "available" | ExclusionCode;
  readonly detail: string;
  readonly resetsAt: string | null;
  readonly quota: Quota | null;
}

async function diagnose(config: Config, host: Host): Promise<Diagnosis[]> {
  const enabled = config.models.filter((m) => m.enabled);
  const health = await probeAll([...new Set(enabled.map((m) => m.cli))], host);
  return config.models.map((m) => {
    const base = { provider: m.provider, cli: m.cli, model: m.key, family: m.family, automatic: m.providerAutomatic && m.modelAutomatic, resetsAt: null, quota: null };
    const found = health.get(m.cli);
    if (!m.enabled || !found) return { ...base, state: "disabled", detail: "disabled in the config" };
    const result = resolveAvailability(m, found, { runner: null, minQuota: config.minQuota, exhausted: [] });
    if (result.code !== null) return { ...base, state: result.code, detail: result.reason, resetsAt: result.resetsAt ?? null };
    return { ...base, model: result.model, state: "available", detail: result.notes.join(". "), quota: result.quota };
  });
}

const source = (config: Config) => `config: ${config.path ?? "built-in defaults"}\n\n`;

function table(rows: readonly (readonly string[])[]): string {
  const widths = (rows[0] ?? []).map((_, i) => Math.max(...rows.map((row) => (row[i] ?? "").length)));
  return `${rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join("  ").trimEnd()).join("\n")}\n`;
}

function listText(config: Config): string {
  const rows = config.models.map((m) => [
    modelRef(m),
    m.cli,
    m.family,
    !m.enabled ? "disabled" : m.providerAutomatic && m.modelAutomatic ? "automatic" : "explicit only",
    m.roles.join(" "),
  ]);
  const ranks = ROLES.map((role) => [role, config.roles[role].rank.join(" > ") || "no rank, most weekly limit left first"]);
  return `${source(config)}${table([["MODEL", "CLI", "FAMILY", "USE", "ROLES"], ...rows])}\n${table([["ROLE", "RANK"], ...ranks])}\nmin quota ${config.minQuota}%, family diversity: ${config.familyDiversity}\n`;
}

function doctorText(config: Config, report: readonly Diagnosis[]): string {
  const rows = report.map((r) => [`${r.provider}/${r.model}`, r.state, r.automatic ? "automatic" : "explicit only", `${r.detail}${resetText(r.resetsAt)}`]);
  return `${source(config)}${table([["MODEL", "STATE", "USE", "DETAIL"], ...rows])}`;
}

const resetText = (resetsAt: string | null) => (resetsAt ? `, resets ${resetsAt}` : "");

function quotaText(quota: Quota): string {
  switch (quota.state) {
    case "known":
      return quota.windows.map((w) => `${Math.floor(w.remaining)}%${resetText(w.resetsAt)}`).join("; ");
    case "unknown":
      return "unknown";
  }
}

function selectText(selection: Selection): string {
  const picks = selection.selected.map(
    (p) => `${p.provider}/${p.model}  (cli ${p.cli}, family ${p.family})\n${p.reasons.map((r) => `  - ${r}\n`).join("")}  - quota windows: ${quotaText(p.quota)}\n\n${p.command.replace(/^/gm, "    ")}\n`,
  );
  const none = `No eligible ${selection.role}${selection.exclusiveRunner ? `. ${selection.exclusiveRunner} is exclusive, so ask before using another runner` : ""}.\n`;
  const excluded = selection.excluded.map((e) => [`  ${e.provider}/${e.model}`, e.code, `${e.reason}${resetText(e.resetsAt)}`]);
  return [
    picks.join("") || none,
    ...(selection.retryAt ? [`Earliest reset: ${selection.retryAt}\n`] : []),
    ...selection.warnings.map((w) => `Warning: ${w}\n`),
    ...(excluded.length ? [`\nNot selected:\n${table(excluded)}`] : []),
  ].join("");
}

if (import.meta.main) {
  const { code, stdout, stderr } = await main(process.argv.slice(2), process.env, systemHost);
  await Bun.write(Bun.stderr, stderr);
  await Bun.write(Bun.stdout, stdout);
  process.exit(code);
}
