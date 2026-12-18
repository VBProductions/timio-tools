#!/usr/bin/env python3
"""Assemble index.html from src/page_tpl.html and the JavaScript sources."""
from pathlib import Path
root = Path(__file__).resolve().parent.parent
s = root / "src"
esc = lambda t: t.replace("</script", "<\\/script")
t = (s / "page_tpl.html").read_text()
html = (t.replace("/*__TABLES__*/", "const TABLES=" + (s / "tables.json").read_text() + ";")
         .replace("/*__DECODER__*/", esc((s / "a18dec.js").read_text()))
         .replace("/*__PROCESS__*/", esc((s / "process.js").read_text()))
         .replace("/*__LABEL__*/", esc((s / "label_data.js").read_text() + (s / "label.js").read_text())))
(root / "index.html").write_text(html)
print("wrote index.html,", len(html), "bytes")
