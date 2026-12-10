#!/usr/bin/env bash
set -euo pipefail
dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
session="structure-check-test"
trap 'agent-browser --session "$session" close >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

cat > "$tmp/fixture.html" <<'HTML'
<html><body style="margin:0;font:16px sans-serif">
<div class="root" style="display:flex;width:400px">
  <div class="a" style="width:150px">
    <div class="item">One</div><div class="item">Two</div>
  </div>
  <div class="b" style="width:250px">
    <div class="cell" style="width:100px;padding:0 8px"><span style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">A very long label that cannot fit</span></div>
    <div class="cell" style="width:100px;padding:0 8px">Hi</div>
  </div>
</div>
</body></html>
HTML

cat > "$tmp/spec.json" <<'JSON'
{ "root": ".root", "width": 400, "children": [
  { "name": "items", "selector": ".item", "count": 3 },
  { "name": "column a", "selector": ".a", "x": 0, "width": 200 },
  { "name": "column b", "selector": ".b", "x": 150, "width": 250 },
  { "name": "cells", "selector": ".cell", "truncate": true }
] }
JSON

agent-browser --session "$session" open "file://$tmp/fixture.html" >/dev/null
agent-browser --session "$session" set viewport 400 300 >/dev/null
out="$({ printf '('; cat "$dir/structure-check.js"; printf ')('; cat "$tmp/spec.json"; printf ')'; } | agent-browser --session "$session" eval --stdin)"
left="$(agent-browser --session "$session" eval "document.querySelectorAll('[data-structure-check]').length")"

echo "$out"
jq -e 'length == 3
  and any(.[]; .element == "items" and .property == "count" and .design == 3 and .built == 2)
  and any(.[]; .element == "column a" and .property == "width" and .built == 150)
  and any(.[]; .property == "truncation" and (.element | startswith("cells: A very long")))' <<<"$out" >/dev/null
[ "$left" = "0" ] || { echo "clones left in DOM: $left"; exit 1; }
echo PASS
