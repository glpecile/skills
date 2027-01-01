import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { CLI_FACTS } from "./probe.ts";
import { CONFIG_SCHEMA, isTable, parse, ROLES, type Capability, type Cli, type ConfigFile, type Role } from "./schema.ts";

export interface Model {
  readonly provider: string;
  readonly cli: Cli;
  /** The key in the config: a model id, a glob or "default". */
  readonly key: string;
  /** The provider's other keys. A glob never resolves to one of them. */
  readonly siblings: readonly string[];
  readonly family: string;
  readonly capabilities: ReadonlySet<Capability>;
  readonly enabled: boolean;
  readonly providerAutomatic: boolean;
  readonly modelAutomatic: boolean;
  readonly roles: readonly Role[];
  /** The size of the provider's weekly limit, compared with the others. */
  readonly capacity: number;
}

export interface Config {
  /** null when only the built-in defaults apply. */
  readonly path: string | null;
  readonly minQuota: number;
  readonly familyDiversity: "prefer" | "require" | "off";
  readonly roles: Readonly<Record<Role, { readonly requires: readonly Capability[]; readonly rank: readonly string[] }>>;
  readonly models: readonly Model[];
}

/** Bad input from the caller or the config file. */
export class UsageError extends Error {}

export const modelRef = (model: Model) => `${model.provider}/${model.key}`;

export function configPath(env: Record<string, string | undefined>): string {
  const xdg = env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(env.HOME ?? homedir(), ".config"), "providers.toml");
}

export function loadConfig(path: string, required = false): Config {
  const defaults = readFileSync(join(import.meta.dir, "../defaults.toml"), "utf8");
  if (!required && !lstatSync(path, { throwIfNoEntry: false })) return buildConfig(defaults, null);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new UsageError(`${path}: cannot read it (${error instanceof Error ? error.message : error})`);
  }
  return buildConfig(defaults, { path, text });
}

export function buildConfig(defaults: string, user: { path: string; text: string } | null): Config {
  const base = parseFile("defaults.toml", defaults);
  const merged: ConfigFile = user ? (merge(base, parseFile(user.path, user.text)) as ConfigFile) : base;
  const issues: string[] = [];
  const models: Model[] = [];

  for (const [provider, entry] of Object.entries(merged.providers ?? {})) {
    const at = `providers.${provider}`;
    const { cli } = entry;
    if (!cli) {
      issues.push(`${at}.cli: required`);
      continue;
    }
    if (Object.keys(entry.models ?? {}).length === 0) issues.push(`${at}.models: needs at least one model`);
    for (const [key, model] of Object.entries(entry.models ?? {})) {
      if (!model.family) {
        issues.push(`${at}.models."${key}".family: required`);
        continue;
      }
      models.push({
        provider,
        cli,
        key,
        siblings: Object.keys(entry.models ?? {}).filter((other) => other !== key),
        family: model.family,
        capabilities: new Set([...CLI_FACTS[cli].capabilities, ...(model.capabilities ?? [])]),
        enabled: (entry.enabled ?? true) && (model.enabled ?? true),
        providerAutomatic: entry.automatic ?? true,
        modelAutomatic: model.automatic ?? true,
        roles: model.roles ?? entry.roles ?? ROLES,
        capacity: entry.capacity ?? 1,
      });
    }
  }

  const refs = new Set(models.flatMap((m) => [m.provider, modelRef(m)]));
  for (const role of ROLES) {
    for (const ref of merged.roles?.[role]?.rank ?? []) {
      if (!refs.has(ref)) issues.push(`roles.${role}.rank: "${ref}" is not a configured provider or provider/model key`);
    }
  }
  if (issues.length) throw new UsageError(`${user?.path ?? "defaults.toml"}:\n  ${issues.join("\n  ")}`);

  const role = (name: Role) => ({ requires: merged.roles?.[name]?.requires ?? [], rank: merged.roles?.[name]?.rank ?? [] });
  return {
    path: user?.path ?? null,
    minQuota: merged.selection?.min_quota ?? 0,
    familyDiversity: merged.selection?.family_diversity ?? "prefer",
    roles: { manager: role("manager"), reviewer: role("reviewer"), verifier: role("verifier") },
    models,
  };
}

function parseFile(path: string, text: string): ConfigFile {
  let raw: unknown;
  try {
    raw = Bun.TOML.parse(text);
  } catch (error) {
    throw new UsageError(`${path}: ${error instanceof Error ? error.message : error}`);
  }
  const parsed = parse(CONFIG_SCHEMA, raw);
  if (!parsed.ok) throw new UsageError(`${path}:\n  ${parsed.issues.join("\n  ")}`);
  return parsed.value;
}

/** Tables merge key by key. Every other value in `over` replaces the one in `base`. */
function merge(base: unknown, over: unknown): unknown {
  if (!isTable(base) || !isTable(over)) return over;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) out[key] = Object.hasOwn(base, key) ? merge(base[key], value) : value;
  return out;
}
