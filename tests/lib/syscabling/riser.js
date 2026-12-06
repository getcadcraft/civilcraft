/* SPDX-License-Identifier: Apache-2.0 */
/**
 * riser.js — the riser diagram drawn from the model (0.13 LVS.4; DOM-free, no imports but the model).
 *
 *   riserLayout(model, levels, opts)  the geometry: one horizontal BAND per storey (highest on top), the cabinets and racks and the devices that sit in no cabinet as
 *                                     BOXES in their storey's band (a storey with more than `maxBoxes` loose devices shows them grouped by type, one box per type with a count),
 *                                     and LINKS between boxes (one line per pair of boxes and system, with the number of cables it stands for). A device inside a cabinet is
 *                                     counted in the cabinet's box; a cable that ends on it is drawn to the cabinet.
 *   riserSvg(layout, opts)            the diagram as SVG text (its own white background, so it reads on any page; text is escaped)
 *   riserDxf(layout, opts)            the same drawing as an ASCII DXF (AC1009 / R12: layers, LINE and TEXT only, so every program opens it); 1 drawing unit = 1 pixel of the SVG,
 *                                     y up
 * The storey of a node is its `storey` (the level's GlobalId) when it names one of `levels`, else the level whose elevation is nearest below its height. `levels` =
 * [{ guid, name, elevation (mm) }]. With no levels at all everything is in one band.
 * opts.text = { device(typeId) → name, devices(n) → '3 devices', system(key) → name, band(name, elevationMm) → label, ungrouped }: words for the picture (default: ids and numbers).
 */
import { node } from './model.js';

const BOX_W = 118, BOX_H = 40, GAP = 12, ROW_GAP = 12, PAD = 14, LABEL_W = 96, BAND_PAD = 10, BAND_GAP = 10, MIN_W = 640;
/** Line colours by system key (the same ones the cables are drawn in, in ifc.js). */
export const SYSTEM_COLORS = { security: '#2f6fd8', data: '#0e7490', communication: '#7c3aed', control: '#4d7c0f', audio: '#c2410c', video: '#2f6fd8', fire: '#be123c', power: '#b45309' };
const colorOf = (sys) => SYSTEM_COLORS[sys] || '#64748b';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s; };
const r2 = (v) => Math.round(v * 100) / 100;

/** Where a straight line from the centre of a box to a point leaves the box: the point on its edge. */
export function edgePoint(b, tx, ty) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, b.y];
  const sx = dx ? (b.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (b.h / 2) / Math.abs(dy) : Infinity, s = Math.min(sx, sy);
  return [r2(cx + dx * s), r2(cy + dy * s)];
}

export function riserLayout(model, levels = [], opts = {}) {
  const txt = { device: (id) => id, devices: (n) => String(n), system: (k) => k, band: (name) => name, ...(opts.text || {}) };
  const maxBoxes = Math.max(1, opts.maxBoxes || 24);
  const width = Math.max(MIN_W, opts.width || 900);
  // ---- bands (highest storey first)
  const lv = (Array.isArray(levels) ? levels : []).filter((l) => l && l.guid).map((l) => ({ guid: l.guid, name: l.name || l.guid, elevation: Number(l.elevation) || 0 })).sort((a, b) => b.elevation - a.elevation);
  const bands = lv.length ? lv.map((l) => ({ id: l.guid, name: l.name, elevation: l.elevation })) : [{ id: '', name: '', elevation: 0, none: true }];
  const bandOf = (n) => {
    if (lv.length === 0) return bands[0];
    const hit = lv.find((l) => l.guid === n.storey);
    if (hit) return bands.find((b) => b.id === hit.guid);
    const z = Array.isArray(n.at) ? n.at[2] : 0;
    const below = lv.find((l) => l.elevation <= z + 50);   // lv is highest first: the first one at or below the height
    return bands.find((b) => b.id === (below || lv[lv.length - 1]).guid);
  };
  for (const b of bands) { b.cabinets = []; b.loose = []; }
  for (const c of model.cabinets) bandOf(c).cabinets.push(c);
  for (const d of model.devices) if (!d.parent || !model.cabinets.some((c) => c.id === d.parent)) bandOf(d).loose.push(d);

  // ---- boxes
  const boxes = [], boxOf = new Map(), systemsSeen = new Set();
  const usable = width - 2 * PAD - LABEL_W;
  const perRow = Math.max(1, Math.floor((usable + GAP) / (BOX_W + GAP)));
  let y = PAD;
  const outBands = [];
  for (const b of bands) {
    const items = [];
    for (const c of b.cabinets.slice().sort((p, q) => p.name.localeCompare(q.name))) {
      const n = model.devices.filter((d) => d.parent === c.id).length;
      items.push({ id: c.id, kind: 'cabinet', label: c.name, sub: c.tag ? c.tag + ', ' + txt.devices(n) : txt.devices(n), color: c.color || '#64748b', members: [c.id, ...model.devices.filter((d) => d.parent === c.id).map((d) => d.id)] });
    }
    const loose = b.loose.slice().sort((p, q) => p.name.localeCompare(q.name));
    if (loose.length > maxBoxes) {
      const by = new Map();
      for (const d of loose) { if (!by.has(d.typeId)) by.set(d.typeId, []); by.get(d.typeId).push(d); }
      for (const [typeId, list] of [...by.entries()].sort((p, q) => String(p[0]).localeCompare(String(q[0])))) items.push({ id: 'g:' + (b.id || 'none') + ':' + typeId, kind: 'group', label: list.length + ' × ' + txt.device(typeId), sub: '', color: list[0].color || '#64748b', members: list.map((d) => d.id), system: list[0].system });
    } else for (const d of loose) items.push({ id: d.id, kind: 'device', label: d.name, sub: d.tag || '', color: d.color || '#64748b', members: [d.id], system: d.system });
    const rows = Math.max(1, Math.ceil(items.length / perRow));
    const h = BAND_PAD * 2 + rows * BOX_H + (rows - 1) * ROW_GAP;
    const band = { id: b.id, name: b.name, elevation: b.elevation, label: b.none ? '' : txt.band(b.name, b.elevation), x: PAD, y, w: width - 2 * PAD, h, boxes: [] };
    items.forEach((it, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const box = { ...it, band: b.id, x: PAD + LABEL_W + c * (BOX_W + GAP), y: y + BAND_PAD + r * (BOX_H + ROW_GAP), w: BOX_W, h: BOX_H };
      boxes.push(box); band.boxes.push(box.id);
      for (const m of it.members) boxOf.set(m, box.id);
    });
    outBands.push(band);
    y += h + BAND_GAP;
  }
  // ---- links: one per pair of boxes and system
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const groups = new Map();
  let unplaced = 0, inside = 0;
  for (const w of model.cables) {
    const na = node(model, String(w.a).split('#')[0]), nb = node(model, String(w.b).split('#')[0]);
    const A = na ? boxOf.get(na.id) : null, B = nb ? boxOf.get(nb.id) : null;
    if (!A || !B) { unplaced++; continue; }
    if (A === B) { inside++; continue; }
    const key = [A, B].sort().join('|') + '|' + w.system;
    if (!groups.has(key)) groups.set(key, { from: [A, B].sort()[0], to: [A, B].sort()[1], system: w.system, cables: [] });
    groups.get(key).cables.push(w.id);
  }
  const perPair = new Map();
  const links = [];
  for (const g of [...groups.values()].sort((p, q) => (p.from + p.to + p.system).localeCompare(q.from + q.to + q.system))) {
    const pk = g.from + '|' + g.to, k = perPair.get(pk) || 0; perPair.set(pk, k + 1);
    const a = byId.get(g.from), b = byId.get(g.to);
    // several systems between the same two boxes are drawn side by side, 6 px apart
    const off = k * 6, ac = [a.x + a.w / 2 + off, a.y + a.h / 2], bc = [b.x + b.w / 2 + off, b.y + b.h / 2];
    const p1 = edgePoint(a, bc[0], bc[1]), p2 = edgePoint(b, ac[0], ac[1]);
    links.push({ from: g.from, to: g.to, system: g.system, color: colorOf(g.system), count: g.cables.length, cables: g.cables, pts: [p1, p2] });
    systemsSeen.add(g.system);
  }
  // ---- the legend: the systems drawn
  const legend = [...systemsSeen].sort().map((s) => ({ system: s, label: txt.system(s), color: colorOf(s) }));
  const legendH = legend.length ? 26 : 0;
  const height = y - BAND_GAP + PAD + legendH;
  return { width, height, bands: outBands, boxes, links, legend, legendY: y - BAND_GAP + PAD / 2 + 8, unplaced, inside, perRow };
}

/** The diagram as SVG text. opts.title = a heading line; opts.fontFamily. */
export function riserSvg(layout, opts = {}) {
  const L = layout, ff = opts.fontFamily || 'Arial, Helvetica, sans-serif' /* i18n-ignore: a CSS font list */, head = opts.title ? 22 : 0;
  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + L.width + ' ' + (L.height + head) + '" width="' + L.width + '" height="' + (L.height + head) + '" font-family="' + esc(ff) + '" font-size="10" role="img"' + (opts.title ? ' aria-label="' + esc(opts.title) + '"' : '') + '>');
  out.push('<rect x="0" y="0" width="' + L.width + '" height="' + (L.height + head) + '" fill="#ffffff"/>');
  if (opts.title) out.push('<text x="' + 14 + '" y="16" font-size="13" font-weight="700" fill="#0f172a">' + esc(opts.title) + '</text>');
  out.push('<g transform="translate(0 ' + head + ')">');
  L.bands.forEach((b, i) => {
    out.push('<g data-band="' + esc(b.id) + '"><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" rx="3" fill="' + (i % 2 ? '#e8eef5' : '#f1f5f9') + '" stroke="#94a3b8"/>');
    if (b.label) out.push('<text x="' + (b.x + 8) + '" y="' + (b.y + 16) + '" font-weight="700" fill="#0f172a">' + esc(cut(b.label, 16)) + '</text>');
    out.push('</g>');
  });
  for (const k of L.links) {
    const [a, b] = k.pts;
    out.push('<g data-link="' + esc(k.from + '>' + k.to) + '"><line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + k.color + '" stroke-width="' + (k.count > 1 ? 2.5 : 1.5) + '"/>');
    if (k.count > 1) out.push('<text x="' + r2((a[0] + b[0]) / 2 + 4) + '" y="' + r2((a[1] + b[1]) / 2 - 3) + '" fill="' + k.color + '" font-weight="700">' + k.count + '</text>');
    out.push('</g>');
  }
  for (const b of L.boxes) {
    const dark = b.kind === 'cabinet';
    out.push('<g data-box="' + esc(b.id) + '"><title>' + esc(b.label + (b.sub ? ' (' + b.sub + ')' : '')) + '</title><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" rx="3" fill="#ffffff" stroke="' + esc(b.color) + '" stroke-width="' + (dark ? 2.5 : 1.5) + '"/>'
      + '<rect x="' + b.x + '" y="' + b.y + '" width="5" height="' + b.h + '" rx="2" fill="' + esc(b.color) + '"/>'
      + '<text x="' + (b.x + 10) + '" y="' + (b.y + 16) + '" font-weight="700" fill="#0f172a">' + esc(cut(b.label, 17)) + '</text>'
      + (b.sub ? '<text x="' + (b.x + 10) + '" y="' + (b.y + 30) + '" fill="#475569">' + esc(cut(b.sub, 20)) + '</text>' : '') + '</g>');
  }
  L.legend.forEach((g, i) => {
    const x = PAD + i * 150;
    out.push('<g data-legend="' + esc(g.system) + '"><line x1="' + x + '" y1="' + (L.legendY - 3) + '" x2="' + (x + 22) + '" y2="' + (L.legendY - 3) + '" stroke="' + g.color + '" stroke-width="2.5"/><text x="' + (x + 28) + '" y="' + L.legendY + '" fill="#0f172a">' + esc(cut(g.label, 20)) + '</text></g>');
  });
  out.push('</g></svg>');
  return out.join('\n');
}

/** DXF text can hold plain ASCII only (R12): anything else is written as \U+XXXX; line breaks and control characters go. */
const dxfText = (s) => String(s).replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e]/g, (c) => '\\U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
const layerName = (s) => 'LVS-' + String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24);

/** The drawing as ASCII DXF (AC1009). Layers: LVS-BANDS, LVS-BOXES, LVS-TEXT and one LVS-<SYSTEM> per system drawn. */
export function riserDxf(layout, opts = {}) {
  const L = layout, H = L.height, num = (v) => String(Math.round(v * 1000) / 1000);
  const Y = (y) => H - y;   // the drawing runs y up
  const layers = [['LVS-BANDS', 8], ['LVS-BOXES', 7], ['LVS-TEXT', 7], ...[...new Set(L.links.map((k) => k.system))].sort().map((s) => [layerName(s), 5])];
  const g = [];
  const put = (code, v) => g.push(String(code), String(v));
  put(0, 'SECTION'); put(2, 'HEADER'); put(9, '$ACADVER'); put(1, 'AC1009'); put(9, '$INSUNITS'); put(70, 0); put(0, 'ENDSEC');
  put(0, 'SECTION'); put(2, 'TABLES'); put(0, 'TABLE'); put(2, 'LAYER'); put(70, layers.length);
  for (const [n, c] of layers) { put(0, 'LAYER'); put(2, n); put(70, 0); put(62, c); put(6, 'CONTINUOUS'); }
  put(0, 'ENDTAB'); put(0, 'ENDSEC');
  put(0, 'SECTION'); put(2, 'ENTITIES');
  const line = (layer, x1, y1, x2, y2) => { put(0, 'LINE'); put(8, layer); put(10, num(x1)); put(20, num(Y(y1))); put(30, 0); put(11, num(x2)); put(21, num(Y(y2))); put(31, 0); };
  const rect = (layer, x, y, w, h) => { line(layer, x, y, x + w, y); line(layer, x + w, y, x + w, y + h); line(layer, x + w, y + h, x, y + h); line(layer, x, y + h, x, y); };
  const text = (x, y, h, s) => { put(0, 'TEXT'); put(8, 'LVS-TEXT'); put(10, num(x)); put(20, num(Y(y))); put(30, 0); put(40, num(h)); put(1, dxfText(s)); };
  if (opts.title) text(14, 14, 10, opts.title);
  for (const b of L.bands) { rect('LVS-BANDS', b.x, b.y, b.w, b.h); if (b.label) text(b.x + 8, b.y + 16, 8, b.label); }
  for (const k of L.links) { line(layerName(k.system), k.pts[0][0], k.pts[0][1], k.pts[1][0], k.pts[1][1]); if (k.count > 1) text((k.pts[0][0] + k.pts[1][0]) / 2 + 4, (k.pts[0][1] + k.pts[1][1]) / 2 - 3, 8, String(k.count)); }
  for (const b of L.boxes) { rect('LVS-BOXES', b.x, b.y, b.w, b.h); text(b.x + 10, b.y + 16, 8, cut(b.label, 17)); if (b.sub) text(b.x + 10, b.y + 30, 6, cut(b.sub, 20)); }
  put(0, 'ENDSEC'); put(0, 'EOF');
  return g.join('\r\n') + '\r\n';
}
