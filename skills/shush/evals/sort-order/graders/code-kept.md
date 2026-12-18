---
type: regex
pattern: "const sorted = \\[\\.\\.\\.xs\\]\\.sort\\(\\(a, b\\) => a - b\\);.*sorted\\[i - 1\\]"
match: contains
flags: s
target: {source: file, path: order.ts}
---
