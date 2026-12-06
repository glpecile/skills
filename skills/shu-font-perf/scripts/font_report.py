#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools[woff]"]
# ///
"""Print what is inside each font file. Usage: uv run font_report.py <font>..."""

import sys
from pathlib import Path

from fontTools.ttLib import TTFont

HINTING = ("cvt ", "fpgm", "prep", "cvar", "hdmx", "VDMX")


def unicode_range(codepoints):
    runs = []
    for cp in sorted(codepoints):
        if runs and cp == runs[-1][1] + 1:
            runs[-1][1] = cp
        else:
            runs.append([cp, cp])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


def features(font, tag):
    table = font[tag].table if tag in font else None
    records = table.FeatureList.FeatureRecord if table and table.FeatureList else []
    return " ".join(sorted({r.FeatureTag for r in records})) or "none"


def hinting(font):
    tables = [t.strip() for t in HINTING if t in font]
    if "glyf" in font:
        glyphs = (font["glyf"][n] for n in font.getGlyphOrder())
        programs = sum(1 for g in glyphs if getattr(g, "program", None) and g.program.getBytecode())
        if programs:
            tables.append(f"{programs} glyph programs")
    if "CFF " in font or "CFF2" in font:
        tables.append("CFF (stem hints not counted)")
    return ", ".join(tables) or "none"


def report(path):
    font = TTFont(path)
    chars = font.getBestCmap() or {}
    axes = font["fvar"].axes if "fvar" in font else []
    print(f"\n{path}")
    print(f"  bytes          {Path(path).stat().st_size}  ({font.flavor or 'uncompressed'})")
    print(f"  glyphs         {font['maxp'].numGlyphs}")
    print(f"  characters     {len(chars)}")
    print(f"  axes           {', '.join(f'{a.axisTag} {a.minValue:g}:{a.defaultValue:g}:{a.maxValue:g}' for a in axes) or 'none (static)'}")
    print(f"  GSUB           {features(font, 'GSUB')}")
    print(f"  GPOS           {features(font, 'GPOS')}")
    print(f"  hinting        {hinting(font)}")
    for name_id, label in ((0, "copyright"), (1, "family"), (4, "full name"), (6, "postscript"), (13, "license"), (16, "typo family"), (25, "ps prefix")):
        text = font["name"].getDebugName(name_id) or "-"
        print(f"  {label:<14} {text.splitlines()[0][:120]}")
    print(f"  unicode-range  {unicode_range(chars)}")


if __name__ == "__main__":
    assert unicode_range({0x41, 0x42, 0x43, 0x2026}) == "U+41-43, U+2026"
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for arg in sys.argv[1:]:
        report(arg)
