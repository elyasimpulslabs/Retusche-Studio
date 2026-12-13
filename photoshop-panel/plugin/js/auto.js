/*
 * Retusche Studio Panel, Auto Retusche. © 2026 Elyas Saciri (Ervin Saciri).
 * Liest das Bild aus Photoshop, erkennt Gesichter (68 Punkte, läuft lokal),
 * rechnet mit der Retusche Studio Engine und legt das Ergebnis als Ebenen mit Masken an.
 * Ein Klick = ein Protokollschritt.
 */
(function () {
  const { app, core, action, imaging, constants } = require("photoshop");
  const uxp = require("uxp");
  const E = window.RSEngine;
  const $ = (id) => document.getElementById(id);
  const GROUP = "Retusche Studio Auto";

  /* ---------- Regler ---------- */
  const SL = [
    ["blemish", "Pickel & Mitesser", 70, 0, 100],
    ["marks", "Dunkle Flecken", 70, 0, 100],
    ["hair", "Einzelne Haare auf Haut", 80, 0, 100],
    ["blemFade", "Deckkraft Reparatur", 100, 0, 100],
    ["skin", "Haut glätten (Mitten)", 50, 0, 100],
    ["texture", "Struktur (Poren)", 100, 0, 150],
    ["tone", "Hautton angleichen", 65, 0, 100],
    ["uniform", "Farbe vereinheitlichen", 25, 0, 100],
    ["undereye", "Augenringe aufhellen", 40, 0, 100],
    ["eyes", "Augen", 20, 0, 100],
    ["teeth", "Zähne", 45, 0, 100],
    ["sharpen", "Schärfe", 20, 0, 100]
  ];
  const DEF = {}; SL.forEach((s) => (DEF[s[0]] = s[2]));
  const SOFT = { blemish: 55, marks: 50, hair: 60, undereye: 25, blemFade: 85, skin: 30, texture: 110, tone: 40, uniform: 15, eyes: 15, teeth: 30, sharpen: 15 };
  const STRONG = { blemish: 85, marks: 85, hair: 100, undereye: 60, blemFade: 100, skin: 65, texture: 95, tone: 80, uniform: 35, eyes: 25, teeth: 55, sharpen: 25 };
  let V = Object.assign({}, DEF);
  try { const s = JSON.parse(localStorage.getItem("rs_auto") || "null"); if (s) V = Object.assign(V, s); } catch (e) { /* egal */ }

  function buildSliders() {
    const box = $("autoSliders"); box.innerHTML = "";
    for (const [k, label, , min, max] of SL) {
      const row = document.createElement("div"); row.className = "row";
      const l = document.createElement("span"); l.textContent = label;
      const v = document.createElement("span"); v.className = "val"; v.id = "av_" + k; v.textContent = V[k] + " %";
      row.appendChild(l); row.appendChild(v);
      const s = document.createElement("sp-slider"); s.setAttribute("min", min); s.setAttribute("max", max); s.setAttribute("value", V[k]); s.className = "wide"; s.id = "as_" + k;
      s.addEventListener("input", (ev) => { V[k] = Math.round(Number(ev.target.value)); $("av_" + k).textContent = V[k] + " %"; save(); });
      box.appendChild(row); box.appendChild(s);
    }
  }
  function setAll(obj) { V = Object.assign({}, DEF, obj); save(); buildSliders(); }
  function save() { try { localStorage.setItem("rs_auto", JSON.stringify(V)); } catch (e) { /* egal */ } }

  function status(msg, kind) { const el = $("a_status"); el.textContent = msg; el.className = "status" + (kind ? " " + kind : ""); }
  function progress(p) { $("a_bar").style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + "%"; }
  const tick = () => new Promise((r) => setTimeout(r, 0));

  /* ---------- Gesichtserkennung (lokal, ohne Grafikkarte) ---------- */
  let faceReady = null;
  async function readPluginFile(path, binary) {
    const folder = await uxp.storage.localFileSystem.getPluginFolder();
    const f = await folder.getEntry(path);
    return f.read({ format: binary ? uxp.storage.formats.binary : uxp.storage.formats.utf8 });
  }
  async function loadNet(net, name) {
    const tf = window.faceapi.tf;
    const man = JSON.parse(await readPluginFile("models/face/" + name + "-weights_manifest.json", false));
    const parts = [];
    let total = 0;
    for (const p of man[0].paths) { const b = new Uint8Array(await readPluginFile("models/face/" + p, true)); parts.push(b); total += b.length; }
    const all = new Uint8Array(total); let o = 0; for (const b of parts) { all.set(b, o); o += b.length; }
    const specs = []; man.forEach((g) => g.weights.forEach((w) => specs.push(w)));
    await net.loadFromWeightMap(tf.io.decodeWeights(all.buffer, specs));
  }
  function loadFace() {
    if (!faceReady) faceReady = (async () => {
      const fa = window.faceapi;
      if (!fa) throw new Error("Gesichtserkennung nicht geladen");
      await fa.tf.setBackend("cpu"); await fa.tf.ready();
      await loadNet(fa.nets.ssdMobilenetv1, "ssd_mobilenetv1_model");
      await loadNet(fa.nets.faceLandmark68Net, "face_landmark_68_model");
      return fa;
    })().catch((e) => { faceReady = null; throw e; });
    return faceReady;
  }
  async function detectFaces(img) {
    const fa = await loadFace(), tf = fa.tf;
    const small = E.downscaleImage(img, 1280);
    const t = tf.tensor3d(small.data, [small.h, small.w, 3], "int32");
    const res = await fa.detectAllFaces(t, new fa.SsdMobilenetv1Options({ minConfidence: 0.42, maxResults: 12 })).withFaceLandmarks();
    t.dispose();
    const k = img.w / small.w;
    return res.map((r) => r.landmarks.positions.map((p) => [p.x * k, p.y * k]))
      .filter((l) => Math.hypot(l[16][0] - l[0][0], l[16][1] - l[0][1]) > 40)
      .sort((a, b) => Math.hypot(b[16][0] - b[0][0], b[16][1] - b[0][1]) - Math.hypot(a[16][0] - a[0][0], a[16][1] - a[0][1]))
      .slice(0, 8);
  }

  /* ---------- Pixel lesen und schreiben ---------- */
  /* Fehler mit Schrittnamen versehen, damit man sieht, wo es hängt */
  async function step(name, fn) {
    try { return await fn(); } catch (e) { const m = (e && e.message) || String(e); throw new Error(name + ": " + m); }
  }
  /* Bild lesen. Photoshop lehnt je nach Bild manche Anfragen ab (z. B. Fehler -32005 bei 16 Bit),
     darum mehrere Wege nacheinander. Ergebnis: 8 Bit Daten für die Analyse, bei 16 Bit Bildern zusätzlich 16 Bit. */
  async function readImage(doc, is16) {
    const nat = is16 ? 16 : 8, errs = [];
    const tries = [
      ["Gesamtbild", { componentSize: nat }],
      ["Gesamtbild RGB", { componentSize: nat, colorSpace: "RGB" }],
      ["Gesamtbild Standard", {}],
      ["Gesamtbild 8 Bit", { componentSize: 8 }]
    ];
    try {
      const vis = (doc.layers || []).filter((l) => l.visible !== false);
      for (const l of vis.slice(0, 1).concat(vis.slice(-1))) tries.push(["Ebene " + l.name, { layerID: l.id, componentSize: nat }]);
    } catch (e) { /* egal */ }
    for (const [name, q] of tries) {
      try { return await pixelsToImage(await imaging.getPixels(Object.assign({ documentID: doc.id }, q))); }
      catch (e) { errs.push(name + ": " + ((e && e.message) || e).toString().slice(0, 60)); }
    }
    // letzter Versuch: sichtbare Ebenen stempeln, lesen, wieder löschen
    let stamp = null;
    try {
      await action.batchPlay([{ _obj: "mergeVisible", duplicate: true }], {});
      stamp = doc.activeLayers[0];
      return await pixelsToImage(await imaging.getPixels({ documentID: doc.id, layerID: stamp.id, componentSize: nat }));
    } catch (e) { errs.push("Stempel: " + ((e && e.message) || e).toString().slice(0, 60)); }
    finally { if (stamp) { try { await action.batchPlay([{ _obj: "delete", _target: [{ _ref: "layer", _id: stamp.id }] }], {}); } catch (e) { /* egal */ } } }
    throw new Error("kein Weg hat geklappt\n" + errs.join("\n"));
  }
  async function pixelsToImage(r) {
    const id = r.imageData, w = id.width, h = id.height, c = id.components, profile = id.colorProfile;
    const raw = await id.getData({ chunky: true });
    const deep = (id.componentSize || (raw instanceof Uint16Array ? 16 : 8)) > 8;
    id.dispose();
    const n = w * h, d8 = new Uint8Array(n * 3), d16 = deep ? new Uint16Array(n * 3) : null;
    for (let i = 0, j = 0, o = 0; i < n; i++, j += c, o += 3) {
      for (let k = 0; k < 3; k++) {
        const v = raw[j + (c >= 3 ? k : 0)];
        if (deep) { d16[o + k] = v; d8[o + k] = v >= 32768 ? 255 : Math.round((v * 255) / 32768); } else d8[o + k] = v;
      }
    }
    return { w, h, data: d8, data16: d16, profile, bounds: r.sourceBounds };
  }
  async function subjectMask(doc, b, w, h) {
    await action.batchPlay([{ _obj: "autoCutout", sampleAllLayers: false, _options: { dialogOptions: "dontDisplay" } }], {});
    const s = await imaging.getSelection({ documentID: doc.id });
    await action.batchPlay([{ _obj: "set", _target: [{ _ref: "channel", _property: "selection" }], to: { _enum: "ordinal", _value: "none" } }], {});
    if (!s || !s.imageData) return null;
    const sd = await s.imageData.getData({ chunky: true }), sb = s.sourceBounds;
    const sw = s.imageData.width;
    s.imageData.dispose();
    const m = new Uint8Array(w * h);
    let any = 0;
    for (let y = sb.top; y < sb.bottom; y++) {
      const yy = y - b.top; if (yy < 0 || yy >= h) continue;
      for (let x = sb.left; x < sb.right; x++) {
        const xx = x - b.left; if (xx < 0 || xx >= w) continue;
        const v = sd[(y - sb.top) * sw + (x - sb.left)]; m[yy * w + xx] = v; any |= v;
      }
    }
    return any ? { w, h, data: m } : null;
  }
  async function makeLayer(doc, name) {
    await action.batchPlay([{ _obj: "make", _target: [{ _ref: "layer" }], using: { _obj: "layer", name } }], {});
    const l = doc.activeLayers[0]; l.name = name; return l;
  }
  async function putRGB(doc, layer, buf, w, h, b, profile) {
    const opts = { width: w, height: h, components: 3, colorSpace: "RGB", chunky: true };
    if (profile) opts.colorProfile = profile;
    const id = await imaging.createImageDataFromBuffer(buf, opts);
    await imaging.putPixels({ documentID: doc.id, layerID: layer.id, imageData: id, replace: true, targetBounds: { left: b.left, top: b.top } });
    id.dispose();
  }
  async function putMask(doc, layer, m8, w, h, b) {
    await action.batchPlay([{ _obj: "select", _target: [{ _ref: "layer", _id: layer.id }], makeVisible: false }], {});
    await action.batchPlay([{ _obj: "make", new: { _class: "channel" }, at: { _ref: "channel", _enum: "channel", _value: "mask" }, using: { _enum: "userMaskEnabled", _value: "revealAll" } }], {});
    const id = await imaging.createImageDataFromBuffer(m8, { width: w, height: h, components: 1, colorSpace: "Grayscale", colorProfile: "Gray Gamma 2.2", chunky: true });
    await imaging.putLayerMask({ documentID: doc.id, layerID: layer.id, kind: "user", imageData: id, replace: true, targetBounds: { left: b.left, top: b.top } });
    id.dispose();
  }
  /* Maske: wo sich Stufe b von Stufe a unterscheidet, weich auslaufend */
  function diffMask(a, b, w, h) {
    const n = w * h, f = new Float32Array(n);
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const d = Math.max(Math.abs(a[o] - b[o]), Math.abs(a[o + 1] - b[o + 1]), Math.abs(a[o + 2] - b[o + 2]));
      f[i] = d > 0 ? Math.min(1, 0.35 + d / 8) : 0;
    }
    const g = E.gauss(f, w, h, 2);
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) m[i] = Math.min(255, Math.round(Math.max(f[i], g[i] * 1.6) * 255));
    return m;
  }
  /* 16 Bit Dokument: nur die Änderung aus 8 Bit auf das 16 Bit Original übertragen (Verläufe bleiben sauber) */
  function up16(r8) { const o = new Uint16Array(r8.length); for (let i = 0; i < r8.length; i++) o[i] = Math.round((r8[i] * 32768) / 255); return o; }
  function to16(o16, o8, r8) {
    const out = new Uint16Array(o16.length);
    for (let i = 0; i < o16.length; i++) { const d = r8[i] - o8[i]; out[i] = d === 0 ? o16[i] : Math.max(0, Math.min(32768, Math.round(o16[i] + d * 128.5))); }
    return out;
  }

  /* ---------- Ablauf ---------- */
  async function run() {
    const doc = pickDoc();
    if (!doc) { status("Kein Bild ausgewählt. Oben ein Bild wählen oder von der Festplatte öffnen.", "err"); return; }
    if (doc.mode !== constants.DocumentMode.RGB) { status("Bitte zuerst in RGB umwandeln (Bild > Modus > RGB).", "err"); return; }
    const is16 = doc.bitsPerChannel === constants.BitsPerChannelType.SIXTEEN;
    if (doc.bitsPerChannel === constants.BitsPerChannelType.THIRTYTWO) { status("32 Bit wird nicht unterstützt. Bitte 16 oder 8 Bit.", "err"); return; }
    const useSubject = $("a_subject").checked, split = $("a_split").checked, keepMoles = $("a_moles").checked;
    const t0 = Date.now();
    $("a_run").setAttribute("disabled", "true");
    progress(0.02);
    try {
      status("Gesichtserkennung wird geladen …");
      await loadFace();
      let info = "";
      await core.executeAsModal(async (exec) => {
        const rep = (p, msg) => { progress(p); if (msg) status(msg); try { exec.reportProgress({ value: Math.min(0.99, p), commandName: msg || "Retusche Studio" }); } catch (e) { /* egal */ } };
        try { if (!app.activeDocument || app.activeDocument.id !== doc.id) app.activeDocument = doc; } catch (e) { /* bleibt */ }
        rep(0.05, "Bild wird gelesen …");
        const IMG = await step("Bild lesen", () => readImage(doc, is16));
        const sid = await exec.hostControl.suspendHistory({ documentID: doc.id, name: "Retusche Studio Auto" });
        let ok = false;
        try {
          const img8 = IMG, img16 = IMG.data16 ? { data: IMG.data16 } : null;
          const b = img8.bounds, w = img8.w, h = img8.h;
          const full = { w, h, data: img8.data, k: 1 };
          await tick();
          rep(0.15, "Gesichter werden erkannt …");
          const lms = await detectFaces(full);
          if (!lms.length) throw new Error("Kein Gesicht erkannt. Für sehr kleine Gesichter vorher zuschneiden.");
          let ext = null;
          if (useSubject) {
            rep(0.25, "Person wird abgegrenzt (Photoshop KI) …");
            try { ext = await subjectMask(doc, b, w, h); } catch (e) { console.warn("Motiv auswählen", e); }
          }
          rep(0.32, "Haut wird analysiert …"); await tick();
          const faces = lms.map((l, i) => E.analyzeFace(full, l, i, ext));
          let spots = 0;
          for (const F of faces) { F.keepMoles = keepMoles; E.updateBlemishes(F, V.blemish / 100, [], V.marks / 100); spots += F.count + F.countP; }
          const G = { noise: E.estimateNoise(full), longEdge: Math.max(w, h) };
          const base = { strokes: [], restores: [], spots: [], denoise: 0, detail: 0, exposure: 0, contrast: 0, warmth: 0, blemish: 0, marks: 0, blemFade: 100, texture: 100, skin: 0, tone: 0, uniform: 0, eyes: 0, teeth: 0, sharpen: 0 };
          const P1 = Object.assign({}, base, { blemish: V.blemish, marks: V.marks, blemFade: V.blemFade, hair: V.hair });
          const P2 = Object.assign({}, P1, { skin: V.skin, texture: V.texture, tone: V.tone, uniform: V.uniform, undereye: V.undereye });
          const P3 = Object.assign({}, P2, { eyes: V.eyes, teeth: V.teeth, sharpen: V.sharpen });
          const stages = split
            ? [["1 Pickel, Flecken & Haare", P1, 0.4], ["2 Haut, Hautton & Augenringe", P2, 0.58], ["3 Augen, Zähne & Schärfe", P3, 0.76]]
            : [["Retusche", P3, 0.6]];
          // Gruppe ganz oben
          await action.batchPlay([{ _obj: "select", _target: [{ _ref: "layer", _id: doc.layers[0].id }], makeVisible: false }], {});
          const group = await step("Gruppe anlegen", () => doc.createLayerGroup({ name: GROUP }));
          if (doc.layers[0].id !== group.id) group.move(doc.layers[0], constants.ElementPlacement.PLACEBEFORE);
          let prev = full.data;
          for (const [name, P, p] of stages) {
            rep(p - 0.12, "Rechne: " + name + " …"); await tick();
            const r8 = E.renderFull(full, P, faces, G);
            rep(p, "Ebene wird angelegt: " + name + " …"); await tick();
            await action.batchPlay([{ _obj: "select", _target: [{ _ref: "layer", _id: group.id }], makeVisible: false }], {});
            const layer = await step("Ebene anlegen", () => makeLayer(doc, name));
            const kids = group.layers.filter((l) => l.id !== layer.id);
            if (!kids.length) layer.move(group, constants.ElementPlacement.PLACEINSIDE);
            else layer.move(kids[0], constants.ElementPlacement.PLACEBEFORE);
            await step("Pixel schreiben", () => putRGB(doc, layer, img16 ? to16(img16.data, img8.data, r8) : is16 ? up16(r8) : r8, w, h, b, img8.profile));
            try { await putMask(doc, layer, diffMask(prev, r8, w, h), w, h, b); } catch (e) { console.warn("Maske", e); }
            prev = r8;
          }
          const hairs = faces.reduce((a, F) => a + (F.hair && F.hair.count ? F.hair.count : 0), 0);
          info = `${faces.length === 1 ? "1 Gesicht" : faces.length + " Gesichter"}, ${spots} Stellen, ${hairs} Haare${ext ? ", Person abgegrenzt" : ""}`;
          ok = true;
        } finally {
          await exec.hostControl.resumeHistory(sid, ok);
        }
      }, { commandName: "Retusche Studio Auto" });
      progress(1);
      status(`Fertig in ${Math.round((Date.now() - t0) / 1000)} s: ${info}.\nDeckkraft und Masken der Ebenen kannst du frei anpassen. Ein Schritt zurück mit Cmd+Z.`, "ok");
    } catch (e) {
      progress(0);
      console.error(e);
      status("Abgebrochen, nichts verändert:\n" + (e.message || e), "err");
    } finally {
      $("a_run").removeAttribute("disabled");
    }
  }

  /* ---------- Bild auswählen ---------- */
  let selDocId = null;
  function pickDoc() {
    const docs = Array.from(app.documents || []);
    return docs.find((d) => d.id === selDocId) || app.activeDocument || docs[0] || null;
  }
  function refreshDocs() {
    const box = $("d_list"); if (!box) return;
    const docs = Array.from(app.documents || []);
    if (!docs.find((d) => d.id === selDocId)) selDocId = app.activeDocument ? app.activeDocument.id : (docs[0] ? docs[0].id : null);
    const key = docs.map((d) => d.id + ":" + d.title).join("|") + "#" + selDocId;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = "";
    if (!docs.length) { const e = document.createElement("div"); e.className = "empty"; e.textContent = "Kein Bild offen."; box.appendChild(e); return; }
    for (const d of docs) {
      const row = document.createElement("div");
      row.className = "doc" + (d.id === selDocId ? " sel" : "");
      const dot = document.createElement("span"); dot.className = "dot";
      const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = d.title;
      row.appendChild(dot); row.appendChild(nm);
      row.addEventListener("click", async () => {
        selDocId = d.id; refreshDocs();
        try { await core.executeAsModal(async () => { app.activeDocument = d; }, { commandName: "Bild auswählen" }); } catch (e) { /* egal */ }
      });
      box.appendChild(row);
    }
  }
  async function openFromDisk() {
    try {
      const f = await uxp.storage.localFileSystem.getFileForOpening({ types: ["jpg", "jpeg", "png", "tif", "tiff", "psd", "psb", "arw", "cr2", "cr3", "nef", "dng", "raf", "orf", "rw2", "heic"] });
      if (!f) return;
      status("Bild wird geöffnet …");
      await core.executeAsModal(async () => { await app.open(f); }, { commandName: "Bild öffnen" });
      if (app.activeDocument) selDocId = app.activeDocument.id;
      refreshDocs();
      status("Bereit: " + (app.activeDocument ? app.activeDocument.title : "Bild") + ". Jetzt auf ▶ drücken.");
    } catch (e) { status("Bild konnte nicht geöffnet werden: " + (e.message || e), "err"); }
  }

  /* ---------- Verdrahtung ---------- */
  buildSliders();
  $("a_run").addEventListener("click", run);
  $("a_reset").addEventListener("click", () => setAll(DEF));
  $("a_soft").addEventListener("click", () => setAll(SOFT));
  $("a_strong").addEventListener("click", () => setAll(STRONG));
  $("d_open").addEventListener("click", openFromDisk);
  $("toggleSet").addEventListener("click", () => {
    const t = $("settings"); const show = t.hasAttribute("hidden");
    if (show) t.removeAttribute("hidden"); else t.setAttribute("hidden", "");
    $("toggleSet").textContent = show ? "Ausblenden" : "Einblenden";
  });
  try { action.addNotificationListener(["open", "close", "select", "make"], () => setTimeout(refreshDocs, 50)); } catch (e) { /* egal */ }
  setInterval(refreshDocs, 2000);
  refreshDocs();
  $("toggleTools").addEventListener("click", () => {
    const t = $("tools"); const show = t.hasAttribute("hidden");
    if (show) t.removeAttribute("hidden"); else t.setAttribute("hidden", "");
    $("toggleTools").textContent = show ? "Ausblenden" : "Einblenden";
  });
  // Gesichtserkennung schon im Hintergrund vorbereiten
  setTimeout(() => loadFace().catch((e) => console.warn("Gesichtserkennung", e)), 500);
})();
