import { modelRef, UsageError, type Config, type Model } from "./config.ts";
import { canLaunch, launchCommand } from "./launch.ts";
import { CLI_FACTS, type Health, type Quota } from "./probe.ts";
import type { Capability, Cli, Role } from "./schema.ts";

export interface Request {
  readonly role: Role;
  /** "provider", "cli" or either with "/model". Nothing else is ever selected. */
  readonly runner: string | null;
  /** Provider or CLI names. */
  readonly exclude: readonly string[];
  /** Provider or CLI names that the caller saw run out, whatever their quota says. */
  readonly exhausted: readonly string[];
  readonly sessionFamily: string | null;
  readonly excludeFamilies: readonly string[];
  readonly require: readonly Capability[];
  readonly minQuota: number;
  /** The most picks to return. No two picks share a family. */
  readonly count: number;
}

export type ExclusionCode =
  | "not-named"
  | "excluded"
  | "disabled"
  | "explicit-only"
  | "role"
  | "capability"
  | "family"
  | "missing"
  | "unauthenticated"
  | "unavailable"
  | "offline"
  | "model-missing"
  | "exhausted"
  | "outranked";

interface Subject {
  readonly provider: string;
  readonly cli: Cli;
  readonly model: string;
  readonly family: string;
}
export interface Selected extends Subject {
  /** Run with bash from the repo, with PROMPT_FILE and OUT_FILE set to absolute paths. */
  readonly command: string;
  readonly quota: Quota;
  readonly reasons: readonly string[];
}
export interface Exclusion extends Subject {
  readonly code: ExclusionCode;
  readonly reason: string;
  /** Set when a limit reset makes it usable again. */
  readonly resetsAt: string | null;
}
export interface Selection {
  readonly role: Role;
  /** The only runner allowed for the whole task, or null for automatic selection. */
  readonly exclusiveRunner: string | null;
  readonly selected: readonly Selected[];
  readonly excluded: readonly Exclusion[];
  /** The earliest limit reset, when nothing was selected. */
  readonly retryAt: string | null;
  readonly warnings: readonly string[];
}

type Blocked = { readonly code: ExclusionCode; readonly reason: string; readonly resetsAt?: string | null };
type Usable = { readonly code: null; readonly model: string; readonly quota: Quota; readonly notes: readonly string[] };
interface Candidate {
  readonly config: Model;
  readonly pick: Subject & { readonly quota: Quota };
  readonly notes: readonly string[];
  readonly isSessionFamily: boolean;
  readonly rank: number;
  readonly remaining: number | null;
  /** Percent left of the weekly limit. */
  readonly weekly: number | null;
}

const splitRunner = (runner: string) => {
  const slash = runner.indexOf("/");
  return slash < 0 ? { name: runner, model: null } : { name: runner.slice(0, slash), model: runner.slice(slash + 1) };
};

const matchesKey = (key: string, model: string) => key === model || new Bun.Glob(key).match(model);

const isListed = (model: Model, names: readonly string[]) => names.includes(model.provider) || names.includes(model.cli);

function isNamed(model: Model, runner: string): boolean {
  const named = splitRunner(runner);
  return (named.name === model.provider || named.name === model.cli) && (named.model === null || matchesKey(model.key, named.model));
}

export function checkRequest(config: Config, request: Request): void {
  const names = new Set(config.models.flatMap((m) => [m.provider, m.cli]));
  const families = new Set(config.models.map((m) => m.family));
  if (request.runner && !config.models.some((m) => isNamed(m, request.runner ?? ""))) {
    throw new UsageError(`unknown runner "${request.runner}". Configured: ${config.models.map(modelRef).join(", ")}`);
  }
  for (const [flag, list] of [["--exclude", request.exclude], ["--exhausted", request.exhausted]] as const) {
    for (const name of list) if (!names.has(name)) throw new UsageError(`unknown provider "${name}" in ${flag}. Known: ${[...names].join(", ")}`);
  }
  if (config.familyDiversity === "require" && !request.sessionFamily) {
    throw new UsageError(`family_diversity is "require", so --session-family is needed`);
  }
  for (const family of request.excludeFamilies) {
    if (!families.has(family)) throw new UsageError(`unknown family "${family}" in --exclude-family. Known: ${[...families].join(", ")}`);
  }
}

/** The CLIs whose state can change the result. Only these are probed. */
export const clisToProbe = (config: Config, request: Request): Cli[] => [
  ...new Set(config.models.filter((m) => !blockedByConfig(config, request, m)).map((m) => m.cli)),
];

function blockedByConfig(config: Config, request: Request, model: Model): Blocked | null {
  const { runner, role } = request;
  if (runner && !isNamed(model, runner)) return { code: "not-named", reason: `the caller named ${runner}, so nothing else can run` };
  if (isListed(model, request.exclude)) return { code: "excluded", reason: "the caller excluded it" };
  if (!model.enabled) return { code: "disabled", reason: "disabled in the config" };
  if (!model.providerAutomatic && !runner) return { code: "explicit-only", reason: `runs only with --runner ${model.provider}` };
  if (!model.modelAutomatic && !(runner && splitRunner(runner).model)) return { code: "explicit-only", reason: `runs only with --runner '${modelRef(model)}'` };
  if (!model.roles.includes(role)) return { code: "role", reason: `not configured as a ${role}` };
  if (!canLaunch(model.cli, role)) return { code: "capability", reason: `${model.cli} has no read-only mode, which a ${role} needs` };
  const removed = role === "manager" ? [] : CLI_FACTS[model.cli].readLacks;
  const lacking = [...config.roles[role].requires, ...request.require].filter((c) => !model.capabilities.has(c) || removed.includes(c));
  if (lacking.length) return { code: "capability", reason: `lacks ${[...new Set(lacking)].join(", ")}` };
  if (request.excludeFamilies.includes(model.family)) return { code: "family", reason: `the caller excluded the ${model.family} family` };
  if (config.familyDiversity === "require" && model.family === request.sessionFamily) {
    return { code: "family", reason: `same family as the session (${model.family}), and family_diversity is "require"` };
  }
  return null;
}

export function resolveAvailability(
  model: Model,
  health: Health,
  { runner, minQuota, exhausted }: Pick<Request, "runner" | "minQuota" | "exhausted">,
): Blocked | Usable {
  switch (health.state) {
    case "missing":
      return { code: "missing", reason: `${model.cli} is not installed` };
    case "unauthenticated":
      return { code: "unauthenticated", reason: `not signed in. Run: ${CLI_FACTS[model.cli].login}` };
    case "unavailable":
      return { code: "unavailable", reason: health.reason };
    case "offline":
      if (!runner) return { code: "offline", reason: health.reason };
      return { code: null, model: model.key, quota: { state: "unknown", reason: health.reason }, notes: [`${health.reason}, and the run starts it, which can bill`] };
    case "ready": {
      const found = resolveModel(model, health, runner);
      if (!found) return { code: "model-missing", reason: `${model.cli} does not offer a model that matches "${model.key}"` };
      const { quota } = found;
      const isReported = isListed(model, exhausted);
      if (isReported && quota.state === "unknown") return { code: "exhausted", reason: "the caller saw it run out" };
      if (quota.state === "unknown") return { code: null, ...found, notes: [`quota unknown: ${quota.reason}`] };
      const least = tightest(quota.windows);
      const percent = Math.floor(least);
      const below = quota.windows.filter((w) => w.remaining <= 0 || w.remaining < minQuota);
      const low = isReported && below.length === 0 ? quota.windows.filter((w) => w.remaining === least) : below;
      const week = weeklyLeft(quota);
      if (low.length === 0) return { code: null, ...found, notes: [`${percent}% quota left${week === null ? "" : `, ${Math.floor(week)}% of the week`}`] };
      const resets = low.map((w) => w.resetsAt);
      return {
        code: "exhausted",
        reason: isReported ? "the caller saw it run out" : least <= 0 ? "no quota left" : `${percent}% quota left, under the ${minQuota}% minimum`,
        resetsAt: resets.includes(null) ? null : (resets.sort().at(-1) ?? null),
      };
    }
  }
}

function resolveModel(model: Model, health: Extract<Health, { state: "ready" }>, runner: string | null): { model: string; quota: Quota } | null {
  if (model.key === "default") return { model: "default", quota: health.quota };
  const pinned = runner ? splitRunner(runner).model : null;
  const wanted = pinned && pinned !== model.key ? pinned : model.key;
  if (model.siblings.includes(wanted)) return null;
  if (!health.models) return /[*?{]/.test(wanted) ? null : { model: wanted, quota: health.quota };
  const offered = health.models.find(({ id }) => id === wanted) ?? health.models.find(({ id }) => matchesKey(wanted, id) && !model.siblings.includes(id));
  return offered ? { model: offered.id, quota: offered.quota } : null;
}

const tightest = (windows: readonly { readonly remaining: number }[]) => Math.min(...windows.map((w) => w.remaining));

const weeklyLeft = (quota: Quota): number | null => {
  const weeks = quota.state === "known" ? quota.windows.filter((w) => w.isWeekly) : [];
  return weeks.length ? tightest(weeks) : null;
};
/** The place of a candidate whose weekly limit is unknown: after one with more than half of its week left, before one with less. */
const UNKNOWN_WEEK = 50;

/** Compared in order. Lower wins. */
const CRITERIA: readonly { readonly name: string; readonly value: (c: Candidate) => number }[] = [
  { name: "a better rank for the role", value: (c) => c.rank },
  { name: "more weekly limit left, times its capacity", value: (c) => -(c.weekly ?? UNKNOWN_WEEK) * c.config.capacity },
  { name: "a different family than the session", value: (c) => (c.isSessionFamily ? 1 : 0) },
  { name: "more quota left (unknown comes after known)", value: (c) => (c.remaining === null ? 1 : -c.remaining) },
];

function compare(a: Candidate, b: Candidate): number {
  for (const { value } of CRITERIA) {
    const [x, y] = [value(a), value(b)];
    if (x !== y) return x < y ? -1 : 1;
  }
  return modelRef(a.config) < modelRef(b.config) ? -1 : 1;
}

function rankOf(model: Model, rank: readonly string[]): number {
  const exact = rank.indexOf(modelRef(model));
  const index = exact >= 0 ? exact : rank.indexOf(model.provider);
  return index >= 0 ? index : Infinity;
}

/** Pure: the same config, request and health always give the same selection. */
export function select(config: Config, request: Request, health: ReadonlyMap<Cli, Health>): Selection {
  const { runner, sessionFamily } = request;
  const isDiverse = config.familyDiversity !== "off";
  const excluded: Exclusion[] = [];
  const candidates: Candidate[] = [];

  for (const model of config.models) {
    const subject = { provider: model.provider, cli: model.cli, model: model.key, family: model.family };
    const state =
      blockedByConfig(config, request, model) ??
      resolveAvailability(model, health.get(model.cli) ?? { state: "unavailable", reason: "it was not probed" }, request);
    if (state.code !== null) {
      excluded.push({ ...subject, code: state.code, reason: state.reason, resetsAt: state.resetsAt ?? null });
      continue;
    }
    candidates.push({
      config: model,
      pick: { ...subject, model: state.model, quota: state.quota },
      notes: state.notes,
      isSessionFamily: isDiverse && model.family === sessionFamily,
      rank: rankOf(model, config.roles[request.role].rank),
      remaining: state.quota.state === "known" ? tightest(state.quota.windows) : null,
      weekly: weeklyLeft(state.quota),
    });
  }

  const picked: Candidate[] = [];
  for (const candidate of candidates.sort(compare)) {
    const [best] = picked;
    if (!best) {
      picked.push(candidate);
      continue;
    }
    const reason = picked.some((p) => p.pick.family === candidate.pick.family)
      ? `${candidate.pick.family} already has a pick, and ${whyFirst(picked.find((p) => p.pick.family === candidate.pick.family) ?? best, candidate)}`
      : picked.length >= request.count
        ? whyFirst(picked.at(-1) ?? best, candidate)
        : candidate.isSessionFamily
          ? "same family as the session, and another family is available"
          : null;
    if (reason === null) picked.push(candidate);
    else excluded.push({ provider: candidate.pick.provider, cli: candidate.pick.cli, model: candidate.pick.model, family: candidate.pick.family, code: "outranked", reason, resetsAt: null });
  }

  const resets = excluded.flatMap((e) => (e.code === "exhausted" && e.resetsAt ? [e.resetsAt] : []));
  const families = new Set(config.models.map((m) => m.family));
  const isUnknownFamily = sessionFamily !== null && !families.has(sessionFamily);
  return {
    role: request.role,
    exclusiveRunner: runner,
    selected: picked.map((c) => ({ ...c.pick, command: launchCommand(c.pick.cli, request.role, c.pick.model, runner), reasons: reasonsFor(c, request, isDiverse) })),
    excluded,
    retryAt: picked.length ? null : (resets.sort().at(0) ?? null),
    warnings: isUnknownFamily ? [`the session family "${sessionFamily}" is not a configured family (${[...families].join(", ")})`] : [],
  };
}

function whyFirst(winner: Candidate, loser: Candidate): string {
  const decisive = CRITERIA.find(({ value }) => value(winner) !== value(loser));
  return `${winner.pick.provider}/${winner.pick.model} has ${decisive?.name ?? "the same score and comes first by name"}`;
}

function reasonsFor(candidate: Candidate, { runner, role, sessionFamily }: Request, isDiverse: boolean): string[] {
  const { family } = candidate.pick;
  return [
    ...(runner ? [`the caller named ${runner}`] : []),
    ...(isDiverse && sessionFamily
      ? [candidate.isSessionFamily ? `same family as the session (${family}): no eligible model of another family comes before it` : `the ${family} family differs from the session's ${sessionFamily}`]
      : []),
    Number.isFinite(candidate.rank) ? `rank ${candidate.rank + 1} for ${role}` : `no rank set for ${role}`,
    ...candidate.notes,
    ...(candidate.config.capacity === 1 ? [] : [`capacity ${candidate.config.capacity}`]),
  ];
}
