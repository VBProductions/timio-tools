#!/usr/bin/env python3
"""Convert Lucide SVG icons into src/label_data.js.
usage: build_icons.py path/to/lucide/icons
Each icon becomes its SVG shapes as path strings joined by '|' (drawn one by one, like the SVG)."""
import re, json, sys, os
from pathlib import Path
root = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
def f(v):
    v = float(v); return str(int(v)) if v == int(v) else "%g" % v
def conv(svg):
    out = []
    for tag, attrs in re.findall(r'<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)/?>', svg):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', attrs))
        if tag == "path": out.append(a["d"].strip())
        elif tag in ("circle", "ellipse"):
            cx, cy = float(a["cx"]), float(a["cy"])
            rx = float(a.get("r", a.get("rx"))); ry = float(a.get("r", a.get("ry")))
            out.append(f"M{f(cx-rx)} {f(cy)}a{f(rx)} {f(ry)} 0 1 0 {f(2*rx)} 0a{f(rx)} {f(ry)} 0 1 0 {f(-2*rx)} 0")
        elif tag == "line": out.append(f"M{a['x1']} {a['y1']}L{a['x2']} {a['y2']}")
        elif tag in ("polyline", "polygon"):
            p = re.findall(r'-?[\d.]+', a["points"])
            out.append("M" + "L".join(p[i] + " " + p[i+1] for i in range(0, len(p), 2)) + ("z" if tag == "polygon" else ""))
        elif tag == "rect":
            x, y, w, h = (float(a.get(k, 0)) for k in ("x", "y", "width", "height"))
            r = min(float(a.get("rx", a.get("ry", 0))), w/2, h/2)
            if r: out.append(f"M{f(x+r)} {f(y)}h{f(w-2*r)}a{f(r)} {f(r)} 0 0 1 {f(r)} {f(r)}v{f(h-2*r)}a{f(r)} {f(r)} 0 0 1 {f(-r)} {f(r)}h{f(-(w-2*r))}a{f(r)} {f(r)} 0 0 1 {f(-r)} {f(-r)}v{f(-(h-2*r))}a{f(r)} {f(r)} 0 0 1 {f(r)} {f(-r)}z")
            else: out.append(f"M{f(x)} {f(y)}h{f(w)}v{f(h)}h{f(-w)}z")
    return "|".join(out)
icons, tags = {}, {}
for p in sorted(src.glob("*.svg")):
    icons[p.stem] = conv(p.read_text())
    j = p.with_suffix(".json")
    if j.exists():
        m = json.loads(j.read_text()); tags[p.stem] = " ".join(m.get("tags", []) + m.get("categories", []))
prof = json.loads((root / "src" / "profile.json").read_text())
(root / "src" / "label_data.js").write_text(
    "const LABEL_ICONS=" + json.dumps(icons, separators=(",", ":")) + ";\nconst ICON_TAGS=" +
    json.dumps(tags, separators=(",", ":")) + ";\nconst DISC_PROFILE=" + json.dumps(prof) + ";\n")
print(len(icons), "icons")
