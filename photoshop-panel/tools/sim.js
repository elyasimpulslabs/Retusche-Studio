// Nachgebaute Photoshop/UXP Umgebung: lädt die Panel Skripte wie Photoshop und führt "Auto Retusche" aus
const fs = require('fs'), path = require('path'), vm = require('vm');
const PANEL = require('path').join(__dirname, '../plugin'), IMG = process.argv[2], OUT = process.argv[3];
const meta = JSON.parse(fs.readFileSync(IMG + '.json')); const rgb = new Uint8Array(fs.readFileSync(IMG + '.rgb'));
const W = meta.w, H = meta.h;
const els = {};
function el(id) { if (!els[id]) els[id] = { id, textContent: '', className: '', style: {}, checked: true, value: 0, children: [], attrs: {}, listeners: {}, dataset: {},
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
  appendChild(c) { this.children.push(c); if (c.id) els[c.id] = c; }, set innerHTML(v) { this.children = []; } }; return els[id]; }
const document = { getElementById: el, createElement: (t) => { const e = el('_' + Math.random()); e.tag = t; Object.defineProperty(e, 'id', { set(v) { this._id = v; els[v] = e; }, get() { return this._id; } }); return e; } };
const layers = [{ id: 1, name: 'Hintergrund' }]; let nextId = 2; const log = [];
const mkLayer = (name, kind) => { const l = { id: nextId++, name, kind, layers: [], move(t, pl) { log.push(['move', this.name, t.name, pl]); if (pl === 'inside') { t.layers.unshift(this); } else { const g = layers.find(x => x.layers && x.layers.includes(t)); if (g) g.layers.unshift(this); } } }; return l; };
let active = layers[0];
const other = { id: 3, title: 'Anderes Bild.jpg', mode: 'RGB', bitsPerChannel: 8 };
const doc = { id: 7, title: 'Testbild.ARW', mode: 'RGB', layers0: null, bitsPerChannel: 8, get layers() { return layers; }, get activeLayers() { return [active]; },
  async createLayerGroup({ name }) { const g = mkLayer(name, 'group'); layers.unshift(g); active = g; return g; } };
const puts = [];
const photoshop = {
  app: { activeDocument: other, get documents() { return [other, doc]; }, async open() {} },
  constants: { DocumentMode: { RGB: 'RGB' }, BitsPerChannelType: { SIXTEEN: 16, THIRTYTWO: 32, EIGHT: 8 }, ElementPlacement: { PLACEINSIDE: 'inside', PLACEBEFORE: 'before' } },
  core: { async executeAsModal(fn, o) { return fn({ reportProgress() {}, hostControl: { async suspendHistory() { return 1; }, async resumeHistory(id, ok) { log.push(['history', ok]); } } }); } },
  action: { addNotificationListener() {}, async batchPlay(d) { for (const x of d) { log.push(['bp', x._obj]); if (x._obj === 'mergeVisible') { active = mkLayer('Stempel', 'pixel'); layers.unshift(active); } if (x._obj === 'delete') { const k = layers.findIndex(l => l.name === 'Stempel'); if (k >= 0) layers.splice(k, 1); } if (x._obj === 'make' && x._target && x._target[0]._ref === 'layer') { active = mkLayer(x.using.name, 'pixel'); } } return [{}]; } },
  imaging: {
    async getPixels(o) { if (process.env.SMART && (!o.layerID || o.componentSize === 16)) throw new Error('Photoshop Error. Code: -32005. Message: Die Smartobjekt-Dateien konnten nicht aktualisiert werden'); return { imageData: { width: W, height: H, components: 3, colorProfile: 'sRGB IEC61966-2.1', async getData() { return rgb; }, dispose() {} }, sourceBounds: { left: 0, top: 0, right: W, bottom: H } }; },
    async getSelection() { const m = new Uint8Array(W * H).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (x < W * 0.12 || x > W * 0.88) m[y * W + x] = 0; } return { imageData: { width: W, height: H, async getData() { return m; }, dispose() {} }, sourceBounds: { left: 0, top: 0, right: W, bottom: H } }; },
    async createImageDataFromBuffer(buf, o) { return { buf, o, dispose() {} }; },
    async putPixels(o) { puts.push(['pixels', o.layerID, o.imageData]); },
    async putLayerMask(o) { puts.push(['mask', o.layerID, o.imageData]); }
  }
};
const uxp = { storage: { formats: { binary: 'bin', utf8: 'utf8' }, localFileSystem: { async getPluginFolder() { return { async getEntry(p) { return { async read({ format }) { const b = fs.readFileSync(path.join(PANEL, p)); return format === 'bin' ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b.toString('utf8'); } }; } }; } } } };
const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Math, JSON, Date, Uint8Array, Uint16Array, Float32Array, Int32Array, ArrayBuffer, Map, Set, Error, Object, Array, Number, String, TextEncoder, TextDecoder, performance,
  document, localStorage: { getItem() { return null; }, setItem() {} }, require: (m) => m === 'photoshop' ? photoshop : m === 'uxp' ? uxp : require(m) };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/shim.js', 'js/face-api.js', 'js/engine.js', 'js/werkzeuge.js', 'js/auto.js']) vm.runInContext(fs.readFileSync(path.join(PANEL, f), 'utf8'), ctx, { filename: f });
(async () => {
  await new Promise(r => setTimeout(r, 200));
  const t0 = Date.now();
  // Bild auswählen: das zweite Dokument in der Liste anklicken
  const rows = el('d_list').children; console.log('liste:', rows.map(r => r.children[1].textContent + (r.className.includes('sel') ? ' (gewählt)' : '')).join(', '));
  for (const f of rows[1].listeners.click) await f();
  console.log('aktiv nach Auswahl:', photoshop.app.activeDocument.title, '| liste:', el('d_list').children.map(r => r.className).join(', '));
  photoshop.app.activeDocument = other; // Nutzer klickt in Photoshop woanders hin, Auswahl im Panel bleibt
  for (const f of el('a_run').listeners.click) await f();
  console.log('gerechnet auf:', photoshop.app.activeDocument.title);
  console.log('status:', el('a_status').textContent.replace(/\n/g, ' | '), '| ms', Date.now() - t0);
  console.log('gruppe:', layers[0].name, '->', layers[0].layers.map(l => l.name).join(' / '));
  console.log('aufrufe:', puts.map(p => p[0] + ':' + p[1]).join(' '), '| history', JSON.stringify(log.filter(l => l[0] === 'history')));
  let i = 0; for (const p of puts) { const b = Buffer.from(p[2].buf.buffer, p[2].buf.byteOffset, p[2].buf.byteLength); fs.writeFileSync(`${OUT}_${i++}_${p[0]}.raw`, b); }
  fs.writeFileSync(OUT + '_meta.json', JSON.stringify({ W, H, n: puts.length }));
  process.exit(0);
})();
