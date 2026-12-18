---
type: regex
pattern: "SDK types are wrong|drop after the migration|trim the input|toLowerCase"
match: not_contains
target: {source: file, path: keep.ts}
---
