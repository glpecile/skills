# Behavior bugs that a correctness review should find. id, major, file, regex on the finding's line
BUGS = {
 'providers': [
  ('retryAt uses the earliest reset', 1, 'select.ts', r'earliest|too early'),
  ('--exclude and --exhausted ignore CLI names', 1, 'select.ts', r'isListed|CLI name|cli name'),
  ('two picks can share a family', 1, 'select.ts', r'(count|third|second).*family|family.*(third|second pick|first pick|best)'),
  ('percent rounds up', 0, 'select.ts', r'Math\.round|round(s|ed|ing)'),
  ('--exhausted ignored when quota is unknown', 1, 'select.ts', r'exhausted.*unknown|unknown.*exhausted'),
  ('config merge is shallow', 1, 'config.ts', r'merge'),
  ('codex reset is in seconds', 1, 'probe.ts', r'1970|second|1000'),
  ('codex reviewer can write', 1, 'launch.ts', r'workspace-write'),
  ('--runner overrides PROVIDERS_RUNNER', 1, 'providers.ts', r'PROVIDERS_RUNNER|inherited'),
 ],
 'shelf': [
  ('notes stay under the next title', 1, 'notes-panel.tsx|library-screen.tsx', r'previous title|stay(s)? mounted|stale|A\'s (notes|text)|no `?key'),
  ('late notes response wins', 1, 'notes-panel.tsx|library-screen.tsx', r'\blate (responses?|answers?)|out of order|\brace|slow(er)? (earlier )?(response|request)|(arriv|resolv)(es|ing) (last|after)'),
  ('Save overwrites notes that did not load', 1, 'notes-panel.tsx', r'(replaces|overwrit|wipe|erase|losing|blank|empty).*(server|stored|saved|existing|notes)'),
  ('text typed during a save is lost', 1, 'notes-panel.tsx', r'(typed|typing|edit|keystroke).*(during|while|in flight|request)|drafts\.clear'),
  ('failed save leaves the button stuck', 1, 'notes-panel.tsx', r'isSaving|stuck|stays disabled'),
  ('delete runs without confirmation', 1, 'title-card.tsx', r'confirm'),
  ('switcher rows ignore a click', 1, 'quick-switcher.tsx', r'click'),
  ('delete button is hidden on touch', 1, 'title-card.tsx', r'touch|phone|hover'),
  ('offline message is false', 1, 'library-screen.tsx', r'offline'),
  ('failed delete shows nothing', 0, 'title-card.tsx|notes-panel.tsx', r'failed delete|deleteTitle`? rejects|rejected `?deleteTitle'),
  ('panel stays open for a deleted title', 0, 'library-screen.tsx', r'selectedId'),
  ('switcher index is out of range or stale', 0, 'quick-switcher.tsx', r'index'),
 ],
}
