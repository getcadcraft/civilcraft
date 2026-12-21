/* SPDX-License-Identifier: Apache-2.0 */
/**
 * prerender.mjs: a drawing read once, its views written as pictures (MW.1198 lane 2). Node built-ins only.
 *
 *   const r = await prerender(sessionOrOpener, bytes, { out: 'views', size: 1600, name: 'plan.dwg' })
 *     -> { id, dir, cached, view }       a folder  <out>/<id>/  holding view.json and, for the model and every layout, <n>.png, <n>.svg, <n>.snap.json
 *   fingerprint(bytes, opts)              -> the folder's name: first 32 hex characters of SHA-256 over the drawing's bytes, the format and the options
 *   findView(out, id)                     -> the parsed view.json of a finished folder, or null
 *
 * A folder is written into a scratch folder beside the target and renamed, so a half-written one is never seen; a finished folder
 * is the cache: the same bytes and options answer at once and write nothing. The drawing is data: layer names reach view.json and the
 * SVG escaped (the SVG writer does that) and nothing from it is ever used as a path.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { load } from './apps.mjs';
import { cadModules } from './cad.mjs';
import { rasterPlot } from './cad-raster.mjs';

export const FORMAT = 'cadcraft-view', FORMAT_V = 1;
export const SIZE_MIN = 200, SIZE_MAX = 4000;

const isId = (s) => /^[0-9a-f]{32}$/.test(s);
export const validId = isId;

export function cleanOpts(o = {}) {
  const size = o.size == null ? 1600 : Math.round(Number(o.size));
  if (!(size >= SIZE_MIN && size <= SIZE_MAX)) throw new Error('--size is the long side in pixels, ' + SIZE_MIN + ' to ' + SIZE_MAX + ' (default 1600).');
  return { size, color: !!o.color };
}
export function fingerprint(bytes, opts) {
  const o = cleanOpts(opts);
  return createHash('sha256').update(bytes).update('\0' + FORMAT + ' v' + FORMAT_V + ' size=' + o.size + ' color=' + (o.color ? 1 : 0)).digest('hex').slice(0, 32);
}
export function findView(out, id) {
  if (!isId(id)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(out, id, 'view.json'), 'utf8')); } catch { return null; }
}
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

/** The view's files named by view.json (the only names a server may hand out). */
export function viewFiles(view) {
  const names = ['view.json'];
  for (const v of view?.views || []) for (const k of ['png', 'svg', 'snap']) if (v[k]) names.push(v[k]);
  return names;
}

export async function prerender(open, bytes, { out, size = 1600, color = false, name = 'drawing' } = {}) {
  if (!out) throw new Error('prerender needs a folder to write into.');
  const o = cleanOpts({ size, color }), id = fingerprint(bytes, o);
  const dir = path.join(out, id);
  const have = findView(out, id);
  if (have) return { id, dir, cached: true, view: have };
  const sess = typeof open === 'function' ? await open() : open;
  const m = await cadModules();
  const [P, H] = await Promise.all([load('cadcraft', 'plot.js'), load('cadcraft', 'htmlpage.js')]);
  const doc = sess.doc, mono = !o.color;
  const D = await load('cadcraft', 'doc.js');
  fs.mkdirSync(out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(out, '.tmp-' + id.slice(0, 8) + '-'));
  try {
    const targets = [{ kind: 'model', name: 'Model', lay: null }, ...(doc.layouts || []).map((l) => ({ kind: 'layout', name: l.name, lay: l }))];
    const views = [];
    let n = 0;
    for (const t of targets) {
      let sheet;
      if (t.lay) sheet = P.layoutSheet(doc, t.lay);
      else {
        const area = P.extentsOf(doc);
        if (!area) { if (!views.length && targets.length === 1) throw new Error('There is nothing to draw: the drawing is empty.'); continue; }
        const portrait = (area.maxY - area.minY) > (area.maxX - area.minX) * 1.0001;
        sheet = P.modelSheet(doc, { area, paper: 'iso-a3', portrait, n: null });
      }
      const list = P.displayList(doc, sheet, m.A.plotStyleOptions(doc, t.lay, mono));
      if (!(list.w > 0 && list.h > 0)) continue;
      n++;
      const dpi = o.size / (Math.max(list.w, list.h) / 25.4);
      const png = await rasterPlot(list, { dpi, pen: 0.25, maxPixels: 40e6, maxSide: 16000 });
      const svg = P.toSvg(list, { title: (doc.meta.name || 'Drawing1') + (t.lay ? ' – ' + t.name : ''), byLayer: true, layerIds: true });
      const sp = H.snapPoints(list);
      const layers = sp.layers.map((nm) => ({ name: nm }));
      const gs = [...svg.text.matchAll(/<g id="([^"]*)" inkscape:groupmode="layer" inkscape:label="([^"]*)" data-layer="([^"]*)">/g)];
      const idOf = new Map(gs.map((g) => [unesc(g[3]), unesc(g[1])]));
      for (const g of gs) { const nm = unesc(g[3]); if (!layers.some((l) => l.name === nm)) layers.push({ name: nm }); }
      const byName = new Map([...(doc.layers?.values?.() || [])].map((l) => [l.name, l]));
      for (const l of layers) {
        const dl = byName.get(l.name), hex = dl ? D.aciHex(dl.color) : 'ink';
        l.color = typeof hex === 'string' && hex[0] === '#' ? hex : '#000000';
        l.on = dl ? dl.on !== false && !dl.frozen : true;
        l.id = idOf.get(l.name) || null;
      }
      const sc = H.drawingScale(doc, sheet);
      fs.writeFileSync(path.join(tmp, n + '.png'), png.bytes);
      fs.writeFileSync(path.join(tmp, n + '.svg'), svg.text);
      fs.writeFileSync(path.join(tmp, n + '.snap.json'), JSON.stringify({ pts: sp.pts, capped: sp.capped, total: sp.total }));
      views.push({ n, name: t.name, kind: t.kind, w: +list.w.toFixed(3), h: +list.h.toFixed(3), png: n + '.png', svg: n + '.svg', pixels: [png.width, png.height], scale: sc.label, mmPerUnit: sc.mmPerUnit, mixed: !!sc.mixed, layers, snap: n + '.snap.json', snapCapped: !!sp.capped, pictures: png.pictures, missingGlyphs: png.missingGlyphs });
    }
    if (!views.length) throw new Error('There is nothing to draw: the drawing is empty.');
    const u = sess.units ? sess.units() : null;
    const view = {
      format: FORMAT, v: FORMAT_V, name: String(name).replace(/^.*[\\/]/, ''), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), made: new Date().toISOString(),
      size: o.size, color: o.color, units: doc.meta?.units || 'units', mmPerUnit: views[0].mmPerUnit, views,
      ...(u ? { lunits: u.lunits } : {}),
    };
    fs.writeFileSync(path.join(tmp, 'view.json'), JSON.stringify(view, null, 1));
    fs.chmodSync(tmp, 0o755);
    try { fs.renameSync(tmp, dir); } catch (e) {
      // another run finished the same folder first: that one is the cache
      if (findView(out, id)) { fs.rmSync(tmp, { recursive: true, force: true }); return { id, dir, cached: true, view: findView(out, id) }; }
      throw e;
    }
    return { id, dir, cached: false, view };
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}
