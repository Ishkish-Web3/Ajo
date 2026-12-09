#!/usr/bin/env python3
"""Builds dist/ajo-preview.html: the whole app in one file.

CSS and scripts are inlined and the app icon is embedded as a data URI.
Usage:  python3 scripts/build-preview.py [output-path]
"""
import base64
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist" / "ajo-preview.html"
out.parent.mkdir(parents=True, exist_ok=True)

html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "css" / "styles.css").read_text(encoding="utf-8")
icon = base64.b64encode((root / "assets" / "icon-192.png").read_bytes()).decode()
icon_uri = "data:image/png;base64," + icon

# inline the stylesheet
html = html.replace('<link rel="stylesheet" href="css/styles.css">', "<style>\n" + css + "\n</style>")

# inline each local script, in order
def inline_script(match):
    src = match.group(1)
    code = (root / src).read_text(encoding="utf-8").replace("</script>", "<\\/script>")
    return "<script>\n" + code + "\n</script>"

html = re.sub(r'<script src="(js/[^"]+)"></script>', inline_script, html)

# no service worker or manifest in a single file
html = re.sub(r"\s*<script>\s*if \('serviceWorker'.*?</script>", "", html, flags=re.S)
html = html.replace('  <link rel="manifest" href="manifest.webmanifest">\n', "")
html = html.replace('href="assets/icon-192.png"', 'href="' + icon_uri + '"')

out.write_text(html, encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size / 1024:.0f} KB)")

# ---- artifact variant: a fragment without document tags, for hosts that wrap the page themselves ----
frag = html
frag = re.sub(r"<!doctype html>\s*", "", frag, flags=re.I)
frag = re.sub(r"</?html[^>]*>", "", frag)
head = re.search(r"<head>(.*?)</head>", frag, flags=re.S)
body = re.search(r"<body>(.*?)</body>", frag, flags=re.S)
if head and body:
    h = head.group(1)
    h = re.sub(r'\s*<meta charset[^>]*>', "", h)
    h = re.sub(r'\s*<meta name="viewport"[^>]*>', "", h)
    h = re.sub(r'\s*<link rel="preconnect"[^>]*>', "", h)
    frag = h.strip() + "\n" + body.group(1).strip() + "\n"
    art = out.with_name("ajo-artifact.html")
    art.write_text(frag, encoding="utf-8")
    print(f"wrote {art} ({art.stat().st_size / 1024:.0f} KB)")
