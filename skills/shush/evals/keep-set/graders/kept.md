---
type: regex
pattern: "^(?=.*Copyright 2026 Acme Inc)(?=.*TODO\\(HU-42\\))(?=.*eslint-disable-next-line @typescript-eslint/no-explicit-any)(?=.*const value = String\\(raw\\)\\.trim\\(\\);)"
match: contains
flags: s
target: {source: file, path: keep.ts}
---
