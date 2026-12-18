---
name: sort-order
max_turns: 10
allowed_tools: [Read, Write, Skill]
---

Clean up the comments in this file. Write the result to `order.ts` in the working directory. Then give me a short report of what you changed.

```ts
export function dedupe(xs: number[]): number[] {
  // sort first: the dedupe below only drops neighbours, so it needs sorted input
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted.filter((x, i) => i === 0 || x !== sorted[i - 1]);
}
```
