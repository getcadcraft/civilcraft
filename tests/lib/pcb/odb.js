/* SPDX-License-Identifier: Apache-2.0 */
/**
 * odb.js — ODB++ out (0.12 EC.1.2): a board written as an ODB++ job (a folder tree of text files), read back by a second, independent reader and
 * checked against the board and against the structural rules of the format. DOM-free.
 *
 * Source: "ODB++ Design Format Specification" (the public description, v7.0 text was read in full for the records used here, 2026-11-25; chapters
 * 2 "Design Principles", 4 "Job Entity Database", 5 "Job>steps Entity", 6 "Job>steps>layers Entity", 11 "Symbol Definitions"). Records written:
 *   misc/info (key=value), misc/attrlist, matrix/matrix (STEP and LAYER arrays: ROW CONTEXT TYPE NAME OLD_NAME POLARITY START_NAME END_NAME ADD_TYPE),
 *   steps/<step>/stephdr, steps/<step>/profile (one clockwise island surface), steps/<step>/layers/<layer>/features (symbol table "$n name",
 *   features L line "xs ys xe ye sym P 0", P pad "x y sym P 0 orient", S surface "S P 0 / OB x y I|H / OS x y / OE / SE"), …/layers/<drill>/tools
 *   (TOOLS array: NUM TYPE TYPE2 MIN_TOL MAX_TOL BIT FINISH_SIZE DRILL_SIZE, sizes in mils), …/layers/comp_+_top|bot/components (CMP / TOP records),
 *   steps/<step>/eda/data (HDR LYR NET SNT TOP PKG PIN RC CR) and steps/<step>/netlists/cadnet/netlist ("H optimize n", "$n name", net points).
 * Conventions taken from the text: everything in inches (the default; no U line), symbol sizes in mils (round "r<d>", square "s<s>", "rect<w>x<h>",
 * "oval<w>x<h>"), entity names lower case with only a-z 0-9 - _ . + and not starting with . - +, islands clockwise and holes counter-clockwise,
 * component rotation clockwise (written as 360 - our counter-clockwise angle), a bottom part marked M (mirrored). No hidden .sum files and no
 * compression are written (both are optional in the text: "any reader ... should expect some files to be compressed or without").
 *
 * NOT CHECKED against the specification, only written from its text and read back by our own reader: pad orientation code 8 (any angle) is written as
 * (360 - angle) on the same clockwise reading; the exact use of the pad "dcode" (0 here: none); the toeprint rotation for a mirrored part; rounded
 * corners of a roundrect pad (written as a plain rectangle, which is the conservative size); copper pours (written as the pour outline plus negative
 * clearance features, in order). No other program has opened a file from here: a fabricator's own viewer or checker goes to EC.1-HAND.
 *
 * The container: tarStore(files) → Uint8Array, a plain ustar archive (no compression), which every ODB++ reader that takes a .tgz also takes after gzip;
 * we do not gzip here so the file stays byte-exact and testable. Names in the archive start with the job name.
 */
import { polyArea } from './geom.js';
import { problem } from './board.js';
import { msg as say } from './messages.js';

const IN = 25.4, inch = (mm) => { const s = (mm / IN).toFixed(6).replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
const mil = (mm) => { const s = (mm / 0.0254).toFixed(3).replace(/\.?0+$/, ''); return s === '' ? '0' : s; };
export const odbName = (s) => { let n = String(s ?? '').toLowerCase().replace(/[^a-z0-9._+-]/g, '_').slice(0, 64); n = n.replace(/^[.+-]+/, '') || 'x'; return n; };
const cwFix = (pts) => (polyArea(pts) <= 0 ? pts : pts.slice().reverse());      // clockwise: negative area (y up)
const ccwFix = (pts) => (polyArea(pts) >= 0 ? pts : pts.slice().reverse());

class Layer {
  constructor(name, type, opts = {}) { this.name = name; this.type = type; this.context = opts.context || 'BOARD'; this.start = opts.start || ''; this.end = opts.end || ''; this.syms = []; this.symIndex = new Map(); this.rows = []; this.polarity = 'POSITIVE'; }
  sym(name) { let i = this.symIndex.get(name); if (i === undefined) { i = this.syms.length; this.syms.push(name); this.symIndex.set(name, i); } return i; }
  pad(x, y, symName, pol = 'P', orient = '0') { this.rows.push('P ' + inch(x) + ' ' + inch(y) + ' ' + this.sym(symName) + ' ' + pol + ' 0 ' + orient); }
  line(a, b, symName, pol = 'P') { this.rows.push('L ' + inch(a[0]) + ' ' + inch(a[1]) + ' ' + inch(b[0]) + ' ' + inch(b[1]) + ' ' + this.sym(symName) + ' ' + pol + ' 0'); }
  surface(poly, pol = 'P', hole = false) {
    const p = hole ? ccwFix(poly) : cwFix(poly);
    this.rows.push('S ' + pol + ' 0', 'OB ' + inch(p[0][0]) + ' ' + inch(p[0][1]) + ' ' + (hole ? 'H' : 'I'), ...p.slice(1).map((q) => 'OS ' + inch(q[0]) + ' ' + inch(q[1])), 'OS ' + inch(p[0][0]) + ' ' + inch(p[0][1]), 'OE', 'SE');
  }
  text() { return ['#', '#Feature symbol names', '#', ...this.syms.map((s, i) => '$' + i + ' ' + s), '#', '#Layer features', '#', ...this.rows, ''].join('\n'); }
}

/** pad → symbol name and orientation, as in the Gerber writer: turned by a multiple of 90 degrees = swap the sides; otherwise any-angle code 8. */
function padSymbol(p, grow = 0) {
  if (p.shape === 'circle') return { sym: 'r' + mil(p.w + 2 * grow), orient: '0' };
  const rot = ((p.rot % 360) + 360) % 360, ortho = Math.abs(rot - Math.round(rot / 90) * 90) < 1e-9, sw = ortho && (Math.round(rot / 90) % 2 === 1);
  const w = (sw ? p.h : p.w) + 2 * grow, h = (sw ? p.w : p.h) + 2 * grow, kind = p.shape === 'oval' ? 'oval' : 'rect';
  return { sym: kind + mil(w) + 'x' + mil(h), orient: ortho ? '0' : '8 ' + ((360 - rot) % 360).toFixed(3).replace(/\.?0+$/, '') };
}

/**
 * board → { files: { 'path/inside/job': text }, job, layers: [{ name, type }], notes: [{ code, vars }], problems }.
 * opts: job (job name, default from the board), step ('pcb'), date ('20260101.000000' form; fixed default so output repeats), tentVias (true).
 */
export function writeOdb(board, opts = {}) {
  const job = odbName(opts.job || board.name), step = odbName(opts.step || 'pcb'), date = opts.date || '19700101.000000', R = board.rules, tent = opts.tentVias !== false;
  const notes = [], problems = [], F = {}, P = (path, text) => { F[path] = text; }, L = [];
  const items = board.items(), copperName = (l) => (l === 'F.Cu' ? 'top' : l === 'B.Cu' ? 'bottom' : odbName(l.replace(/^In(\d+)\.Cu$/, 'int$1')));
  const first = copperName(board.layers[0]), last = copperName(board.layers[board.layers.length - 1]), cu = [];
  // copper layers
  for (const layer of board.layers) {
    const W = new Layer(copperName(layer), 'SIGNAL'), here = items.filter((i) => i.layers.includes(layer));
    for (const z of here.filter((i) => i.kind === 'zone')) {
      W.surface(z.prim.pts, 'P');
      for (const o of here) {
        if (o.kind === 'zone' || (o.net === z.net && o.net)) continue;
        if (o.kind === 'track') W.line(o.prim.a, o.prim.b, 'r' + mil(o.width + 2 * z.clearance), 'N');
        else if (o.kind === 'via') W.pad(o.prim.a[0], o.prim.a[1], 'r' + mil(o.prim.r * 2 + 2 * z.clearance), 'N');
        else if (o.kind === 'pad') { const s = padSymbol(o.pad, z.clearance); W.pad(o.pad.x, o.pad.y, s.sym, 'N', s.orient); }
      }
      for (const h of board.drills()) if (h.kind === 'hole' && !h.plated) W.pad(h.x, h.y, 'r' + mil(h.drill + 2 * z.clearance), 'N');
      if (here.some((o) => o.kind === 'zone')) notes.push({ code: 'pour', vars: { layer: W.name } });
    }
    for (const o of here) {
      if (o.kind === 'zone') continue;
      if (o.kind === 'track') W.line(o.prim.a, o.prim.b, 'r' + mil(o.width));
      else if (o.kind === 'via') W.pad(o.prim.a[0], o.prim.a[1], 'r' + mil(o.prim.r * 2));
      else { const s = padSymbol(o.pad); W.pad(o.pad.x, o.pad.y, s.sym, 'P', s.orient); }
    }
    cu.push(W);
  }
  // mask, paste, legend per side
  const side = [], comps = { top: [], bot: [] };
  for (const [tag, copper, names] of [['top', board.layers[0], ['smt', 'spt', 'sst']], ['bot', board.layers[board.layers.length - 1], ['smb', 'spb', 'ssb']]]) {
    const padsHere = items.filter((i) => i.kind === 'pad' && i.layers.includes(copper));
    const M = new Layer(names[0], 'SOLDER_MASK'); for (const o of padsHere) { const s = padSymbol(o.pad, R.maskMargin); M.pad(o.pad.x, o.pad.y, s.sym, 'P', s.orient); }
    if (!tent) for (const o of items) if (o.kind === 'via') M.pad(o.prim.a[0], o.prim.a[1], 'r' + mil(o.prim.r * 2 + 2 * R.maskMargin));
    const S = new Layer(names[1], 'SOLDER_PASTE'); for (const o of padsHere) if (o.pad.smd) { const s = padSymbol(o.pad); S.pad(o.pad.x, o.pad.y, s.sym, 'P', s.orient); }
    const G = new Layer(names[2], 'SILK_SCREEN');
    for (const p of board.parts.filter((q) => (q.side === 'bottom') === (tag === 'bot'))) {
      const wp = (pt) => { const lx = p.side === 'bottom' ? -pt[0] : pt[0], c = Math.cos(p.rot * Math.PI / 180), s = Math.sin(p.rot * Math.PI / 180); return [p.x + lx * c - pt[1] * s, p.y + lx * s + pt[1] * c]; };
      for (const l of p.silk) for (let i = 1; i < l.length; i++) G.line(wp(l[i - 1]), wp(l[i]), 'r' + mil(0.12));
    }
    side.push(M, S, G);
  }
  // drills: plated (including vias) and non-plated, each its own layer with a tools table (sizes in mils)
  const drills = board.drills(), drillLayers = [];
  for (const [plated, name] of [[true, 'drill'], [false, 'drill_np']]) {
    const list = drills.filter((h) => h.plated === plated); if (!list.length) continue;
    const D = new Layer(name, 'DRILL', { start: first, end: last }), sizes = [...new Set(list.map((h) => +h.drill.toFixed(4)))].sort((a, b) => a - b);
    for (const h of list) D.pad(h.x, h.y, 'r' + mil(h.drill));
    D.tools = sizes.map((s, i) => ({ num: i + 1, type: plated ? (list.some((h) => h.kind === 'via' && +h.drill.toFixed(4) === s) && !list.some((h) => h.kind !== 'via' && +h.drill.toFixed(4) === s) ? 'VIA' : 'PLATED') : 'NON_PLATED', size: s }));
    drillLayers.push(D);
  }
  // cut-outs as a rout layer (the profile holds one closed outline only)
  const rout = [];
  if ((board.cutouts || []).length) { const Rt = new Layer('cutout', 'ROUT', { start: first, end: last }); for (const c of board.cutouts) for (let i = 0; i < c.length; i++) Rt.line(c[i], c[(i + 1) % c.length], 'r' + mil(2.0)); rout.push(Rt); notes.push({ code: 'cutouts', vars: { n: board.cutouts.length } }); }
  // components, in the order of the file (the eda/data subnets refer to these numbers)
  const pkgs = new Map(), compNo = new Map();
  for (const p of board.parts) { const k = p.footprint || 'PACKAGE'; if (!pkgs.has(k)) pkgs.set(k, { name: k, index: pkgs.size, part: p }); }
  const netNames = [...board.nets].sort(), NONE = '$NONE$', netNo = new Map(netNames.map((n, i) => [n, i])); netNo.set(NONE, netNames.length);
  const netOf = (part, pad) => part.padNets[pad.num] || '';
  const compLayers = [], subNo = new Map(), perNet = new Map();
  for (const p of board.parts) for (const pad of p.pads) { const n = netOf(p, pad) || NONE, k = perNet.get(n) || 0; subNo.set(p.ref + '\u0000' + pad.num, k); perNet.set(n, k + 1); }
  for (const [tag, lname] of [['top', 'comp_+_top'], ['bot', 'comp_+_bot']]) {
    const parts = board.parts.filter((p) => (p.side === 'bottom') === (tag === 'bot')); if (!parts.length) continue;
    const C = new Layer(lname, 'COMPONENT'), out = ['#', '#Component attribute names', '#', '@0 .comp_height', '#'];
    parts.forEach((p, n) => {
      compNo.set(p.ref, { tag, n });
      const rot = ((360 - p.rot) % 360 + 360) % 360, h = p.height > 0 ? p.height : 0;
      out.push('# CMP ' + n, 'CMP ' + pkgs.get(p.footprint || 'PACKAGE').index + ' ' + inch(p.x) + ' ' + inch(p.y) + ' ' + +rot.toFixed(3) + ' ' + (tag === 'bot' ? 'M' : 'N') + ' ' + p.ref.replace(/\s/g, '_') + ' ' + (p.part || p.value || 'NOPART').replace(/\s/g, '_') + (h > 0 ? ' ;0=' + (h / IN).toFixed(6) : ' ;'));
      p.pads.forEach((pad, pi) => { const w = board.padWorld(p, pad); out.push('TOP ' + pi + ' ' + inch(w.x) + ' ' + inch(w.y) + ' ' + +rot.toFixed(3) + ' ' + (tag === 'bot' ? 'M' : 'N') + ' ' + netNo.get(netOf(p, pad) || NONE) + ' ' + subNo.get(p.ref + '\u0000' + pad.num) + ' ' + String(pad.num).replace(/\s/g, '_')); });
    });
    C.componentsText = out.join('\n') + '\n'; compLayers.push(C);
  }
  // files: layers
  const order = [...compLayers.filter((c) => c.name === 'comp_+_top'), side[2], side[1], side[0], ...cu, side[3], side[4], side[5], ...compLayers.filter((c) => c.name === 'comp_+_bot'), ...drillLayers, ...rout].filter(Boolean);
  const base = job + '/steps/' + step + '/layers/';
  for (const l of order) {
    if (l.type === 'COMPONENT') P(base + l.name + '/components', l.componentsText);
    else { P(base + l.name + '/features', l.text()); L.push({ name: l.name, type: l.type }); }
    if (l.type === 'COMPONENT') L.push({ name: l.name, type: l.type });
    if (l.tools) P(base + l.name + '/tools', 'THICKNESS=' + (board.thickness / 0.0254).toFixed(3).replace(/\.?0+$/, '') + '\nUSER_PARAMS=\n' + l.tools.map((t) => 'TOOLS {\n   NUM=' + t.num + '\n   TYPE=' + t.type + '\n   TYPE2=STANDARD\n   MIN_TOL=0\n   MAX_TOL=0\n   BIT=\n   FINISH_SIZE=' + mil(t.size) + '\n   DRILL_SIZE=' + mil(t.size) + '\n}').join('\n') + '\n');
  }
  // matrix
  const matrix = ['STEP {', '   COL=1', '   NAME=' + step, '}', ...order.flatMap((l, i) => ['LAYER {', '   ROW=' + (i + 1), '   CONTEXT=' + l.context, '   TYPE=' + l.type, '   NAME=' + l.name, '   OLD_NAME=', '   POLARITY=' + l.polarity, '   START_NAME=' + l.start, '   END_NAME=' + l.end, '   ADD_TYPE=', '}'])].join('\n') + '\n';
  P(job + '/matrix/matrix', matrix);
  P(job + '/misc/info', ['JOB_NAME=' + job, 'ODB_VERSION_MAJOR=7', 'ODB_VERSION_MINOR=0', 'ODB_SOURCE=CadCraft lib-pcb', 'CREATION_DATE=' + date, 'SAVE_DATE=' + date, 'SAVE_APP=CadCraft lib-pcb', 'SAVE_USER=cadcraft', ''].join('\n'));
  P(job + '/misc/attrlist', '.comment = ' + String(board.name).replace(/[\r\n]/g, ' ').slice(0, 80) + '\n');
  P(job + '/steps/' + step + '/stephdr', 'X_DATUM=0\nY_DATUM=0\nX_ORIGIN=0\nY_ORIGIN=0\nTOP_ACTIVE=0\nBOTTOM_ACTIVE=0\nRIGHT_ACTIVE=0\nLEFT_ACTIVE=0\n');
  const pf = new Layer('profile', 'DOCUMENT'); pf.surface(board.outline, 'P'); P(job + '/steps/' + step + '/profile', pf.rows.join('\n') + '\n');
  // eda/data: layers, nets with toeprint subnets, packages with pins
  const eda = ['# written by CadCraft lib-pcb', 'HDR CadCraft lib-pcb', 'LYR ' + order.filter((l) => l.type !== 'COMPONENT').map((l) => l.name).join(' '), '#'];
  const subs = new Map(); for (const n of [...netNames, NONE]) subs.set(n, []);
  for (const p of board.parts) { const c = compNo.get(p.ref); p.pads.forEach((pad, pi) => { const n = netOf(p, pad) || NONE; subs.get(n).push('SNT TOP ' + (c.tag === 'bot' ? 'B' : 'T') + ' ' + c.n + ' ' + pi); }); } // i18n-ignore: text written into a file other programs read
  [...netNames, NONE].forEach((n, i) => { eda.push('# NET ' + i, 'NET ' + n.replace(/\s/g, '_')); for (const s of subs.get(n)) eda.push(s); });
  for (const k of pkgs.values()) {
    const p = k.part, [x0, y0, x1, y1] = p.courtyard, xs = p.pads.map((q) => q.x).sort((a, b) => a - b); let pitch = 0; { const d = []; for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 1e-6) d.push(xs[i] - xs[i - 1]); pitch = d.length ? Math.min(...d) : 0; }
    eda.push('# PKG ' + k.index, 'PKG ' + k.name.replace(/\s/g, '_') + ' ' + inch(pitch) + ' ' + inch(x0) + ' ' + inch(y0) + ' ' + inch(x1) + ' ' + inch(y1), 'RC ' + inch(x0) + ' ' + inch(y0) + ' ' + inch(x1 - x0) + ' ' + inch(y1 - y0));
    for (const pad of p.pads) {
      eda.push('PIN ' + String(pad.num).replace(/\s/g, '_') + ' ' + (pad.drill > 0 ? 'T' : 'S') + ' ' + inch(pad.x) + ' ' + inch(pad.y) + ' 0 E ' + (pad.drill > 0 ? 'T' : 'S'));
      eda.push(pad.shape === 'circle' ? 'CR ' + inch(pad.x) + ' ' + inch(pad.y) + ' ' + inch(pad.w / 2) : 'RC ' + inch(pad.x - pad.w / 2) + ' ' + inch(pad.y - pad.h / 2) + ' ' + inch(pad.w) + ' ' + inch(pad.h));
    }
  }
  P(job + '/steps/' + step + '/eda/data', eda.join('\n') + '\n');
  // cadnet netlist: nets, then net points (a hole: its radius in inches; a surface-mount pad: 0.002 and no size, as the text says)
  const nl = ['H optimize n', ...[...netNames, NONE].map((n, i) => '$' + i + ' ' + n.replace(/\s/g, '_')), '#', '#Netlist points', '#'];
  for (const p of board.parts) for (const pad of p.pads) {
    const w = board.padWorld(p, pad), n = netNo.get(netOf(p, pad) || NONE), thru = pad.drill > 0;
    nl.push(n + ' ' + (thru ? inch(pad.drill / 2) : '0.002') + ' ' + inch(w.x) + ' ' + inch(w.y) + ' ' + (thru ? 'B' : p.side === 'bottom' ? 'D' : 'T') + ' e e');
  }
  board.vias.forEach((v) => nl.push(netNo.get(v.net || NONE) + ' ' + inch(v.drill / 2) + ' ' + inch(v.x) + ' ' + inch(v.y) + ' B m ' + (tent ? 'c' : 'e') + ' v'));
  P(job + '/steps/' + step + '/netlists/cadnet/netlist', nl.join('\n') + '\n');
  if (!board.outline || board.outline.length < 3) problems.push(problem('odb.outline', say('boardlink.m.odb.the_board_has_no_outline')));
  return { files: F, job, step, layers: L, notes, problems };
}

// ------------------------------------------------------------------------------------------------------------------------------ the second reader
const num = (s) => Number(s);
function readFeatures(text) {
  const syms = [], feats = [], problems = []; let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    let m;
    if ((m = /^\$(\d+)\s+(\S+)/.exec(line))) { syms[+m[1]] = m[2]; continue; }
    if (line[0] === '@' || line[0] === '&') continue;   // attribute names and attribute texts: not used by this reader
    const t = line.split(/\s+/);
    if (t[0] === 'U') { if (/^MM$/i.test(t[1])) problems.push(say('boardlink.m.odb.units_are_millimetres_this_reader')); continue; }
    if (t[0] === 'P') feats.push({ k: 'P', x: num(t[1]), y: num(t[2]), sym: syms[+t[3]], symNo: +t[3], pol: t[4], orient: t.slice(6).join(' ') });
    else if (t[0] === 'L') feats.push({ k: 'L', a: [num(t[1]), num(t[2])], b: [num(t[3]), num(t[4])], sym: syms[+t[5]], symNo: +t[5], pol: t[6] });
    else if (t[0] === 'S') { cur = { k: 'S', pol: t[1], polys: [], open: null }; }
    else if (t[0] === 'OB' && cur) { cur.open = { type: t[3], pts: [[num(t[1]), num(t[2])]] }; }
    else if (t[0] === 'OS' && cur && cur.open) cur.open.pts.push([num(t[1]), num(t[2])]);
    else if (t[0] === 'OE' && cur && cur.open) { cur.polys.push(cur.open); cur.open = null; }
    else if (t[0] === 'SE' && cur) { feats.push(cur); cur = null; }
    else problems.push(say('boardlink.m.odb.unreadable_line', { line: line.slice(0, 60) }));
  }
  return { syms, feats, problems };
}
function symSize(name) {   // mils → mm
  let m;
  if ((m = /^r([\d.]+)$/.exec(name))) return { shape: 'circle', w: +m[1] * 0.0254, h: +m[1] * 0.0254 };
  if ((m = /^(rect|oval)([\d.]+)x([\d.]+)$/.exec(name))) return { shape: m[1], w: +m[2] * 0.0254, h: +m[3] * 0.0254 };
  return null;
}
function structured(text) {   // key=value lines and NAME { … } arrays
  const flat = {}, arrays = {}; let cur = null, name = '';
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.trim(); if (!l || l.startsWith('#')) continue;
    let m; if ((m = /^([A-Za-z_-]+)\s*\{$/.exec(l))) { name = m[1]; cur = {}; continue; }
    if (l === '}') { (arrays[name] = arrays[name] || []).push(cur); cur = null; continue; }
    if ((m = /^([A-Za-z_0-9]+)\s*=\s*(.*)$/.exec(l))) { (cur || flat)[m[1]] = m[2]; }
  }
  return { flat, arrays };
}

/** Read a job back (files = { path: text }) → { job, step, matrix: { steps, layers }, layers: { name: { type, syms, feats, tools } }, profile, components, nets, netlist, eda, problems }. */
export function readOdb(files) {
  const problems = [], paths = Object.keys(files), job = (paths.find((p) => p.endsWith('/matrix/matrix')) || '').split('/')[0];
  if (!job) return { job: '', problems: [{ code: 'odb.read.matrix', message: say('boardlink.m.odb.no_matrix_matrix_file') }] };
  const mx = structured(files[job + '/matrix/matrix']), step = (mx.arrays.STEP || [])[0]?.NAME || '', out = { job, step, matrix: { steps: mx.arrays.STEP || [], layers: mx.arrays.LAYER || [] }, layers: {}, problems, components: [], nets: [], netlist: [], eda: null, profile: null };
  out.info = structured(files[job + '/misc/info'] || '').flat;
  const base = job + '/steps/' + step + '/';
  for (const l of out.matrix.layers) {
    const name = l.NAME, d = base + 'layers/' + name + '/';
    if (l.TYPE === 'COMPONENT') { const t = files[d + 'components']; if (t === undefined) { problems.push({ code: 'odb.read.layer', message: say('boardlink.m.odb.layer_has_no_components_file', { name }) }); continue; } out.layers[name] = { type: l.TYPE, text: t }; continue; }
    const t = files[d + 'features']; if (t === undefined) { problems.push({ code: 'odb.read.layer', message: say('boardlink.m.odb.layer_has_no_features_file', { name }) }); continue; }
    const f = readFeatures(t); for (const p of f.problems) problems.push({ code: 'odb.read.line', message: name + ': ' + p });
    out.layers[name] = { type: l.TYPE, start: l.START_NAME, end: l.END_NAME, syms: f.syms, feats: f.feats, tools: files[d + 'tools'] ? structured(files[d + 'tools']).arrays.TOOLS : null };
  }
  if (files[base + 'profile']) out.profile = readFeatures(files[base + 'profile']).feats[0] || null;
  for (const [name, L] of Object.entries(out.layers)) if (L.type === 'COMPONENT') {
    const cmp = []; let cur = null;
    for (const raw of L.text.split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('#') || l.startsWith('@') || l.startsWith('&')) continue; const t = l.split(/\s+/);
      if (t[0] === 'CMP') { cur = { pkg: +t[1], x: num(t[2]), y: num(t[3]), rot: num(t[4]), mirror: t[5] === 'M', ref: t[6], part: t[7], tops: [] }; const a = /;\s*0=([\d.]+)/.exec(l); cur.height = a ? +a[1] * 25.4 : 0; cmp.push(cur); }
      else if (t[0] === 'TOP' && cur) cur.tops.push({ pin: t[1], x: num(t[2]), y: num(t[3]), net: +t[6], name: t[8] }); }
    L.comps = cmp; out.components.push(...cmp.map((c) => ({ ...c, layer: name })));
  }
  const nlText = files[base + 'netlists/cadnet/netlist'];
  if (nlText !== undefined) for (const raw of nlText.split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('#') || l.startsWith('H ')) continue; let m;
    if ((m = /^\$(\d+)\s+(.+)$/.exec(l))) out.nets[+m[1]] = m[2]; else { const t = l.split(/\s+/); out.netlist.push({ net: +t[0], r: num(t[1]), x: num(t[2]), y: num(t[3]), side: t[4], epoint: t[5], exp: t[6], via: t.includes('v') }); } }
  const edaText = files[base + 'eda/data'];
  if (edaText !== undefined) { const e = { nets: [], pkgs: [], layers: [] }; let net = null, pkg = null;
    for (const raw of edaText.split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('#')) continue; const t = l.split(/\s+/);
      if (t[0] === 'LYR') e.layers = t.slice(1); else if (t[0] === 'NET') { net = { name: t[1], snt: [] }; e.nets.push(net); } else if (t[0] === 'SNT' && net) net.snt.push({ side: t[2], comp: +t[3], pin: +t[4] });
      else if (t[0] === 'PKG') { pkg = { name: t[1], pins: [], rc: null }; e.pkgs.push(pkg); } else if (t[0] === 'PIN' && pkg) pkg.pins.push({ name: t[1], type: t[2], x: num(t[3]), y: num(t[4]) }); }
    out.eda = e; }
  return out;
}

const LEGAL = /^[a-z0-9_.+-]{1,64}$/;
/**
 * Check a written job against the board and the format's structural rules. → { ok, problems: [{ code, message, … }], counts }.
 * Rules (spec chapters 2, 4, 5, 6): legal names; every matrix layer has its entity; every symbol used is declared and is a standard symbol we know;
 * polygons closed with islands clockwise and holes counter-clockwise; drill and rout layers span existing board layers; the netlist point and component
 * counts equal the board's; every copper feature matches the board object by object.
 */
export function checkOdb(board, files, opts = {}) {
  const r = readOdb(files), problems = [...r.problems.map((p) => ({ ...p }))], bad = (code, message, extra = {}) => problems.push({ code, message, ...extra });
  const counts = { layers: Object.keys(r.layers).length, features: 0, components: r.components.length };
  if (!r.job) return { ok: false, problems, counts };
  for (const n of [r.job, r.step, ...r.matrix.layers.map((l) => l.NAME)]) if (!LEGAL.test(n) || /^[.+-]/.test(n)) bad('odb.name', say('boardlink.m.odb.the_name_breaks_the_entity', { n }), { name: n });
  const rows = new Set(), boardLayers = new Set(r.matrix.layers.filter((l) => l.CONTEXT === 'BOARD' && !['DRILL', 'ROUT', 'COMPONENT'].includes(l.TYPE)).map((l) => l.NAME));
  for (const l of r.matrix.layers) { if (rows.has(l.ROW)) bad('odb.row', say('boardlink.m.odb.matrix_row_is_used_twice', { row: l.ROW })); rows.add(l.ROW); if (['DRILL', 'ROUT'].includes(l.TYPE)) for (const k of ['START_NAME', 'END_NAME']) if (!boardLayers.has(l[k])) bad('odb.span', say('boardlink.m.odb.layer_is_not_a_board', { layer: l.NAME, k, l: l[k] }), { layer: l.NAME }); }
  for (const [name, L] of Object.entries(r.layers)) {
    if (L.type === 'COMPONENT') continue;
    for (const f of L.feats) {
      counts.features++;
      if (f.k !== 'S') { if (f.sym === undefined) bad('odb.symbol', say('boardlink.m.odb.a_feature_uses_a_symbol', { name }), { layer: name }); else if (!symSize(f.sym)) bad('odb.symbol', say('boardlink.m.odb.symbol_is_not_a_standard', { name, sym: f.sym }), { layer: name }); }
      else for (const p of f.polys) {
        const a = polyArea(p.pts.slice(0, -1)), closed = p.pts.length > 3 && Math.hypot(p.pts[0][0] - p.pts[p.pts.length - 1][0], p.pts[0][1] - p.pts[p.pts.length - 1][1]) < 1e-9;
        if (!closed) bad('odb.surface', say('boardlink.m.odb.a_surface_polygon_is_not', { name }), { layer: name });
        else if (p.type === 'I' && a >= 0) bad('odb.direction', say('boardlink.m.odb.an_island_runs_counter_clockwise', { name }), { layer: name });
        else if (p.type === 'H' && a <= 0) bad('odb.direction', say('boardlink.m.odb.a_hole_runs_clockwise_the', { name }), { layer: name });
      }
    }
  }
  // profile
  if (r.profile && r.profile.k === 'S') for (const p of r.profile.polys) { const a = polyArea(p.pts.slice(0, -1)); if (p.type !== 'I') bad('odb.profile', say('boardlink.m.odb.the_profile_must_be_one')); else if (a >= 0) bad('odb.direction', say('boardlink.m.odb.the_profile_island_runs_counter')); }
  if (!r.profile || r.profile.k !== 'S') bad('odb.profile', say('boardlink.m.odb.the_profile_is_missing_or'));
  else { const a = Math.abs(polyArea(r.profile.polys[0].pts.slice(0, -1))) * 25.4 * 25.4, b = Math.abs(polyArea(board.outline)); if (Math.abs(a - b) > 1e-3 * Math.max(1, b)) bad('odb.profile', say('boardlink.m.odb.the_profile_area_is_mm2', { a: a.toFixed(3), b: b.toFixed(3) })); }
  // copper: pads, vias and track segments, matched by place
  const items = board.items(), tol = 2e-5, cuName = (l) => (l === 'F.Cu' ? 'top' : l === 'B.Cu' ? 'bottom' : odbName(l.replace(/^In(\d+)\.Cu$/, 'int$1')));
  for (const layer of board.layers) {
    const L = r.layers[cuName(layer)]; if (!L) { bad('odb.layer', say('boardlink.m.odb.no_copper_layer_file_for', { layer })); continue; }
    const here = items.filter((i) => i.layers.includes(layer) && i.kind !== 'zone'), pos = L.feats.filter((f) => f.pol === 'P' && f.k !== 'S'), used = new Array(pos.length).fill(false);
    let missing = 0, wrong = 0;
    for (const o of here) {
      let idx = -1;
      if (o.kind === 'track') idx = pos.findIndex((f, i) => !used[i] && f.k === 'L' && Math.hypot(f.a[0] * 25.4 - o.prim.a[0], f.a[1] * 25.4 - o.prim.a[1]) < tol * 25.4 && Math.hypot(f.b[0] * 25.4 - o.prim.b[0], f.b[1] * 25.4 - o.prim.b[1]) < tol * 25.4);
      else { const c = o.kind === 'via' ? o.prim.a : [o.pad.x, o.pad.y]; idx = pos.findIndex((f, i) => !used[i] && f.k === 'P' && Math.hypot(f.x * 25.4 - c[0], f.y * 25.4 - c[1]) < tol * 25.4); }
      if (idx < 0) { missing++; continue; } used[idx] = true;
      const s = symSize(pos[idx].sym); if (!s) { wrong++; continue; }
      const wantW = o.kind === 'track' ? o.width : o.kind === 'via' ? o.prim.r * 2 : o.pad.shape === 'circle' ? o.pad.w : null;
      if (wantW !== null && Math.abs(s.w - wantW) > 2e-3) wrong++;
      else if (o.kind === 'pad' && o.pad.shape !== 'circle') { const rot = ((o.pad.rot % 360) + 360) % 360, ortho = Math.abs(rot - Math.round(rot / 90) * 90) < 1e-9, sw = ortho && Math.round(rot / 90) % 2 === 1, w = sw ? o.pad.h : o.pad.w, h = sw ? o.pad.w : o.pad.h; if (Math.abs(s.w - w) > 2e-3 || Math.abs(s.h - h) > 2e-3) wrong++; }
    }
    const extra = used.filter((u) => !u).length;
    if (missing || wrong || extra) bad('odb.copper', say('boardlink.m.odb.missing_wrong_size_extra_feature', { layer, missing, wrong, extra }), { layer, missing, wrong, extra });
    counts['copper_' + layer] = pos.length;
  }
  // drills
  const holes = board.drills(), written = Object.values(r.layers).filter((l) => l.type === 'DRILL').flatMap((l) => l.feats);
  if (written.length !== holes.length) bad('odb.drill', say('boardlink.m.odb.the_drill_layers_hold_holes', { written: written.length, holes: holes.length }));
  else for (const h of holes) if (!written.some((f) => Math.hypot(f.x * 25.4 - h.x, f.y * 25.4 - h.y) < tol * 25.4 && Math.abs((symSize(f.sym) || {}).w - h.drill) < 2e-3)) { bad('odb.drill', say('boardlink.m.odb.hole_is_not_in_the', { id: h.id })); break; }
  // components and netlist
  if (r.components.length !== board.parts.length) bad('odb.components', say('boardlink.m.odb.the_component_layers_hold_parts', { found: r.components.length, expected: board.parts.length }));
  else for (const p of board.parts) { const c = r.components.find((q) => q.ref === p.ref.replace(/\s/g, '_')); if (!c || Math.hypot(c.x * 25.4 - p.x, c.y * 25.4 - p.y) > 1e-3 || c.mirror !== (p.side === 'bottom') || Math.abs((((360 - c.rot) % 360) - (((p.rot % 360) + 360) % 360)) % 360) > 1e-2 && Math.abs(Math.abs(((360 - c.rot) % 360) - (((p.rot % 360) + 360) % 360)) - 360) > 1e-2) { bad('odb.components', say('boardlink.m.odb.part_is_not_where_or', { ref: p.ref }), { ref: p.ref }); break; } }
  const wantPoints = board.parts.reduce((s, p) => s + p.pads.length, 0) + board.vias.length;
  if (r.netlist.length !== wantPoints) bad('odb.netlist', say('boardlink.m.odb.the_netlist_holds_points_the', { found: r.netlist.length, wantPoints }));
  const netCount = board.nets.size + 1; if (r.nets.length !== netCount) bad('odb.nets', say('boardlink.m.odb.the_netlist_names_nets_the', { found: r.nets.length, netCount: (netCount - 1) }));
  else for (const p of board.parts) for (const pad of p.pads) { const n = p.padNets[pad.num]; if (!n) continue; const w = board.padWorld(p, pad), pt = r.netlist.find((q) => Math.hypot(q.x * 25.4 - w.x, q.y * 25.4 - w.y) < 1e-3 && q.r !== undefined && r.nets[q.net] === n); if (!pt) { bad('odb.net', say('boardlink.m.odb.pad_is_not_on_net', { ref: p.ref, num: pad.num, n }), { ref: p.ref }); break; } }
  if (r.eda) { const sn = r.eda.nets.reduce((s, n) => s + n.snt.length, 0), want = board.parts.reduce((s, p) => s + p.pads.length, 0); if (sn !== want) bad('odb.eda', say('boardlink.m.odb.eda_data_has_toeprint_subnets', { sn, want })); } else bad('odb.eda', say('boardlink.m.odb.no_eda_data_file'));
  return { ok: problems.length === 0, problems, counts, read: r };
}

// ------------------------------------------------------------------------------------------------------------------------------ ustar archive
/** { path: text } → Uint8Array (a ustar tar, no compression). Paths over 100 characters use the prefix field. */
export function tarStore(files) {
  const enc = new TextEncoder(), blocks = [];
  const put = (arr, off, s, len) => { const b = enc.encode(s); for (let i = 0; i < len; i++) arr[off + i] = i < b.length ? b[i] : 0; };
  for (const [path, text] of Object.entries(files)) {
    const data = enc.encode(text), h = new Uint8Array(512); let name = path, prefix = '';
    if (enc.encode(path).length > 100) { const i = path.lastIndexOf('/', 155); if (i > 0 && path.length - i - 1 <= 100) { prefix = path.slice(0, i); name = path.slice(i + 1); } }
    put(h, 0, name, 100); put(h, 100, '0000644\0', 8); put(h, 108, '0000000\0', 8); put(h, 116, '0000000\0', 8); put(h, 124, data.length.toString(8).padStart(11, '0') + '\0', 12); put(h, 136, '00000000000\0', 12);
    put(h, 148, '        ', 8); h[156] = 48; put(h, 257, 'ustar\0', 6); put(h, 263, '00', 2); put(h, 345, prefix, 155);
    let sum = 0; for (let i = 0; i < 512; i++) sum += h[i]; put(h, 148, sum.toString(8).padStart(6, '0') + '\0 ', 8);
    blocks.push(h, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((s, b) => s + b.length, 0), out = new Uint8Array(total); let o = 0; for (const b of blocks) { out.set(b, o); o += b.length; }
  return out;
}
/** Uint8Array (ustar) → { path: text }. Reads what tarStore writes (regular files, prefix field). */
export function tarRead(bytes) {
  const dec = new TextDecoder(), files = {}; let o = 0;
  const str = (a, n) => { let e = 0; while (e < n && a[e] !== 0) e++; return dec.decode(a.subarray(0, e)); };
  while (o + 512 <= bytes.length) {
    const h = bytes.subarray(o, o + 512); if (h.every((v) => v === 0)) break;
    const size = parseInt(str(h.subarray(124), 12).trim() || '0', 8), prefix = str(h.subarray(345), 155), name = (prefix ? prefix + '/' : '') + str(h, 100);
    files[name] = dec.decode(bytes.subarray(o + 512, o + 512 + size)); o += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
