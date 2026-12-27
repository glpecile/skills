import type { Cli, Role } from "./schema.ts";

/** Builds a bash command. It reads the prompt from $PROMPT_FILE and writes the answer to $OUT_FILE. */
type Launch = (model: string) => string;

const PROMPT = '"$(cat "$PROMPT_FILE")"';
const STDIN = '< "$PROMPT_FILE"';
/** The folder of the prompt file, which also holds the files the prompt names. */
const FOLDER = '"$(dirname "$PROMPT_FILE")"';

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
const modelFlag = (flag: string, model: string) => (model === "default" ? "" : ` ${flag} ${quote(model)}`);

/** Stops agy when its log reports the quota limit, or when the caller stops this command. */
const agy = (flags: string): Launch => (model) => `: > "$OUT_FILE.log"
agy --log-file "$OUT_FILE.log" ${flags}${modelFlag("--model", model)} -p ${PROMPT} > "$OUT_FILE" </dev/null & p=$!
trap 'kill $p 2>/dev/null' EXIT
trap 'exit 143' INT TERM
while kill -0 $p 2>/dev/null; do
  sleep 5 & wait $!
  grep -qs 'Individual quota reached' "$OUT_FILE.log" && kill $p 2>/dev/null && echo "STOPPED: quota"
done
wait $p`;

/** An opencode agent that can only read and search. */
const READER = JSON.stringify({
  agent: {
    reader: {
      mode: "primary",
      permission: { "*": "deny", read: { "*": "allow", "*.env": "deny", "*.env.*": "deny" }, grep: "allow", glob: "allow", list: "allow", external_directory: "allow" },
    },
  },
});

/** `ship` can edit, commit and push. `read` cannot edit, and is null when the CLI has no such mode. */
const LAUNCHES: Readonly<Record<Cli, { readonly ship: Launch; readonly read: Launch | null }>> = {
  codex: {
    ship: (model) => `codex exec -s danger-full-access${modelFlag("-m", model)} -o "$OUT_FILE" - ${STDIN}`,
    read: (model) => `codex exec -s read-only --ephemeral${modelFlag("-m", model)} -o "$OUT_FILE" - ${STDIN}`,
  },
  agy: { ship: agy("--dangerously-skip-permissions"), read: agy(`--sandbox --add-dir ${FOLDER}`) },
  claude: {
    ship: (model) => `claude -p --permission-mode bypassPermissions${modelFlag("--model", model)} > "$OUT_FILE" ${STDIN}`,
    read: (model) => `claude -p${modelFlag("--model", model)} --tools "Read,Grep,Glob" --strict-mcp-config --setting-sources user --add-dir ${FOLDER} > "$OUT_FILE" ${STDIN}`,
  },
  opencode: {
    ship: (model) => `opencode run --auto${modelFlag("-m", model)} > "$OUT_FILE" 2>&1 ${STDIN}`,
    read: (model) => `OPENCODE_DISABLE_PROJECT_CONFIG=1 OPENCODE_CONFIG_CONTENT=${quote(READER)} opencode run --standalone --agent reader${modelFlag("-m", model)} > "$OUT_FILE" 2>&1 ${STDIN}`,
  },
  qwarm: { ship: () => `qwarm ${PROMPT} > "$OUT_FILE" 2>&1 </dev/null`, read: null },
};

const launchFor = (cli: Cli, role: Role) => (role === "manager" ? LAUNCHES[cli].ship : LAUNCHES[cli].read);

export const canLaunch = (cli: Cli, role: Role) => launchFor(cli, role) !== null;

export function launchCommand(cli: Cli, role: Role, model: string, runner: string | null): string {
  const launch = launchFor(cli, role);
  if (!launch) throw new Error(`${cli} has no command for ${role}`);
  return [': "${PROMPT_FILE:?}" "${OUT_FILE:?}"', ...(runner ? [`export PROVIDERS_RUNNER=${quote(runner)}`] : []), launch(model)].join("\n");
}
