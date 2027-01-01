export const ROLES = ["manager", "reviewer", "verifier"] as const;
export const CLIS = ["codex", "agy", "claude", "opencode", "qwarm"] as const;
export const CAPABILITIES = ["headless", "tools", "subagents", "structured-output", "vision"] as const;

export type Role = (typeof ROLES)[number];
export type Cli = (typeof CLIS)[number];
export type Capability = (typeof CAPABILITIES)[number];

/** The JSON Schema subset that `check` enforces. */
export type Schema = { readonly description?: string } & (
  | { readonly type: "string"; readonly enum?: readonly string[]; readonly pattern?: string }
  | { readonly type: "number"; readonly minimum?: number; readonly maximum?: number }
  | { readonly type: "boolean" }
  | { readonly type: "null" }
  | { readonly type: "array"; readonly items: Schema }
  | {
      readonly type: "object";
      readonly properties?: { readonly [key: string]: Schema };
      readonly required?: readonly string[];
      readonly additionalProperties?: false | Schema;
      readonly propertyNames?: { readonly pattern: string };
    }
  | { readonly anyOf: readonly Schema[] }
);

type Flatten<T> = { [K in keyof T]: T[K] };
type InferProperties<P, Required> = Flatten<
  { [K in keyof P as K extends Required ? K : never]: Infer<P[K]> } & {
    [K in keyof P as K extends Required ? never : K]?: Infer<P[K]>;
  }
>;

/** The TypeScript type of the values a schema accepts. */
export type Infer<S> = S extends { anyOf: readonly (infer U)[] }
  ? Infer<U>
  : S extends { enum: readonly (infer E)[] }
    ? E
    : S extends { type: "string" }
      ? string
      : S extends { type: "number" }
        ? number
        : S extends { type: "boolean" }
          ? boolean
          : S extends { type: "null" }
            ? null
            : S extends { type: "array"; items: infer I }
              ? Infer<I>[]
              : S extends { type: "object"; properties: infer P }
                ? InferProperties<P, S extends { required: readonly (infer R)[] } ? R : never>
                : S extends { type: "object"; additionalProperties: infer A }
                  ? { [key: string]: Infer<A> }
                  : never;

export type Parsed<T> = { ok: true; value: T } | { ok: false; issues: string[] };

export function parse<const S extends Schema>(schema: S, value: unknown): Parsed<Infer<S>> {
  const issues = check(schema, value, "");
  return issues.length ? { ok: false, issues } : { ok: true, value: value as Infer<S> };
}

export const isTable = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function check(schema: Schema, value: unknown, path: string): string[] {
  const fail = (expected: string) => [`${path || "(root)"}: expected ${expected}, got ${JSON.stringify(value) ?? "nothing"}`];
  if ("anyOf" in schema) {
    const results = schema.anyOf.map((option) => check(option, value, path));
    return results.some((r) => r.length === 0) ? [] : (results.at(0) ?? []);
  }
  switch (schema.type) {
    case "string":
      if (typeof value !== "string") return fail("a string");
      if (schema.enum && !schema.enum.includes(value)) return fail(`one of ${schema.enum.join(", ")}`);
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return fail(`text matching ${schema.pattern}`);
      return [];
    case "number": {
      const { minimum = -Infinity, maximum = Infinity } = schema;
      if (typeof value !== "number" || !Number.isFinite(value)) return fail("a number");
      return value < minimum || value > maximum ? fail(`a number from ${minimum} to ${maximum}`) : [];
    }
    case "boolean":
      return typeof value === "boolean" ? [] : fail("true or false");
    case "null":
      return value === null ? [] : fail("null");
    case "array":
      return Array.isArray(value) ? value.flatMap((item, i) => check(schema.items, item, `${path}[${i}]`)) : fail("an array");
    case "object": {
      if (!isTable(value)) return fail("a table");
      const at = (key: string) => (path ? `${path}.${key}` : key);
      const known = schema.properties ?? {};
      const missing = (schema.required ?? []).filter((key) => !Object.hasOwn(value, key));
      return [
        ...missing.map((key) => `${at(key)}: required`),
        ...Object.entries(value).flatMap(([key, item]) => {
          const property = Object.hasOwn(known, key) ? known[key] : undefined;
          if (property) return check(property, item, at(key));
          if (schema.additionalProperties === false) return [`${at(key)}: unknown field (known: ${Object.keys(known).join(", ")})`];
          if (schema.propertyNames && !new RegExp(schema.propertyNames.pattern).test(key)) {
            return [`${at(key)}: the name must match ${schema.propertyNames.pattern}`];
          }
          return schema.additionalProperties ? check(schema.additionalProperties, item, at(key)) : [];
        }),
      ];
    }
  }
}

const NAME = "^[a-z0-9][a-z0-9-]*$";

const access = {
  enabled: { type: "boolean", description: "false removes it from every selection. Default: true." },
  automatic: { type: "boolean", description: "false means it runs only when --runner names it. Default: true." },
  roles: { type: "array", items: { type: "string", enum: ROLES }, description: "Roles it can fill. Default: all roles. A model's list replaces its provider's." },
} as const;

const role = {
  type: "object",
  additionalProperties: false,
  properties: {
    requires: { type: "array", items: { type: "string", enum: CAPABILITIES }, description: "Capabilities a model must have for this role." },
    rank: {
      type: "array",
      items: { type: "string" },
      description: 'Best first: "provider" or "provider/model key". Unlisted models rank last. The weekly limit left breaks ties.',
    },
  },
} as const;

export const CONFIG_SCHEMA = {
  type: "object",
  description: "Preferences for the providers CLI. Every field is optional and overlays the built-in defaults. Never put credentials here.",
  additionalProperties: false,
  properties: {
    selection: {
      type: "object",
      additionalProperties: false,
      properties: {
        min_quota: { type: "number", minimum: 0, maximum: 100, description: "Percent left in the tightest limit window. Below it, a provider counts as exhausted." },
        family_diversity: {
          type: "string",
          enum: ["prefer", "require", "off"],
          description: "prefer: another model family than the session's comes first when both have the same weekly limit left. require: the session's family is never selected. off: ignore families.",
        },
      },
    },
    roles: { type: "object", additionalProperties: false, properties: { manager: role, reviewer: role, verifier: role } satisfies Record<Role, Schema> },
    providers: {
      type: "object",
      description: "One entry per route to a set of models. Several entries can share a CLI.",
      propertyNames: { pattern: NAME },
      additionalProperties: {
        type: "object",
        additionalProperties: false,
        properties: {
          cli: { type: "string", enum: CLIS, description: "The harness that runs the models. Required for a provider that the defaults do not have." },
          ...access,
          capacity: { type: "number", minimum: 0, description: "How much work the weekly limit of this provider holds, compared with the others. 10 means ten times as much as 1. Default: 1." },
          models: {
            type: "object",
            description: 'Keyed by model id, by a glob ("gemini-*-high" takes the first match in the CLI\'s own order), or "default" for the model the CLI is set to use.',
            additionalProperties: {
              type: "object",
              additionalProperties: false,
              properties: {
                family: { type: "string", pattern: NAME, description: "Who trained the model: openai, anthropic, google, qwen. Required for a model that the defaults do not have." },
                capabilities: { type: "array", items: { type: "string", enum: CAPABILITIES }, description: "Capabilities of the model, added to those of the CLI." },
                ...access,
              },
            },
          },
        },
      },
    },
  },
} as const satisfies Schema;

export type ConfigFile = Infer<typeof CONFIG_SCHEMA>;

export const schemaJson = () =>
  `${JSON.stringify({ $schema: "http://json-schema.org/draft-07/schema#", title: "providers.toml", ...CONFIG_SCHEMA }, null, 2)}\n`;
