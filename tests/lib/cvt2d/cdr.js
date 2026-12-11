/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * cdr.js — CorelDRAW 9 (.cdr: a RIFF "CDR9" file) drawn as curves, rectangles and ellipses with solid or averaged-gradient fills and outlines.
 * Clean room: the layout below was worked out from the five CorelDRAW 9 sample files themselves (no vendor code, no other reader consulted):
 *   RIFF 'CDR9' { vrsn, LIST doc { mcfg, LIST filt { LIST filc { fild }… }, LIST otlt { outl… } }, LIST page { LIST gobj { LIST layr { LIST lgob { loda (layer name) },
 *   LIST obj { flgs, bbox, obbx, LIST lgob { loda (object) , ftil }, LIST trfl { trfd } } … } } } }
 *   A file may hold all of that inside LIST 'cmpr': two zlib streams, the second a table of u32 sizes; each chunk header's size field is then an INDEX into
 *   that table (the chunk's real size is table[index]) and the first stream holds the chunks with those headers.
 *   loda: u32 length, u32 nargs, u32 offsets-at, u32 types-at, u32 kind (0 layer, 1 rectangle, 2 ellipse, 3 curve), then the offset list, the type list, the
 *   arguments: type 0x0a = geometry, 0x14 = fill id, 0x1e = outline id, 1000 = layer name. Curve geometry = u16 count, u16 0, count x (i32 x, i32 y), count type
 *   bytes (0x00 move, 0x40 line, 0xC0 Bezier control point, 0x80 Bezier end point, +0x08 closes). Units: 1/10000 mm, y up. trfd: six doubles at 32: a b tx c d ty.
 *   fild: u32 id, u32 kind (0 none, 1 uniform, 2 fountain), colors are B G R bytes (model 5); fountain stops are 16-byte records from byte 56 (count at 52).
 *   outl: u32 id, width u32 at 12, color B G R at 84.
 * Not read: bitmaps, text, blends, lenses, contours, pattern / texture / PostScript fills, gradient directions (averaged to one color), dashes, arrowheads,
 * object groups' own transforms, CorelDRAW 10 and newer (a zip "CDRX" file) and older (CorelDRAW 3-8 are not RIFF 'CDR9' either).
 *   readCdr(bytes) → Promise<{ svg, notes, stats, empty }>
 */
import { Canvas } from './svg.js';

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const i32 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
const f64 = (b, o) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);
const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

async function zlibInflate(data, want) {
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter();
  w.write(data).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(), chunks = []; let n = 0;
  try {
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > 512 * 1024 * 1024) throw new Error('CDR block too large'); chunks.push(value); }
  } catch (e) { if (!(want && n >= want)) throw e; }   // bytes after the stream's end (padding) make the platform complain once everything is out
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Chunk tree: { id, type?, payload?, kids? }. tab = size table of a compressed file (size field = index). */
function parseChunks(d, o, end, tab, depth = 0) {
  const out = [];
  while (o + 8 <= end) {
    const id = tag(d, o); let n = u32(d, o + 4);
    if (tab) { if (n >= tab.length) break; n = tab[n]; }
    if (o + 8 + n > end + 1 && !tab) break;
    if (id === 'LIST' || id === 'RIFF') {
      const type = tag(d, o + 8);
      out.push({ id, type, kids: depth > 12 ? [] : parseChunks(d, o + 12, Math.min(o + 8 + n, end), tab, depth + 1) });
    } else out.push({ id, payload: d.subarray(o + 8, Math.min(o + 8 + n, d.length)) });
    o += 8 + n + (n & 1);
  }
  return out;
}
const kidsOf = (c, id) => (c.kids || []).filter((k) => k.id === id);
const listsOf = (c, type) => (c.kids || []).filter((k) => k.id === 'LIST' && k.type === type);

function loda(p) {
  if (!p || p.length < 20) return null;
  const nargs = u32(p, 4), oa = u32(p, 8), ta = u32(p, 12), kind = u32(p, 16);
  if (nargs > 64 || oa + nargs * 4 > p.length || ta + nargs * 4 > p.length) return null;
  const offs = [], types = [];
  for (let i = 0; i < nargs; i++) { offs.push(u32(p, oa + i * 4)); types.push(u32(p, ta + i * 4)); }
  const args = {};
  for (let i = 0; i < nargs; i++) {
    const end = Math.min(p.length, ...offs.filter((x) => x > offs[i]).concat([p.length]));
    args[types[i]] = p.subarray(offs[i], end);
  }
  return { kind, args };
}

function readFills(doc) {
  const fills = new Map();
  for (const filt of listsOf(doc, 'filt')) for (const filc of listsOf(filt, 'filc')) for (const f of kidsOf(filc, 'fild')) {
    const p = f.payload; if (p.length < 8) continue;
    const id = u32(p, 0), kind = u32(p, 4);
    if (kind === 1 && p.length >= 19) fills.set(id, hex(p[18], p[17], p[16]));
    else if (kind === 2 && p.length >= 88) {
      const n = Math.min(u32(p, 52), 16); let r = 0, g = 0, b = 0, k = 0;
      for (let i = 0; i < n && 56 + i * 16 + 12 <= p.length; i++) { const o = 56 + i * 16 + 8; b += p[o]; g += p[o + 1]; r += p[o + 2]; k++; }
      if (k) fills.set(id, { grad: hex(Math.round(r / k), Math.round(g / k), Math.round(b / k)) });
    } else fills.set(id, null);
  }
  return fills;
}
function readOutlines(doc) {
  const o = new Map();
  for (const ot of listsOf(doc, 'otlt')) for (const f of kidsOf(ot, 'outl')) {
    const p = f.payload; if (p.length < 88) continue;
    o.set(u32(p, 0), { w: u32(p, 12), color: hex(p[86], p[85], p[84]) });
  }
  return o;
}

function curvePath(g, m) {
  const n = g[0] | (g[1] << 8); if (!n || 4 + n * 9 > g.length) return null;
  const pts = [], ty = [];
  for (let i = 0; i < n; i++) pts.push([i32(g, 4 + i * 8), i32(g, 8 + i * 8)]);
  for (let i = 0; i < n; i++) ty.push(g[4 + n * 8 + i]);
  const T = (p) => [m[0] * p[0] + m[1] * p[1] + m[2], m[3] * p[0] + m[4] * p[1] + m[5]];
  let d = '', ctrl = [], open = false, start = null, filled = false;
  for (let i = 0; i < n; i++) {
    const t = ty[i], k = t & 0xc0, p = T(pts[i]);
    if (k === 0) { if (open && start) { /* previous subpath stays open */ } d += 'M' + p[0] + ' ' + p[1]; start = p; open = true; ctrl = []; }
    else if (k === 0x40) { d += 'L' + p[0] + ' ' + p[1]; ctrl = []; }
    else if (k === 0xc0) ctrl.push(p);
    else { if (ctrl.length >= 2) d += 'C' + ctrl[0][0] + ' ' + ctrl[0][1] + ' ' + ctrl[1][0] + ' ' + ctrl[1][1] + ' ' + p[0] + ' ' + p[1]; else d += 'L' + p[0] + ' ' + p[1]; ctrl = []; }
    if (t & 0x08) { d += 'Z'; open = false; filled = true; }
  }
  return { d, closed: filled };
}
function ellipsePath(w, h, m) {
  const K = 0.5522847498, a = w / 2, b = h / 2, T = (x, y) => { const X = m[0] * x + m[1] * y + m[2], Y = m[3] * x + m[4] * y + m[5]; return X + ' ' + Y; };
  const cx = a, cy = b;
  return 'M' + T(cx + a, cy) + 'C' + T(cx + a, cy + K * b) + ' ' + T(cx + K * a, cy + b) + ' ' + T(cx, cy + b) + 'C' + T(cx - K * a, cy + b) + ' ' + T(cx - a, cy + K * b) + ' ' + T(cx - a, cy) +
    'C' + T(cx - a, cy - K * b) + ' ' + T(cx - K * a, cy - b) + ' ' + T(cx, cy - b) + 'C' + T(cx + K * a, cy - b) + ' ' + T(cx + a, cy - K * b) + ' ' + T(cx + a, cy) + 'Z';
}
function rectPath(w, h, r, m) {
  const T = (x, y) => { const X = m[0] * x + m[1] * y + m[2], Y = m[3] * x + m[4] * y + m[5]; return X + ' ' + Y; };
  const rr = Math.min(Math.max(...r, 0), w / 2, h / 2);
  if (!(rr > 0)) return 'M' + T(0, 0) + 'L' + T(w, 0) + 'L' + T(w, h) + 'L' + T(0, h) + 'Z';
  const K = 0.5522847498 * rr;
  return 'M' + T(rr, 0) + 'L' + T(w - rr, 0) + 'C' + T(w - rr + K, 0) + ' ' + T(w, rr - K) + ' ' + T(w, rr) + 'L' + T(w, h - rr) + 'C' + T(w, h - rr + K) + ' ' + T(w - rr + K, h) + ' ' + T(w - rr, h) +
    'L' + T(rr, h) + 'C' + T(rr - K, h) + ' ' + T(0, h - rr + K) + ' ' + T(0, h - rr) + 'L' + T(0, rr) + 'C' + T(0, rr - K) + ' ' + T(rr - K, 0) + ' ' + T(rr, 0) + 'Z';
}

export async function readCdr(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u.length < 16 || tag(u, 0) !== 'RIFF') {
    if (u[0] === 0x50 && u[1] === 0x4b) throw new Error('This CorelDRAW file is a zip package (CorelDRAW X4 or newer); only CorelDRAW 9 RIFF files are read.');
    throw new Error('Not a CorelDRAW RIFF file');
  }
  if (tag(u, 8).slice(0, 3) !== 'CDR') throw new Error('Not a CorelDRAW file (RIFF type ' + tag(u, 8) + ')');
  const version = u.length > 20 ? u[20] | (u[21] << 8) : 0;
  let root = parseChunks(u, 12, u.length, null);
  const cm = root.find((c) => c.id === 'LIST' && c.type === 'cmpr');
  let tree = root, data = u;
  if (cm) {
    const p = u.subarray(0), at = (function find() { for (let o = 12; o + 12 <= u.length;) { const n = u32(u, o + 4); if (tag(u, o) === 'LIST' && tag(u, o + 8) === 'cmpr') return o + 12; o += 8 + n + (n & 1); } return -1; })();
    if (at < 0) throw new Error('Damaged CorelDRAW file (compressed block missing)');
    const cs = u32(p, at), us = u32(p, at + 4), cs2 = u32(p, at + 8), us2 = u32(p, at + 12), z = at + 16 + 8;
    if (tag(p, at + 16) !== 'CPng' || z + cs >= p.length) throw new Error('Unknown CorelDRAW compression block');
    data = await zlibInflate(p.subarray(z, z + cs), us);
    const t = await zlibInflate(p.subarray(z + cs, Math.min(p.length, z + cs + cs2)), us2);
    const tab = new Uint32Array(t.buffer.slice(t.byteOffset, t.byteOffset + (t.length & ~3)));
    tree = parseChunks(data, 0, data.length, tab);
  }
  const holder = { kids: tree.length === 1 && tree[0].id === 'RIFF' ? tree[0].kids : tree };
  const doc = listsOf(holder, 'doc ')[0];
  if (!doc) throw new Error('No document chunk found in this CorelDRAW file');
  const fills = readFills(doc), outs = readOutlines(doc);
  const mcfg = kidsOf(doc, 'mcfg')[0], pageW = mcfg && mcfg.payload.length >= 12 ? u32(mcfg.payload, 8) : 0;
  const cv = new Canvas({ mm: 0.0001 });
  const stats = { pages: 0, layers: 0, curves: 0, rects: 0, ellipses: 0, skipped: 0, gradients: 0 };
  const skippedKinds = new Map();
  let xOff = 0;
  for (const page of listsOf(holder, 'page')) {
    const gobj = listsOf(page, 'gobj')[0]; if (!gobj) continue;
    let any = false, li = 0;
    const layrs = listsOf(gobj, 'layr');   // the file lists the top layer first: draw the last one first
    for (let lj = layrs.length - 1; lj >= 0; lj--) {
      const layr = layrs[lj]; li = lj + 1;
      const lg = listsOf(layr, 'lgob')[0], ld = lg && loda(kidsOf(lg, 'loda')[0]?.payload);
      const nameArg = ld && ld.args[1000]; let name = nameArg ? new TextDecoder('latin1').decode(nameArg).replace(/\0.*$/s, '').trim() : '';
      const objs = listsOf(layr, 'obj ');
      if (!objs.length) continue;
      if (!name) name = 'Layer ' + li;
      let layerUsed = false;
      for (const ob of objs) {
        const olg = listsOf(ob, 'lgob')[0], od = olg && loda(kidsOf(olg, 'loda')[0]?.payload);
        if (!od) continue;
        const trfl = listsOf(ob, 'trfl')[0] || listsOf(olg, 'trfl')[0], trfd = trfl && kidsOf(trfl, 'trfd')[0];   // beside the object's lgob, or inside it (older writer)
        let m = [1, 0, 0, 0, 1, 0];
        if (trfd && trfd.payload.length >= 80) { const p = trfd.payload; m = [f64(p, 32), f64(p, 40), f64(p, 48), f64(p, 56), f64(p, 64), f64(p, 72)]; if (!m.every(Number.isFinite)) m = [1, 0, 0, 0, 1, 0]; }
        m = [m[0], m[1], m[2] + xOff, m[3], m[4], m[5]];
        const fa = od.args[0x14], oa = od.args[0x1e], g = od.args[0x0a];
        let fill = fa && fa.length >= 4 ? fills.get(u32(fa, 0)) : null;
        if (fill && typeof fill === 'object') { fill = fill.grad; stats.gradients++; }
        const ol = oa && oa.length >= 4 ? outs.get(u32(oa, 0)) : null;
        const stroke = ol && ol.w > 0 ? ol.color : null;
        let d = null;
        if (od.kind === 3 && g) { const r = curvePath(g, m); if (r) { d = r.d; stats.curves++; if (!r.closed) { /* open curves are not filled */ } } }
        else if (od.kind === 1 && g && g.length >= 8) { d = rectPath(u32(g, 0), u32(g, 4), [0, 4, 8, 12, 16].slice(2).map((o) => (g.length >= o + 4 ? u32(g, o) : 0)), m); stats.rects++; }
        else if (od.kind === 2 && g && g.length >= 8) { d = ellipsePath(u32(g, 0), u32(g, 4), m); stats.ellipses++; }
        else { stats.skipped++; skippedKinds.set(od.kind, (skippedKinds.get(od.kind) || 0) + 1); continue; }
        if (!d) { stats.skipped++; continue; }
        if (!fill && !stroke) continue;
        cv.path(name, d, { stroke, fill: fill || null, rule: 'evenodd' });
        layerUsed = true; any = true;
      }
      if (layerUsed) stats.layers++;
    }
    if (any) { stats.pages++; xOff += (pageW || 3000000) + 200000; }
  }
  const notes = [];
  if (stats.gradients) notes.push(stats.gradients + ' gradient fill(s) shown as one average color.');
  if (stats.skipped) notes.push(stats.skipped + ' object(s) of kinds not read (' + [...skippedKinds.keys()].join(', ') + '; bitmaps, text and blends are not read) skipped.');
  notes.push('CorelDRAW ' + (version ? (version / 100).toFixed(0) : '9') + ' file: curves, rectangles and ellipses with colors; no text, bitmaps, effects, dashes or gradient directions.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
