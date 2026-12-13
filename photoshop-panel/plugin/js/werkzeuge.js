/* Manuelle Werkzeuge (Ebenen zum selbst Malen), aus Version 1 übernommen */
(function () {
/*
 * Retusche Studio  (Art Impuls)
 * UXP Panel für Photoshop 2022 (23.3) und neuer.
 * Legt Retusche Ebenen in einer Gruppe "Retusche Studio" an,
 * jede Aktion ist genau EIN Protokollschritt (Strg/Cmd+Z macht alles rückgängig).
 */
const { app, core, action, constants } = require("photoshop");

const MAIN = "Retusche Studio";
const MOD = {
  fs:    { order: 1, name: "01 Frequenztrennung" },
  spot:  { order: 2, name: "02 Unreinheiten (Reparaturpinsel)" },
  skin:  { order: 3, name: "03 Hautglättung (weiß malen)" },
  db:    { order: 4, name: "04 Dodge & Burn" },
  eyes:  { order: 5, name: "05 Augen aufhellen (weiß malen)" },
  teeth: { order: 6, name: "06 Zähne aufhellen (weiß malen)" },
  sharp: { order: 7, name: "07 Schärfen High Pass" },
  help:  { order: 8, name: "08 Hilfsebenen" }
};
const ORDER = ["fs", "spot", "skin", "db", "eyes", "teeth", "sharp", "help"];

/* ---------------- UI ---------------- */
const $ = (id) => document.getElementById(id);

function setStatus(msg, kind) {
  const el = $("status");
  el.textContent = msg;
  el.className = "status" + (kind ? " " + kind : "");
}

function readOptions() {
  const bitsIdx = $("p_bits").selectedIndex;
  const dbIdx = $("p_db").selectedIndex;
  return {
    bits: ["auto", "8", "16"][bitsIdx < 0 ? 0 : bitsIdx],
    dbMode: ["both", "curves", "gray"][dbIdx < 0 ? 0 : dbIdx],
    autoScale: $("c_auto").checked,
    rFs: Number($("s_fs").value),
    rSkin: Number($("s_skin").value),
    rSharp: Number($("s_sharp").value),
    sharpMask: $("c_sharpmask").checked
  };
}

function refreshLabels() {
  const auto = $("c_auto").checked;
  const suffix = auto ? " px (bei 6000 px)" : " px";
  $("v_fs").textContent = $("s_fs").value + suffix;
  $("v_skin").textContent = $("s_skin").value + suffix;
  $("v_sharp").textContent = $("s_sharp").value + suffix;
}

/* ---------------- batchPlay Hilfen ---------------- */
async function bp(descs) {
  const list = Array.isArray(descs) ? descs : [descs];
  const res = await action.batchPlay(list, {});
  for (const r of res) {
    if (r && r._obj === "error") {
      throw new Error(r.message || "Photoshop Fehler " + (r.result || ""));
    }
  }
  return res;
}

const px = (v) => ({ _unit: "pixelsUnit", _value: v });

async function selectLayer(id) {
  await bp({ _obj: "select", _target: [{ _ref: "layer", _id: id }], makeVisible: false });
}

function activeLayer(doc) {
  return doc.activeLayers[0];
}

async function gaussian(r) { await bp({ _obj: "gaussianBlur", radius: px(r) }); }
async function highPass(r) { await bp({ _obj: "highPass", radius: px(r) }); }
async function invert() { await bp({ _obj: "invert" }); }
async function desaturate() { await bp({ _obj: "desaturate" }); }

/* Maske, die alles verbirgt (schwarz), auf Ebene oder Gruppe */
async function maskHideAll(layer) {
  await selectLayer(layer.id);
  const r = await bp({
    _obj: "get",
    _target: [{ _property: "hasUserMask" }, { _ref: "layer", _id: layer.id }]
  });
  if (r[0] && r[0].hasUserMask) {
    await bp({ _obj: "select", _target: [{ _ref: "channel", _enum: "channel", _value: "mask" }], makeVisible: false });
    await bp({
      _obj: "fill",
      using: { _enum: "fillContents", _value: "black" },
      opacity: { _unit: "percentUnit", _value: 100 },
      mode: { _enum: "blendMode", _value: "normal" }
    });
  } else {
    await bp({
      _obj: "make",
      new: { _class: "channel" },
      at: { _ref: "channel", _enum: "channel", _value: "mask" },
      using: { _enum: "userMaskEnabled", _value: "hideAll" }
    });
  }
}

const curvePts = (pts) => pts.map(([h, v]) => ({ _obj: "paint", horizontal: h, vertical: v }));

async function makeCurves(doc, name, pts) {
  await bp({
    _obj: "make",
    _target: [{ _ref: "adjustmentLayer" }],
    using: { _obj: "adjustmentLayer", type: { _obj: "curves", presetKind: { _enum: "presetKindType", _value: "presetKindDefault" } } }
  });
  await bp({
    _obj: "set",
    _target: [{ _ref: "adjustmentLayer", _enum: "ordinal", _value: "targetEnum" }],
    to: {
      _obj: "curves",
      presetKind: { _enum: "presetKindType", _value: "presetKindCustom" },
      adjustment: [{
        _obj: "curvesAdjustment",
        channel: { _ref: "channel", _enum: "channel", _value: "composite" },
        curve: curvePts(pts)
      }]
    }
  });
  const l = activeLayer(doc);
  l.name = name;
  return l;
}

async function makeHueSatYellow(doc, name, sat, light) {
  await bp({
    _obj: "make",
    _target: [{ _ref: "adjustmentLayer" }],
    using: { _obj: "adjustmentLayer", type: { _obj: "hueSaturation", presetKind: { _enum: "presetKindType", _value: "presetKindDefault" }, colorize: false } }
  });
  await bp({
    _obj: "set",
    _target: [{ _ref: "adjustmentLayer", _enum: "ordinal", _value: "targetEnum" }],
    to: {
      _obj: "hueSaturation",
      presetKind: { _enum: "presetKindType", _value: "presetKindCustom" },
      adjustment: [{
        _obj: "hueSatAdjustmentV2",
        localRange: 2,
        beginRamp: 15, beginSustain: 45, endSustain: 75, endRamp: 105,
        hue: 0, saturation: sat, lightness: light
      }]
    }
  });
  const l = activeLayer(doc);
  l.name = name;
  return l;
}

async function makeBlackWhite(doc, name) {
  await bp({
    _obj: "make",
    _target: [{ _ref: "adjustmentLayer" }],
    using: {
      _obj: "adjustmentLayer",
      type: {
        _obj: "blackAndWhite",
        presetKind: { _enum: "presetKindType", _value: "presetKindDefault" },
        red: 40, yellow: 60, grain: 40, cyan: 60, blue: 20, magenta: 80,
        useTint: false
      }
    }
  });
  const l = activeLayer(doc);
  l.name = name;
  return l;
}

async function makeEmptyLayer(doc, name, extra) {
  await bp({ _obj: "make", _target: [{ _ref: "layer" }], using: Object.assign({ _obj: "layer", name }, extra || {}) });
  const l = activeLayer(doc);
  l.name = name;
  return l;
}

/* ---------------- Ebenen anordnen ---------------- */
const ordOf = (name) => {
  const n = parseInt(String(name).slice(0, 2), 10);
  return isNaN(n) ? 999 : n;
};

/* Ebene oben in eine Gruppe legen */
function addInside(group, layer) {
  const kids = group.layers.filter((l) => l.id !== layer.id);
  if (!kids.length) layer.move(group, constants.ElementPlacement.PLACEINSIDE);
  else layer.move(kids[0], constants.ElementPlacement.PLACEBEFORE);
}

/* Modul an die richtige Stelle (nach Nummer) in der Hauptgruppe legen */
function placeModule(main, item, order) {
  const kids = main.layers.filter((l) => l.id !== item.id);
  if (!kids.length) { item.move(main, constants.ElementPlacement.PLACEINSIDE); return; }
  const higher = kids.filter((l) => ordOf(l.name) > order).sort((a, b) => ordOf(a.name) - ordOf(b.name));
  if (higher.length) item.move(higher[0], constants.ElementPlacement.PLACEAFTER);
  else item.move(kids[0], constants.ElementPlacement.PLACEBEFORE);
}

async function newGroup(doc, name) {
  const g = await doc.createLayerGroup({ name });
  return g;
}

function findMain(doc) {
  return doc.layers.find((l) => l.kind === constants.LayerKind.GROUP && l.name === MAIN);
}

async function ensureMain(doc) {
  let main = findMain(doc);
  if (main) return main;
  await selectLayer(doc.layers[0].id);
  main = await newGroup(doc, MAIN);
  if (doc.layers[0].id !== main.id) main.move(doc.layers[0], constants.ElementPlacement.PLACEBEFORE);
  return main;
}

/* Stempeln: sichtbarer Zustand als neue Ebene (Hilfsebenen und alte Schärfung ausgeblendet) */
async function makeBase(doc) {
  const main = findMain(doc);
  const hidden = [];
  if (main) {
    for (const l of main.layers) {
      if (ordOf(l.name) >= 7 && l.visible) { l.visible = false; hidden.push(l); }
    }
  }
  const top = doc.layers.find((l) => l.visible) || doc.layers[0];
  await selectLayer(top.id);
  let base;
  try {
    await bp({ _obj: "mergeVisible", duplicate: true });
    base = activeLayer(doc);
    if (!base || base.id === top.id) throw new Error("Stempeln nicht möglich");
  } catch (e) {
    base = await top.duplicate();
  }
  base.name = "Basis (temporär)";
  for (const l of hidden) l.visible = true;
  return base;
}

/* ---------------- Radien ---------------- */
function radii(doc, o) {
  const longEdge = Math.max(Number(doc.width), Number(doc.height)) || 6000;
  const f = o.autoScale ? longEdge / 6000 : 1;
  const r = (v, min) => Math.max(min, Math.round(v * f * 10) / 10);
  return { fs: r(o.rFs, 1), skin: r(o.rSkin, 2), sharp: r(o.rSharp, 0.5) };
}

function is16(doc, o) {
  if (o.bits === "16") return true;
  if (o.bits === "8") return false;
  return doc.bitsPerChannel === constants.BitsPerChannelType.SIXTEEN;
}

/* ---------------- Module ---------------- */
const MODULES = {
  async fs(c) {
    const g = await newGroup(c.doc, MOD.fs.name);
    placeModule(c.main, g, MOD.fs.order);

    const low = await c.base.duplicate();
    low.name = "Farbe & Ton (Low)";
    addInside(g, low);
    await selectLayer(low.id);
    await gaussian(c.r.fs);

    const high = await c.base.duplicate();
    high.name = "Struktur (High)";
    addInside(g, high);
    await selectLayer(high.id);

    const sixteen = is16(c.doc, c.opt);
    const calc = sixteen
      ? { invert: true, calculationType: { _enum: "calculationType", _value: "add" }, scale: 2, offset: 0 }
      : { invert: false, calculationType: { _enum: "calculationType", _value: "subtract" }, scale: 2, offset: 128 };
    const desc = (ref) => ({
      _obj: "applyImageEvent",
      with: Object.assign({
        _obj: "calculation",
        to: { _ref: [{ _ref: "channel", _enum: "channel", _value: "RGB" }, ref] }
      }, calc)
    });
    try {
      await bp(desc({ _ref: "layer", _id: low.id }));
    } catch (e) {
      await bp(desc({ _ref: "layer", _name: low.name }));
    }
    high.blendMode = constants.BlendMode.LINEARLIGHT;
    c.notes.push("Frequenztrennung " + (sixteen ? "16" : "8") + " Bit, Radius " + c.r.fs + " px");
  },

  async spot(c) {
    const l = await makeEmptyLayer(c.doc, MOD.spot.name);
    placeModule(c.main, l, MOD.spot.order);
    c.focus = l;
  },

  async skin(c) {
    const s = await c.base.duplicate();
    s.name = MOD.skin.name;
    placeModule(c.main, s, MOD.skin.order);
    await selectLayer(s.id);
    await invert();
    await highPass(c.r.skin);
    await gaussian(Math.max(1, Math.round(c.r.skin / 6 * 10) / 10));
    s.blendMode = constants.BlendMode.VIVIDLIGHT;
    s.opacity = 70;
    await maskHideAll(s);
  },

  async db(c) {
    const g = await newGroup(c.doc, MOD.db.name);
    placeModule(c.main, g, MOD.db.order);
    const mode = c.opt.dbMode;

    if (mode === "both" || mode === "gray") {
      await selectLayer(g.id);
      const gray = await makeEmptyLayer(c.doc, "D&B Grauebene (weiß/schwarz malen)", {
        mode: { _enum: "blendMode", _value: "softLight" },
        fillNeutral: true
      });
      addInside(g, gray);
    }
    if (mode === "both" || mode === "curves") {
      const burn = await makeCurves(c.doc, "Burn Abdunkeln (weiß malen)", [[0, 0], [128, 96], [255, 255]]);
      addInside(g, burn);
      await maskHideAll(burn);
      const dodge = await makeCurves(c.doc, "Dodge Aufhellen (weiß malen)", [[0, 0], [128, 160], [255, 255]]);
      addInside(g, dodge);
      await maskHideAll(dodge);
    }
  },

  async eyes(c) {
    const e = await makeCurves(c.doc, MOD.eyes.name, [[0, 0], [128, 168], [255, 255]]);
    placeModule(c.main, e, MOD.eyes.order);
    await maskHideAll(e);
  },

  async teeth(c) {
    const g = await newGroup(c.doc, MOD.teeth.name);
    placeModule(c.main, g, MOD.teeth.order);
    await selectLayer(g.id);
    const hs = await makeHueSatYellow(c.doc, "Gelbstich raus", -55, 10);
    addInside(g, hs);
    const cv = await makeCurves(c.doc, "Aufhellen", [[0, 0], [128, 150], [255, 255]]);
    addInside(g, cv);
    cv.blendMode = constants.BlendMode.LUMINOSITY;
    await maskHideAll(g);
  },

  async sharp(c) {
    const s = await c.base.duplicate();
    s.name = MOD.sharp.name;
    placeModule(c.main, s, MOD.sharp.order);
    await selectLayer(s.id);
    await desaturate();
    await highPass(c.r.sharp);
    s.blendMode = constants.BlendMode.OVERLAY;
    if (c.opt.sharpMask) await maskHideAll(s);
    c.notes.push("Schärfen Radius " + c.r.sharp + " px");
  },

  async help(c) {
    const g = await newGroup(c.doc, MOD.help.name);
    placeModule(c.main, g, MOD.help.order);
    await selectLayer(g.id);
    const bw = await makeBlackWhite(c.doc, "Hilfe S/W (Helligkeit prüfen)");
    addInside(g, bw);
    const solar = await makeCurves(c.doc, "Hilfe Solar (Unebenheiten sehen)",
      [[0, 0], [51, 255], [102, 0], [153, 255], [204, 0], [255, 255]]);
    addInside(g, solar);
    const kontrast = await makeCurves(c.doc, "Hilfe Kontrast (optional)",
      [[0, 0], [64, 28], [192, 228], [255, 255]]);
    addInside(g, kontrast);
    kontrast.visible = false;
    g.visible = false;
  }
};

const NEEDS_BASE = { fs: true, skin: true, sharp: true };

/* ---------------- Ablauf ---------------- */
async function run(label, keys) {
  const doc = app.activeDocument;
  if (!doc) { setStatus("Kein Bild geöffnet.", "err"); return; }
  if (doc.mode !== constants.DocumentMode.RGB) {
    setStatus("Bitte das Bild zuerst in RGB umwandeln (Bild > Modus > RGB).", "err");
    return;
  }
  if (doc.bitsPerChannel === constants.BitsPerChannelType.THIRTYTWO) {
    setStatus("32 Bit wird nicht unterstützt. Bitte auf 16 oder 8 Bit umstellen.", "err");
    return;
  }
  if (!keys.length) { setStatus("Nichts ausgewählt.", "err"); return; }

  const opt = readOptions();
  const errors = [];
  const notes = [];
  setStatus("Arbeite …");

  try {
    await core.executeAsModal(async (exec) => {
      const suspId = await exec.hostControl.suspendHistory({ documentID: doc.id, name: label });
      let commit = false;
      try {
        const main = await ensureMain(doc);
        const needBase = keys.some((k) => NEEDS_BASE[k]);
        const base = needBase ? await makeBase(doc) : null;
        const c = { doc, main, base, opt, r: radii(doc, opt), notes, focus: null };

        for (const k of ORDER) {
          if (!keys.includes(k)) continue;
          try { await MODULES[k](c); }
          catch (e) { errors.push(MOD[k].name + ": " + (e.message || e)); }
        }
        if (base) base.delete();
        if (c.focus) await selectLayer(c.focus.id);
        commit = true;
      } finally {
        await exec.hostControl.resumeHistory(suspId, commit);
      }
    }, { commandName: label });

    if (errors.length) {
      setStatus("Fertig mit Hinweisen:\n" + errors.join("\n"), "err");
    } else {
      setStatus("Fertig. Ein Schritt zurück mit Strg/Cmd+Z." + (notes.length ? "\n" + notes.join("\n") : ""), "ok");
    }
  } catch (e) {
    setStatus("Abgebrochen, nichts verändert:\n" + (e.message || e), "err");
  }
}

async function toggleHelpers() {
  const doc = app.activeDocument;
  if (!doc) { setStatus("Kein Bild geöffnet.", "err"); return; }
  try {
    await core.executeAsModal(async () => {
      const main = findMain(doc);
      const g = main && main.layers.find((l) => ordOf(l.name) === MOD.help.order);
      if (!g) throw new Error("Keine Hilfsebenen gefunden. Erst anlegen.");
      g.visible = !g.visible;
      setStatus("Hilfsebenen " + (g.visible ? "eingeblendet" : "ausgeblendet") + ".", "ok");
    }, { commandName: "Hilfsebenen umschalten" });
  } catch (e) {
    setStatus(e.message || String(e), "err");
  }
}

/* ---------------- Verdrahtung ---------------- */
$("btnAll").addEventListener("click", () => {
  const keys = ORDER.filter((k) => $("c_" + k).checked);
  run("Retusche Studio: Komplett", keys);
});
for (const k of ORDER) {
  $("b_" + k).addEventListener("click", () => run("Retusche Studio: " + MOD[k].name.slice(3), [k]));
}
$("b_toggle").addEventListener("click", toggleHelpers);
["s_fs", "s_skin", "s_sharp"].forEach((id) => $(id).addEventListener("input", refreshLabels));
$("c_auto").addEventListener("change", refreshLabels);
refreshLabels();

})();
