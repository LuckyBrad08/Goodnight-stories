"""Run after any change (after narrate.py, if words changed): writes sw.js, so installed phones pick up the new version."""
import hashlib, json
from pathlib import Path
app = Path(__file__).resolve().parent.parent
files = ["index.html", "style.css", "art.js", "app.js", "stories.json", "voice.json", "manifest.webmanifest"]
files += sorted(p.relative_to(app).as_posix() for d in ("fonts", "icons") for p in (app / d).iterdir())
template = (app / "tools/sw-template.js").read_text(encoding="utf-8")
h = hashlib.sha1(template.encode())
for f in files: h.update((app / f).read_bytes())
(app / "sw.js").write_text(template.replace("__VERSION__", h.hexdigest()[:10]).replace("__FILES__", json.dumps(["./"] + files)), encoding="utf-8")
print("sw.js", h.hexdigest()[:10])
