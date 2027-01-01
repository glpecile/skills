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

/** The limit messages of codex, claude, opencode and the APIs behind it. */
const LIMIT = "hit your [a-z0-9 -]*limit|usage limit reached|quota exceeded|insufficient_quota|out of (extra usage|(usage )?credits)";

/** Reports the quota limit when the CLI fails and the end of its `log` has a limit message. Keeps the exit code. */
const reported = (log: string, run: Launch): Launch => (model) => `${run(model)}
code=$?
[ $code -eq 0 ] && exit 0
for _ in 1 2 3; do
  tail -n 5 ${log} | grep -qiE '${LIMIT}' && echo "STOPPED: quota" && break
  sleep 1
done
exit $code`;

/** Codex writes its errors to stderr. This also copies them to a log. */
const codex = (flags: string) =>
  reported('"$OUT_FILE.log"', (model) => `: > "$OUT_FILE.log"
codex exec ${flags}${modelFlag("-m", model)} -o "$OUT_FILE" - ${STDIN} 2> >(tee "$OUT_FILE.log" >&2)`);
const toOutFile = (run: Launch) => reported('"$OUT_FILE"', run);
/** Gives the run a session id and saves it, so that `providers usage` finds its transcript. */
const claude = (flags: string) =>
  toOutFile((model) => `id=$(uuidgen | tr 'A-Z' 'a-z')
echo "$id" > "$OUT_FILE.session"
claude -p \${id:+--session-id "$id"}${modelFlag("--model", model)} ${flags} > "$OUT_FILE" ${STDIN}`);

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
    ship: codex("-s danger-full-access"),
    read: codex("-s read-only --ephemeral"),
  },
  agy: { ship: agy("--dangerously-skip-permissions"), read: agy(`--sandbox --add-dir ${FOLDER}`) },
  claude: {
    ship: claude("--permission-mode bypassPermissions"),
    read: claude(`--tools "Read,Grep,Glob" --strict-mcp-config --setting-sources user --add-dir ${FOLDER}`),
  },
  opencode: {
    ship: toOutFile((model) => `opencode run --auto${modelFlag("-m", model)} > "$OUT_FILE" 2>&1 ${STDIN}`),
    read: toOutFile((model) => `OPENCODE_DISABLE_PROJECT_CONFIG=1 OPENCODE_CONFIG_CONTENT=${quote(READER)} opencode run --standalone --agent reader${modelFlag("-m", model)} > "$OUT_FILE" 2>&1 ${STDIN}`),
  },
  qwarm: { ship: toOutFile(() => `qwarm ${PROMPT} > "$OUT_FILE" 2>&1 </dev/null`), read: null },
};

const launchFor = (cli: Cli, role: Role) => (role === "manager" ? LAUNCHES[cli].ship : LAUNCHES[cli].read);

export const canLaunch = (cli: Cli, role: Role) => launchFor(cli, role) !== null;

export function launchCommand(cli: Cli, role: Role, model: string, runner: string | null): string {
  const launch = launchFor(cli, role);
  if (!launch) throw new Error(`${cli} has no command for ${role}`);
  return [': "${PROMPT_FILE:?}" "${OUT_FILE:?}"', ...(runner ? [`export PROVIDERS_RUNNER=${quote(runner)}`] : []), launch(model)].join("\n");
}
