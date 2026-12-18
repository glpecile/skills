---
type: regex
pattern: "return `<p>Hello, \\$\\{escapeHtml\\(name\\)\\}</p>`;"
match: contains
target: {source: file, path: guard.ts}
---
