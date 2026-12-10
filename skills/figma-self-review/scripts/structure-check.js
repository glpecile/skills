(spec) => {
  const round = (v) => Math.round(v * 10) / 10;
  const px = (cs, ...props) => props.reduce((sum, p) => sum + parseFloat(cs[p]), 0);
  const out = [];
  const root = document.querySelector(spec.root);
  if (!root) return [{ element: "root", property: "missing", design: spec.root, built: null }];
  const r = root.getBoundingClientRect();
  if (spec.width != null && Math.abs(r.width - spec.width) > 1)
    out.push({ element: "root", property: "width", design: spec.width, built: round(r.width) });
  const clones = [];
  try {
    for (const c of spec.children || []) {
      const els = [...root.querySelectorAll(c.selector)];
      if (c.count != null && els.length !== c.count)
        out.push({ element: c.name, property: "count", design: c.count, built: els.length });
      if (!els.length) {
        if (c.count == null) out.push({ element: c.name, property: "missing", design: c.selector, built: null });
        continue;
      }
      const b = els[0].getBoundingClientRect();
      for (const [prop, built] of [["x", b.left - r.left], ["width", b.width]])
        if (c[prop] != null && Math.abs(built - c[prop]) > 1)
          out.push({ element: c.name, property: prop, design: c[prop], built: round(built) });
      if (!c.truncate) continue;
      for (const cell of els) {
        const cs = getComputedStyle(cell);
        const outer = cell.getBoundingClientRect().width - px(cs, "borderLeftWidth", "borderRightWidth");
        const inner = outer - px(cs, "paddingLeft", "paddingRight");
        const leaves = [cell, ...cell.querySelectorAll("*")].filter((e) =>
          [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
        for (const leaf of leaves) {
          const clone = leaf.cloneNode(true);
          clone.setAttribute("data-structure-check", "");
          clone.style.cssText += ";position:absolute;visibility:hidden;width:auto;max-width:none;white-space:nowrap";
          leaf.parentElement.appendChild(clone);
          clones.push(clone);
          const natural = clone.getBoundingClientRect().width - (leaf === cell ? px(cs, "borderLeftWidth", "borderRightWidth") : 0);
          const available = leaf === cell ? outer : inner;
          if (natural - available > 0.5)
            out.push({ element: `${c.name}: ${leaf.textContent.trim().slice(0, 40)}`, property: "truncation", design: round(available), built: round(natural) });
        }
      }
    }
  } finally {
    clones.forEach((n) => n.remove());
  }
  return out;
}
