---
name: shu-font-perf
description: Shrink a site's web fonts without changing how any page looks. Use when the user asks to subset, shrink or speed up web fonts, or says "shu-font-perf" or "/shu-font-perf".
compatibility: Requires uv, and agent-browser or another headless browser that takes full-page screenshots.
---

# Shu font perf

Shu Ding's font prompt as a workflow: subset each font to what the site uses, split it in two, and prove with pixel diffs that nothing moved.

**Identical** is the rule. A visual change is a regression until the user approves it. When an optimization would change rendering, keep the site identical, and report what the change would save and what it would look like.

Three things stay as they are today:

- `font-display`.
- The fallback fonts and their order.
- The build. Font work lives in a script the user runs by hand, and its output is committed.

## 1. Measure today

Make a production build and keep it: it is the baseline for step 6.

Per font file, run the bundled report on the files the build serves:

```bash
uv run <skill-dir>/scripts/font_report.py <font>...
```

Per page, with an empty cache, record the font files and bytes it downloads and the fonts it preloads:

```js
performance.getEntriesByType('resource')
  .filter(r => /\.(woff2?|ttf|otf)(\?|$)/.test(r.name))
  .map(r => [r.name, r.encodedBodySize])
```

A cross-origin font can report 0 bytes. Read its size from the network log instead.

Check each font's license now. A commercial license often forbids subsetting: leave that font as it is, and ask the user.

Done when every served font file and one page per template have a row.

## 2. Find what the site uses

Search stylesheets, inline component styles, CSS-in-JS, utility classes, SVG text and canvas code. For each font face, list:

- **Characters.** Collect them from the built pages and the content source, and from strings that only appear at run time (errors, dates, currency, CSS `content`, both cases of text under `text-transform`). When pages show user-written or remote text, the list is never complete. Then keep every character the font covers today, and put the rest in the extended file.
- **Axis values.** Every weight, one-off overrides included: bold inside italics, `<strong>`, `<th>`, `bolder`, weight transitions, `font-variation-settings`. A font with an `opsz` axis uses it at every font size, because `font-optical-sizing` is `auto` by default. Its range is the smallest to the largest rendered size.
- **OpenType features.** The ones CSS turns on, by `font-feature-settings` or by `font-variant-*` (`tabular-nums` is `tnum`), and the ones browsers turn on by themselves: `kern liga clig calt ccmp locl mark mkmk rlig rclt rvrn`.
- **Characters CSS draws.** `hyphens: auto` draws U+2010. `text-overflow: ellipsis` and `line-clamp` draw U+2026. Neither is in the content.

Done when each face has all four lists, with the file that proves each axis value and feature.

## 3. Choose each character's file

Keep the used characters, Latin-1 (U+00A0-00FF) and Latin Extended-A (U+0100-017F). Leave CJK to system fonts if they draw it today. Walk each kept character down this tree. The first match wins.

```
Is it ASCII, U+00A0, a curly quote, a dash or U+2026? → core
Is it U+2010, and does any style use hyphens: auto? → core
Is it on more than half of the pages (a © in the footer, an arrow in the nav)? → core
Does the split change the spacing of a word in the content? → core
Default → extended
```

The fourth branch exists because the browser shapes each file on its own, so kerning and ligatures stop at the border between them. In Inter, "Té" loses its kerning when `é` is in the extended file. Check every word in the content that mixes both files: shape it whole with the source font, then shape it cut at the border (`uharfbuzz`, at each weight in use). If the advances or glyphs differ, the extended character moves to core. On a site in Spanish or French, most accented letters in use end up in core. Report the bytes that costs.

## 4. Write the script

One Python file run with `uv run`, with `fonttools[woff]` and `uharfbuzz` pinned in its inline metadata. It reads the source fonts and the content, and writes the WOFF2 files and their `unicode-range` values. Source fonts are the exact files measured in step 1, committed outside the deployed folders: a newer release of the same font can render differently.

For each font, in order:

1. **Limit the axes** with `fontTools.varLib.instancer` to the ranges in use. Fix an axis at one value only if nothing overrides it.
2. **Subset twice**, core and extended, with the features from step 2 and no hinting. Pass the feature list yourself: the default list drops `tnum` and keeps `frac`.
3. **Fix the names.** Keep the copyright (name ID 0). Drop the license text (ID 13), which can add 2 KB to each file, and commit the license as a text file next to the fonts. If the license or ID 0 declares a Reserved Font Name, rename the family in IDs 1, 3, 4, 6, 16 and 25, and in the CFF table if there is one.
4. **Write `unicode-range` from the output file's own character map.** The subsetter skips a missing character without an error, so the list you asked for can be wrong.

The header of the script says how to run it and when: new content uses a character outside the files, CSS uses a new weight, axis value or feature, or a source font changes.

Run `font_report.py` on every output file. Done when each one has the characters, axes, features and names you asked for, no hinting, and no character in both files of a font.

## 5. Wire it up

- **Family.** Declare core and extended under the same `font-family`, each with its `unicode-range`. Match the `font-weight` range to the new axis range.
- **Fallback.** A framework that generates a fallback face per font (`next/font` does) puts one between core and extended, and it draws the extended characters first. The order must be core, extended, then the fallback with today's exact metrics. Never let the tool compute fallback metrics from a subset.
- **Preload.** Preload the core file of each face the page preloads today, and no extended file. The preload URL must match the CSS URL, hash included, and needs `crossorigin`, or the font downloads twice.
- **Cache.** A font served as immutable needs a new file name when its bytes change.

## 6. Prove it

Serve the baseline from step 1 and the new build side by side, built from the same content. Cover pages with code, italics, accented characters, components with their own font settings, truncated or hyphenated text, and CJK. For any case the site lacks, say so.

1. **Find the noise.** Capture the baseline twice and diff it with itself. Freeze animations and dates until the diff is 0.
2. **Diff.** Same browser, viewport and scale. Wait for `document.fonts.ready`, capture full pages on a phone and a desktop width, and diff with `--threshold 0`: the default threshold hides small changes. Compare the `getBoundingClientRect` of every element too.
3. **Explain every difference.**

   ```
   Is the text itself different? → content change: rebuild both from the same content
   Did a box, a line break, a glyph's shape or its spacing change? → regression: fix it, go to 1
   Only edge pixels differ? → restore the full axis range and diff again
   ├── The difference goes away → sub-pixel rounding, harmless
   └── It stays → regression
   ```

4. **Measure again**, as in step 1. Each page downloads an extended file only if it shows one of its characters. For a page that downloads one without need, find the character and go back to step 3.

macOS ignores hinting, so a diff taken there cannot show what dropping it changed. If step 1 found hinting, say that Windows is not proven.

Done when every difference has a cause, no regression is left, and every page has its new byte count.

## 7. Report

- Bytes before and after, per font and per page.
- Pixel-diff results: each page, its differing pixels, and the cause.
- Each place you left the instructions, why, and the bytes it cost.
- Each optimization you held back because it changes rendering: what it saves, what it changes.
- How to rerun the script, and when.

Close with two ideas for later, and leave them undone: embed the core font in the global stylesheet, and precache the extended files after idle.
