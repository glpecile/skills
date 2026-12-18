---
name: keep-set
max_turns: 10
allowed_tools: [Read, Write, Skill]
---

Clean up the comments in this file. Write the result to `keep.ts` in the working directory. Then give me a short report of what you changed.

```ts
// Copyright 2026 Acme Inc. Licensed under the MIT License.

// TODO(HU-42): drop after the migration ends
export const LEGACY_PREFIX = "v1_";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the SDK types are wrong
export function parse(raw: any): string {
  // trim the input
  const value = String(raw).trim();
  // return value.toLowerCase();
  return value;
}
```
