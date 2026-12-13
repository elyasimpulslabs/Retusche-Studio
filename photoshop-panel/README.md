# Retusche Studio, Photoshop Panel

Ziel: **präzise Retusche.** Nur echte Störungen entfernen. Nie Hautstruktur, Form, Muttermale oder gewollte Haare verändern. Nie neue Flecken, Kanten oder Verschmierungen erzeugen.

## Aufbau
* `src/engine.js`: Engine als ES Modul. Wird mit der App geteilt, aber hier gepflegt.
* `build.py`: baut daraus `plugin/js/engine.js` (IIFE, `window.RSEngine`) für UXP.
* `plugin/`: das fertige UXP Plugin (manifest, index.html, js/auto.js, js/werkzeuge.js, face-api, Modelle).
* `tools/run.mjs <bild> <out> '{json Regler}'`: Testlauf wie im Panel (face-api CPU). Eingabe ist `bild.rgb` (RGB 8 Bit) plus `bild.json` `{w,h}`.
* `tools/reg.mjs`: Ausschnitt mit mehreren Regler Varianten rendern. Damit findet man, welcher Schritt einen Fehler macht.
* `tools/hairdbg.mjs`: Haarmaske und Landmarken ausgeben (`.hair`, `.lm.json`).
* `tools/comps.mjs <bild> <lm.json> x y`: erkannte Stellen mit Merkmalen (dA, rA, Radius) um einen Punkt auflisten.
* `tools/sim.js <bild> <out>`: das komplette Panel in einem Photoshop Mock (Ebenen, Masken, Protokollschritt).
* `decode/`: ARW mit LibRaw Wasm in headless Chromium entwickeln. LibRaw Wasm liegt unter `decode/lib`, von github.com/ybouane/LibRaw-Wasm (dist).

## Lernschleife (so wird das Add on besser)
1. **Paare finden:** Im Lightroom Katalog des Nutzers RAWs suchen, zu denen es eine eigene Photoshop Bearbeitung gibt (`*-Edit.tif` oder `*-Edit.jpg`). Diese Paare sind die Wahrheit für seinen Stil.
   * `~/Pictures/Lightroom Library.lrlibrary/<id>/originals/`
   * `~/Pictures/Lightroom/Mobile Downloads.lrdata/`
   * `~/Pictures/In Lightroom gespeicherte Fotos/`
2. RAW entwickeln, mit dem Edit ausrichten (Versatz suchen, Korrelation >0,95), Ausschnitte von Stirn, Wangen, Augen und Nase vergleichen: RAW, Add on, Edit.
3. **Abweichungen benennen.** Die Retusche des Nutzers gilt, seine Lightroom Farbstimmung ist nicht Aufgabe des Add ons.
4. Ursache mit `reg.mjs` und `comps.mjs` eingrenzen, Regel ändern. Danach immer an **allen** bisherigen Testbildern gegenprüfen: Es darf nichts schlechter werden.
5. `build.py`, `tools/sim.js` laufen lassen, Version in `plugin/manifest.json` erhöhen, ins Repo pushen.
6. Plugin Ordner auf den Mac nach `~/Pictures/Retusche Studio/RetuscheStudio/` kopieren. Der Nutzer lädt es dort mit den UXP Developer Tools (Load).

## Stil des Nutzers (bisher gelernt, Dez. 2026, Miriam RAWs)
* Pickel und kleine Flecken entfernen, Poren bleiben vollständig.
* Einzelne Härchen auf Stirn und Wange entfernen, Strähnen bleiben.
* Augenringe leicht aufhellen.
* Muttermale bleiben.
* Schatten am Nasenflügel bleibt.

## Versionen
* 2.2.2: Bild lesen vor dem Protokoll Stopp, in nativer Bittiefe, mit mehreren Wegen (Gesamtbild, RGB, Standard, 8 Bit, oberste/unterste Ebene, Stempel). Fehler -32005 trat bei einem 16 Bit TIF ohne Smartobjekt auf. Meldet bei Fehlschlag alle Wege.
* 2.2.1: Schwarz Weiß Bilder (Haut ohne Farbe über Form, Helligkeit, Struktur). Bild lesen mit Ersatzweg bei Smartobjekt Fehler -32005 (sichtbare Ebenen stempeln, lesen, löschen). Fehlermeldungen nennen den Schritt.
* 2.2.0: Oben „Bild auswählen“ (Liste der offenen Bilder plus Öffnen von der Festplatte) und großer Knopf „▶ Retusche starten“. Regler unter „Einstellungen“ eingeklappt. Das gewählte Bild bleibt Ziel, auch wenn in Photoshop ein anderes aktiv ist.
* 2.1.0: Haare auf Haut, Augenringe, Muttermalschutz, Haarlinien und dunkles Haar für die Pickelsuche gesperrt, weicher Heilungsübergang, Nasenflügelschutz.
