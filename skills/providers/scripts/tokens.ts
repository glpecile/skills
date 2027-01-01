import { Glob } from "bun";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isTable, type Cli } from "./schema.ts";

/** What a run spent, its subagents included. `input` leaves out the tokens that came from a cache. */
export interface Tokens {
  readonly input: number | null;
  readonly cached: number | null;
  readonly output: number | null;
  readonly total: number;
}
type Env = Readonly<Record<string, string | undefined>>;

const text = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/;
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

const rows = (path: string) =>
  text(path)
    .split("\n")
    .flatMap((line) => {
      try {
        const row: unknown = JSON.parse(line);
        return isTable(row) ? [row] : [];
      } catch {
        return [];
      }
    });

function sum(parts: readonly { input: number; cached: number; output: number }[]): Tokens | null {
  if (parts.length === 0) return null;
  const add = (key: "input" | "cached" | "output") => parts.reduce((n, p) => n + p[key], 0);
  const [input, cached, output] = [add("input"), add("cached"), add("output")];
  return { input, cached, output, total: input + cached + output };
}

/** Claude Code writes a message several times while it grows. The last one counts. */
function claude(out: string, env: Env): Tokens | null {
  const id = ID.exec(text(`${out}.session`))?.[0];
  const projects = join(env.CLAUDE_CONFIG_DIR ?? join(env.HOME ?? homedir(), ".claude"), "projects");
  if (!id || !existsSync(projects)) return null;
  const messages = new Map<unknown, { input: number; cached: number; output: number }>();
  const files = [`*/${id}.jsonl`, `*/${id}/subagents/**/*.jsonl`].flatMap((glob) => [...new Glob(glob).scanSync({ cwd: projects, dot: true })]);
  for (const file of files)
    for (const { type, message } of rows(join(projects, file))) {
      if (type !== "assistant" || !isTable(message) || !isTable(message.usage)) continue;
      const u = message.usage;
      messages.set(message.id, { input: count(u.input_tokens) + count(u.cache_creation_input_tokens), cached: count(u.cache_read_input_tokens), output: count(u.output_tokens) });
    }
  return sum([...messages.values()]);
}

/** The log names each conversation of the run. */
function agy(out: string, env: Env): Tokens | null {
  const ids = new Set([...text(`${out}.log`).matchAll(new RegExp(`conversation[ =](${ID.source})`, "gi"))].flatMap((m) => m[1] ?? []));
  const transcript = (id: string) => join(env.HOME ?? homedir(), ".gemini/antigravity-cli/brain", id, ".system_generated/logs/transcript_full.jsonl");
  return sum(
    [...ids]
      .flatMap((id) => rows(transcript(id)))
      .filter((r) => typeof r.output_tokens === "number")
      .map((r) => ({ input: count(r.input_tokens), cached: count(r.cache_read_tokens), output: count(r.output_tokens) })),
  );
}

function codex(out: string): Tokens | null {
  const total = [...text(`${out}.log`).matchAll(/^tokens used\n([\d,]+)$/gm)].at(-1)?.[1];
  return total ? { input: null, cached: null, output: null, total: Number(total.replaceAll(",", "")) } : null;
}

/** What the run that wrote `out` spent, or null when its CLI does not tell. */
export function tokensOf(cli: Cli, out: string, env: Env): Tokens | null {
  switch (cli) {
    case "claude":
      return claude(out, env);
    case "agy":
      return agy(out, env);
    case "codex":
      return codex(out);
    default:
      return null;
  }
}
