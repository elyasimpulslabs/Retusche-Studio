# Baut plugin/js/engine.js (IIFE für UXP) aus src/engine.js (ES Modul, gleiche Engine wie die App)
import re, pathlib
here = pathlib.Path(__file__).parent
src = (here / "src/engine.js").read_text()
names = re.findall(r'^export (?:function|const) (\w+)', src, re.M)
body = re.sub(r'^export ', '', src, flags=re.M)
out = "/* Retusche Studio Engine (Photoshop Panel). © 2026 Elyas Saciri (Ervin Saciri). Gleiche Engine wie die App. */\n(function () {\n" + body + "\nwindow.RSEngine = { " + ", ".join(names) + " };\n})();\n"
(here / "plugin/js/engine.js").write_text(out)
print("engine gebaut:", len(names), "Funktionen")
