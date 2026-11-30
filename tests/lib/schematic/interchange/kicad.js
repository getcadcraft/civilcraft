/* SPDX-License-Identifier: Apache-2.0 */
/**
 * kicad.js — schematic files of the .kicad_sch kind, read and written (0.12 CL.7). Clean room: written from the project's published developer documentation
 * ("S-Expression Format", "Schematic File Format", "Symbol Library File Format"): the header, lib_symbols, symbol / pin / property / wire / junction / label /
 * global_label / hierarchical_label / text / no_connect / sheet items. The documentation does not state the y direction, the rotation direction or the mirror
 * rule; what we use (sheet y down, symbol-library y up, angles counterclockwise as seen, mirror tried in both orders and the one that meets wires kept) was
 * found by checking files we wrote ourselves, and has not been opened in their program. No source of that program was read.
 *
 * Units are millimetres; our drawing units are 10 per millimetre.
 * readKicad(text) → { plan, problems };  writeKicad(plan) → { text, problems, skipped }.   plan: see index.js.
 */
import { parse, q, kid, kids, num } from './sexpr.js';
import { resolve, turn, spiral, routeNets } from './geometry.js';
import { KICAD_SYMBOLS, MODEL_OUT, MODEL_MAP, MODEL_KIND } from './symbols.js';
import { normValue, valueOf, toDialect } from './units.js';
import { parseSource, writeSource, applyModel, readAnalysis } from './spicevals.js';

const U = 10, MM = 1e4;   // our units per mm; integer steps per mm used for exact point matching
const VERSION = '20230121', GENERATOR = 'cadcraft';
const r4 = (v) => Math.round(v * MM);
const mm = (i) => Number((i / MM).toFixed(4));
export const kicadSymbolFor = (type) => KICAD_SYMBOLS.find((e) => e.type === type) || null;

/** A local (symbol library, y up) offset → sheet offset (y down) for an angle (counterclockwise, degrees) and a mirror: order 0 mirror first, order 1 rotate first. */
function toSheet(px, py, angle, mirror, order) {
  const mir = (x, y) => (mirror === 'x' ? [x, -y] : mirror === 'y' ? [-x, y] : [x, y]);
  const rot = (x, y) => { switch ((((Math.round(angle / 90)) % 4) + 4) % 4) { case 1: return [-y, x]; case 2: return [-x, -y]; case 3: return [y, -x]; default: return [x, y]; } };
  const [x, y] = order === 0 ? rot(...mir(px, py)) : mir(...rot(px, py));
  return [x, -y];
}

const uuidGen = (seed = 1) => () => {
  let s = seed >>> 0; const h = [];
  for (let i = 0; i < 4; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; h.push(s.toString(16).padStart(8, '0')); }
  seed = (s ^ 0x9e3779b9) >>> 0 || 1;
  const x = h.join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-${'89ab'[parseInt(x[16], 16) & 3]}${x.slice(17, 20)}-${x.slice(20, 32)}`;
};

// ---------------------------------------------------------------------------------------------------------------- reading
function libPins(def, unit) {
  const pins = [];
  const walk = (node, u) => {
    for (const c of node.slice(1)) {
      if (!Array.isArray(c)) continue;
      if (c[0] === 'pin') { const at = kid(c, 'at'), name = kid(c, 'name'), number = kid(c, 'number'); if (at) pins.push({ name: name ? String(name[1]) : '', number: number ? String(number[1]) : '', x: num(at[1]), y: num(at[2]), unit: u }); }
      else if (c[0] === 'symbol' && typeof c[1] === 'string') { const m = /_(\d+)_(\d+)$/.exec(c[1]); walk(c, m ? +m[1] : u); }
    }
  };
  walk(def, 0);
  return pins.filter((p) => p.unit === 0 || p.unit === unit);
}

export function readKicad(input) {
  const text = typeof input === 'string' ? input.replace(/^﻿/, '') : new TextDecoder('utf-8').decode(input).replace(/^﻿/, ''), problems = [];
  let root; try { root = parse(text); } catch (e) { return { plan: null, problems: [{ key: 'files.kicad.notsexpr' }] }; }
  if (!root || root[0] !== 'kicad_sch') return { plan: null, problems: [{ key: 'files.kicad.notsch' }] };
  const version = (kid(root, 'version') || [])[1];
  const libs = new Map();
  for (const d of kids(kid(root, 'lib_symbols') || [], 'symbol')) libs.set(String(d[1]), d);
  const notes = [], parts = [], flags = [], labels = [], segments = [], junctions = [], pointsExtra = [];
  const rawOf = (n) => text.slice(n.start, n.end);
  const props = (n) => { const o = {}; for (const p of kids(n, 'property')) o[String(p[1])] = String(p[2] ?? ''); return o; };
  const unmapped = [];
  const placedList = [];
  for (const it of root.slice(1)) {
    if (!Array.isArray(it)) continue;
    const k = it[0];
    if (k === 'wire') { const pts = kids(kid(it, 'pts') || [], 'xy'); if (pts.length === 2) segments.push([r4(num(pts[0][1])), r4(num(pts[0][2])), r4(num(pts[1][1])), r4(num(pts[1][2]))]); else notes.push({ kind: 'wire', text: rawOf(it), raw: [rawOf(it)], why: 'badwire', format: 'kicad' }); }
    else if (k === 'junction') { const a = kid(it, 'at'); if (a) junctions.push({ x: r4(num(a[1])), y: r4(num(a[2])) }); }
    else if (k === 'label' || k === 'global_label' || k === 'hierarchical_label') { const a = kid(it, 'at'); if (a && typeof it[1] === 'string') labels.push({ name: it[1], x: r4(num(a[1])), y: r4(num(a[2])), kind: k }); }
    else if (k === 'text') notes.push({ kind: /^\s*\./.test(String(it[1])) ? 'directive' : 'comment', text: String(it[1]), raw: [rawOf(it)], why: /^\s*\./.test(String(it[1])) ? 'directive' : 'comment', format: 'kicad' });
    else if (k === 'symbol' && kid(it, 'lib_id')) placedList.push(it);
    else if (['no_connect', 'sheet', 'bus', 'bus_entry', 'bus_alias', 'polyline', 'rectangle', 'circle', 'arc', 'image', 'text_box', 'rule_area', 'netclass_flag'].includes(k)) notes.push({ kind: k === 'sheet' ? 'sheet' : 'graphics', text: rawOf(it).slice(0, 300), raw: [rawOf(it)], why: k === 'sheet' ? 'sheet' : k === 'no_connect' ? 'noconnect' : 'graphics', name: k, format: 'kicad' });
    // header, lib_symbols, sheet_instances, symbol_instances, embedded_fonts, uuid, paper, title_block: rewritten
  }
  // placed symbols
  const ptsOfPlaced = [];
  for (const sy of placedList) {
    const libId = String(kid(sy, 'lib_id')[1]), libName = kid(sy, 'lib_name') ? String(kid(sy, 'lib_name')[1]) : libId, def = libs.get(libName) || libs.get(libId);
    const at = kid(sy, 'at') || ['at', '0', '0', '0'], X = num(at[1]), Y = num(at[2]), angle = num(at[3]);
    const mirror = kid(sy, 'mirror') ? String(kid(sy, 'mirror')[1]) : '', unit = kid(sy, 'unit') ? parseInt(kid(sy, 'unit')[1], 10) : 1, pr = props(sy);
    const short = libId.split(':').pop();
    const isPower = def && !!kid(def, 'power');
    const pinsLocal = def ? libPins(def, unit) : [];
    const abs = (order) => pinsLocal.map((p) => { const [dx, dy] = toSheet(p.x, p.y, angle, mirror, order); return { ...p, ax: r4(X + dx), ay: r4(Y + dy) }; });
    ptsOfPlaced.push({ sy, libId, libName, def, short, isPower, pinsLocal, abs, pr, X, Y, angle, mirror, unit });
  }
  const hit = new Set(); for (const [a, b, c, d] of segments) { hit.add(a + ',' + b); hit.add(c + ',' + d); } for (const l of labels) hit.add(l.x + ',' + l.y); for (const j of junctions) hit.add(j.x + ',' + j.y);
  const onWire = (x, y) => segments.some(([a, b, c, d]) => ((a === c && x === a && y >= Math.min(b, d) && y <= Math.max(b, d)) || (b === d && y === b && x >= Math.min(a, c) && x <= Math.max(a, c))));
  const chosen = ptsOfPlaced.map((P) => {
    const cands = P.mirror ? [P.abs(0), P.abs(1)] : [P.abs(0)];
    let best = cands[0], bs = -1;
    for (const c of cands) { const sc = c.filter((p) => hit.has(p.ax + ',' + p.ay) || onWire(p.ax, p.ay)).length; if (sc > bs) { bs = sc; best = c; } }
    return best;
  });
  const powerFlags = [], dirNotes = [];
  ptsOfPlaced.forEach((P, pi) => {
    const abs = chosen[pi];
    if (P.isPower) { const name = P.pr.Value || P.short; for (const p of abs) powerFlags.push({ x: p.ax, y: p.ay, name }); return; }
    const e = KICAD_SYMBOLS.find((s) => s.lib.some((re) => re.test(P.short)));
    const unm = (why, extra = {}) => { const n = { kind: 'symbol', text: P.libId + (P.pr.Reference ? ' ' + P.pr.Reference : '') + (P.pr.Value ? ' ' + P.pr.Value : ''), raw: [rawOf(P.sy)], why, name: P.libId, libName: P.libName, libRaw: P.def ? rawOf(P.def) : '', format: 'kicad', ...extra }; notes.push(n); };
    if (!e || !P.def) return unm(e ? 'nolib' : 'nosymbol');
    // our pin -> the file's pin: by name, then by number
    const pinsFile = {}, pinsOur = {};
    let okPins = true;
    for (const [id, m] of Object.entries(e.pins)) {
      let f = null;
      for (const nmx of m.names || []) { f = abs.find((p) => p.name === nmx); if (f) break; }
      if (!f) for (const nb of m.numbers || []) { f = abs.find((p) => p.number === nb); if (f) break; }
      if (!f) { okPins = false; break; }
      pinsFile[id] = [f.ax, f.ay];
    }
    if (!okPins) return unm('pinmismatch');
    const values = {}, extra = {}, partNotes = [], pr = P.pr;
    let type = e.type;
    const valueText = pr.Value ?? '';
    if (e.kind === 'value') { const n = normValue(valueText, 'eda'); values[e.key] = n.ok ? n.text : valueText; if (!n.ok) partNotes.push({ why: 'badvalue', text: valueText }); }
    else if (e.kind === 'source') {
      const sp = pr['Sim.Params'] || '', kv = {}; for (const m of sp.matchAll(/([A-Za-z_]\w*)\s*=\s*([^\s=]+)/g)) kv[m[1].toLowerCase()] = m[2];
      let texts = [valueText];
      if (!/\(|^\s*[+-]?[\d.]/.test(valueText) || /^\s*[a-z]/i.test(valueText)) {   // the Value is a name (VDC, V1): look to the parameters
        if (e.type === 'VAC' && (kv.f || kv.freq)) texts = [`SIN(${kv.dc ?? kv.off ?? 0} ${kv.ampl ?? kv.amp ?? 1} ${kv.f ?? kv.freq})`];
        else if (e.type === 'VPULSE' && (kv.y2 !== undefined || kv.v2 !== undefined)) texts = [`PULSE(${kv.y1 ?? kv.v1 ?? 0} ${kv.y2 ?? kv.v2} ${kv.td ?? 0} ${kv.tr ?? 0} ${kv.tf ?? 0} ${kv.tw ?? kv.pw ?? 0} ${kv.per ?? 0})`];
        else if (kv.dc !== undefined) texts = ['DC ' + kv.dc + (kv.ac !== undefined ? ' AC ' + kv.ac : '')];
      }
      const r = parseSource(e.type === 'I', texts, 'eda');
      if (e.type === 'VAC' && r.type !== 'VAC') { /* a sine source with no readable sine: keep what was read as DC */ }
      type = r.type; Object.assign(values, r.values); partNotes.push(...r.notes);
    } else if (e.kind === 'diode' || e.kind === 'bjt' || e.kind === 'mos') {
      const sp = pr.CC_Params || pr['Sim.Params'] || '', params = {};
      for (const m of sp.matchAll(/([A-Za-z_]\w*)\s*=\s*([^\s=]+)/g)) params[m[1].toLowerCase()] = m[2];
      const left = applyModel(e.type, { params }, values);
      if (left.length) partNotes.push({ why: 'modelleft', text: left.join(' ') });
      if (valueText) extra.model = valueText;
      if (!sp) partNotes.push({ why: 'nomodel', text: valueText });
    } else if (e.kind === 'params') {   // CL.0 finish: our learner parts; every typed value rides in CC_Params
      const sp = pr.CC_Params || '', kv = {};
      for (const m of sp.matchAll(/([A-Za-z_]\w*)=([^\s=]+)/g)) kv[m[1]] = m[2];
      for (const k of e.keys) if (kv[k] !== undefined) values[k] = kv[k];
      if (!sp) {
        const n = e.main ? normValue(valueText, 'eda') : { ok: false };
        if (n.ok) values[e.main] = n.text;
        partNotes.push({ why: 'paramsdefault', text: P.libId + (valueText ? ' ' + valueText : '') });
        if (e.guess) partNotes.push({ why: e.guess, text: P.libId });
      }
    } else if (e.kind === 'opamp') {
      const gm = /gain\s*=\s*([^\s]+)/i.exec(pr.CC_Params || ''); values.gain = gm ? normValue(gm[1]).text : '1e5';
      if (!gm) partNotes.push({ why: 'opampideal', text: P.libId });
    }
    const pins = {}, xs = [], ys = [];
    for (const [id, [x, y]] of Object.entries(pinsFile)) { pins[id] = [Math.round(mm(x) * U), Math.round(mm(y) * U)]; xs.push(pins[id][0]); ys.push(pins[id][1]); }
    parts.push({ type, tag: pr.Reference || '', values, extra, fileType: e.type, pins, pinsFile, x: Math.round(xs.reduce((s, v) => s + v, 0) / xs.length), y: Math.round(ys.reduce((s, v) => s + v, 0) / ys.length), notes: partNotes, raw: [rawOf(P.sy)] });
  });
  const points = [];
  for (const pt of parts) for (const [x, y] of Object.values(pt.pinsFile)) points.push({ x, y });
  for (const f of powerFlags) points.push({ x: f.x, y: f.y });
  for (const l of labels) points.push({ x: l.x, y: l.y });
  for (const j of junctions) points.push({ x: j.x, y: j.y });
  const geo = resolve({ points, segments }), nets = new Map();
  const net = (r) => nets.get(r) || nets.set(r, { name: '', ground: false, pins: [], names: [] }).get(r);
  parts.forEach((pt, i) => { for (const [id, [x, y]] of Object.entries(pt.pinsFile)) net(geo.rootOf(x, y)).pins.push([i, id]); });
  for (const f of powerFlags) { const n = net(geo.rootOf(f.x, f.y)); if (/^(gnd|0)$/i.test(f.name)) n.ground = true; else n.names.push(f.name); }
  for (const l of labels) { const n = net(geo.rootOf(l.x, l.y)); if (l.name === '0') n.ground = true; else n.names.push(l.name); }
  const outNets = [];
  for (const n of nets.values()) {
    n.names = [...new Set(n.names)];
    if (n.names.length > 1 || (n.ground && n.names.length)) problems.push({ key: 'files.kicad.twonames', vars: { names: (n.ground ? ['0', ...n.names] : n.names).join(', ') } });
    const name = n.ground ? '' : n.names[0] || '';
    if (n.pins.length >= 2 || ((n.ground || name) && n.pins.length)) outNets.push({ name, ground: n.ground, pins: n.pins });
  }
  if (labels.some((l) => l.kind === 'hierarchical_label')) notes.push({ kind: 'sheet', text: labels.filter((l) => l.kind === 'hierarchical_label').map((l) => l.name).join(', '), raw: [], why: 'hierlabel', format: 'kicad' });
  // directives: text items that begin with a dot are SPICE cards
  const directives = notes.filter((n) => n.kind === 'directive').map((n) => ({ text: n.text, kind: /^\s*\.(tran|ac|op)\b/i.test(n.text) ? 'analysis' : /^\s*\.param\b/i.test(n.text) ? 'param' : 'other', raw: n.raw[0], format: 'kicad' }));
  return { plan: { format: 'kicad', title: '', version, parts, nets: outNets, notes: notes.filter((n) => n.kind !== 'directive'), directives, analyses: directives.filter((d) => d.kind === 'analysis').map((d) => ({ ...readAnalysis(d.text), card: d.text })).filter((a) => a.type) }, problems };
}

// ---------------------------------------------------------------------------------------------------------------- writing
const STROKE = '(stroke (width 0.254) (type default))', NOFILL = '(fill (type none))', FILLED = '(fill (type outline))';   // i18n-ignore: text written into a KiCad file
const poly = (pts, fill = NOFILL) => `(polyline (pts ${pts.map(([x, y]) => `(xy ${x} ${y})`).join(' ')}) ${STROKE} ${fill})`;   // i18n-ignore: text written into a KiCad file
const rect = (a, b) => `(rectangle (start ${a[0]} ${a[1]}) (end ${b[0]} ${b[1]}) ${STROKE} ${NOFILL})`;   // i18n-ignore: text written into a KiCad file
const circ = (c, r, fill = NOFILL) => `(circle (center ${c[0]} ${c[1]}) (radius ${r}) ${STROKE} ${fill})`;   // i18n-ignore: text written into a KiCad file
const pinx = (name, number, x, y, a, len, type = 'passive', hide = false) => `(pin ${type} line (at ${x} ${y} ${a}) (length ${len})${hide ? ' hide' : ''} (name ${q(name)} (effects (font (size 1.27 1.27)))) (number ${q(number)} (effects (font (size 1.27 1.27)))))`;   // i18n-ignore: text written into a KiCad file
const arrow = (tip, d, n, size = 0.9, w = 0.4) => { const back = [tip[0] - size * d[0], tip[1] - size * d[1]]; return poly([tip, [back[0] + w * n[0], back[1] + w * n[1]], [back[0] - w * n[0], back[1] - w * n[1]], tip].map(([x, y]) => [Number(x.toFixed(3)), Number(y.toFixed(3))]), FILLED); };
const bumps = () => { const pts = []; for (let b = 0; b < 3; b++) { const cy = 1.69 - b * 1.69; for (let s = 0; s <= 8; s++) { const a = Math.PI / 2 - (s / 8) * Math.PI; pts.push([Number((0.1 + 0.85 * Math.cos(a)).toFixed(3)), Number((cy + 0.85 * Math.sin(a)).toFixed(3))]); } } return pts; };
const wave = (kind) => (kind === 'sin' ? Array.from({ length: 13 }, (_, i) => [Number((-1.5 + i * 0.25).toFixed(3)), Number((0.8 * Math.sin((i / 12) * 2 * Math.PI)).toFixed(3))]) : [[-1.5, -0.8], [-1.5, 0.8], [-0.2, 0.8], [-0.2, -0.8], [1.2, -0.8], [1.2, 0.8]]);
const src2 = (inner) => ({ gfx: [circ([0, 0], 2.54), ...inner], pins: [{ name: '+', number: '1', x: 0, y: 5.08, a: 270, len: 2.54 }, { name: '-', number: '2', x: 0, y: -5.08, a: 90, len: 2.54 }], ref: 'V' });
const dioArrow = () => [poly([[-0.5, 2.2], [0.7, 3.4]]), poly([[0.5, 1.4], [1.7, 2.6]])];
export const DEFS = {
  'Device:R': { ref: 'R', gfx: [rect([-1.016, 2.54], [1.016, -2.54])], pins: [{ name: '~', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '~', number: '2', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Device:C': { ref: 'C', gfx: [poly([[-2.032, 0.762], [2.032, 0.762]]), poly([[-2.032, -0.762], [2.032, -0.762]])], pins: [{ name: '~', number: '1', x: 0, y: 3.81, a: 270, len: 3.048 }, { name: '~', number: '2', x: 0, y: -3.81, a: 90, len: 3.048 }] },
  'Device:L': { ref: 'L', gfx: [poly(bumps())], pins: [{ name: '1', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '2', number: '2', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Device:D': { ref: 'D', gfx: [poly([[1.27, 1.27], [1.27, -1.27], [-1.27, 0], [1.27, 1.27]], FILLED), poly([[-1.27, 1.27], [-1.27, -1.27]])], pins: [{ name: 'K', number: '1', x: -3.81, y: 0, a: 0, len: 2.54 }, { name: 'A', number: '2', x: 3.81, y: 0, a: 180, len: 2.54 }] },
  'Device:LED': { ref: 'D', gfx: [poly([[1.27, 1.27], [1.27, -1.27], [-1.27, 0], [1.27, 1.27]], FILLED), poly([[-1.27, 1.27], [-1.27, -1.27]]), ...dioArrow()], pins: [{ name: 'K', number: '1', x: -3.81, y: 0, a: 0, len: 2.54 }, { name: 'A', number: '2', x: 3.81, y: 0, a: 180, len: 2.54 }] },
  // CL.0 finish: our own drawings under the library names (the file carries its own symbol definitions)
  'Device:D_Zener': { ref: 'D', gfx: [poly([[1.27, 1.27], [1.27, -1.27], [-1.27, 0], [1.27, 1.27]], FILLED), poly([[-0.77, 1.77], [-1.27, 1.27], [-1.27, -1.27], [-1.77, -0.77]])], pins: [{ name: 'K', number: '1', x: -3.81, y: 0, a: 0, len: 2.54 }, { name: 'A', number: '2', x: 3.81, y: 0, a: 180, len: 2.54 }] },
  'Device:Battery': { ref: 'BT', gfx: [poly([[-1.524, 1.27], [1.524, 1.27]]), poly([[-0.762, 0.508], [0.762, 0.508]]), poly([[-1.524, -0.254], [1.524, -0.254]]), poly([[-0.762, -1.016], [0.762, -1.016]])], pins: [{ name: '+', number: '1', x: 0, y: 3.81, a: 270, len: 2.54 }, { name: '-', number: '2', x: 0, y: -3.81, a: 90, len: 2.794 }] },
  'Device:R_Potentiometer': { ref: 'RV', gfx: [rect([-1.016, 2.54], [1.016, -2.54]), poly([[3.81, 0], [1.27, 0]]), arrow([1.27, 0], [-1, 0], [0, 1], 0.9, 0.4)], pins: [{ name: '1', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '2', number: '2', x: 3.81, y: 0, a: 180, len: 2.54 }, { name: '3', number: '3', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Device:Transformer_1P_1S': { ref: 'T', gfx: [poly(bumps().map(([x, y]) => [Number((x - 2.54).toFixed(3)), y])), poly(bumps().map(([x, y]) => [Number((2.54 - x).toFixed(3)), y])), poly([[-0.254, 2.54], [-0.254, -2.54]]), poly([[0.254, 2.54], [0.254, -2.54]])], pins: [{ name: 'AA', number: '1', x: -5.08, y: 2.54, a: 0, len: 2.54 }, { name: 'AB', number: '2', x: -5.08, y: -2.54, a: 0, len: 2.54 }, { name: 'SA', number: '3', x: 5.08, y: 2.54, a: 180, len: 2.54 }, { name: 'SB', number: '4', x: 5.08, y: -2.54, a: 180, len: 2.54 }] },
  'Switch:SW_SPST': { ref: 'SW', gfx: [circ([-2.54, 0], 0.508), circ([2.54, 0], 0.508), poly([[-2.54, 0], [2.286, 1.27]])], pins: [{ name: '1', number: '1', x: -5.08, y: 0, a: 0, len: 2.032 }, { name: '2', number: '2', x: 5.08, y: 0, a: 180, len: 2.032 }] },
  'Switch:SW_Push': { ref: 'SW', gfx: [circ([-2.54, 0], 0.508), circ([2.54, 0], 0.508), poly([[-2.54, 1.27], [2.54, 1.27]]), poly([[0, 1.27], [0, 3.048]]), poly([[-1.27, 3.048], [1.27, 3.048]])], pins: [{ name: '1', number: '1', x: -5.08, y: 0, a: 0, len: 2.032 }, { name: '2', number: '2', x: 5.08, y: 0, a: 180, len: 2.032 }] },
  'Device:Lamp': { ref: 'LA', gfx: [circ([0, 0], 2.54), poly([[-1.8, 1.8], [1.8, -1.8]]), poly([[-1.8, -1.8], [1.8, 1.8]])], pins: [{ name: '1', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '2', number: '2', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Device:Fuse': { ref: 'F', gfx: [rect([-0.762, 2.54], [0.762, -2.54]), poly([[0, 2.54], [0, -2.54]])], pins: [{ name: '1', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '2', number: '2', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Device:Buzzer': { ref: 'BZ', gfx: [circ([0, 0], 2.54), poly([[-0.8, 0], [0.8, 0]]), poly([[0, -0.8], [0, 0.8]])], pins: [{ name: '1', number: '1', x: 0, y: 3.81, a: 270, len: 1.27 }, { name: '2', number: '2', x: 0, y: -3.81, a: 90, len: 1.27 }] },
  'Simulation_SPICE:VDC': src2([poly([[-0.635, 1.27], [0.635, 1.27]]), poly([[0, 1.905], [0, 0.635]]), poly([[-0.635, -1.27], [0.635, -1.27]])]),
  'Simulation_SPICE:VSIN': src2([poly(wave('sin'))]),
  'Simulation_SPICE:VPULSE': src2([poly(wave('pulse'))]),
  'Simulation_SPICE:IDC': { ...src2([poly([[0, 1.5], [0, -1.5]]), arrow([0, -1.8], [0, -1], [1, 0], 0.8, 0.4)]), ref: 'I' },
  'Simulation_SPICE:OPAMP': { ref: 'U', gfx: [poly([[-5.08, 5.08], [5.08, 0], [-5.08, -5.08], [-5.08, 5.08]])], pins: [{ name: '+', number: '1', x: -7.62, y: 2.54, a: 0, len: 2.54 }, { name: '-', number: '2', x: -7.62, y: -2.54, a: 0, len: 2.54 }, { name: '~', number: '3', x: 7.62, y: 0, a: 180, len: 2.54 }] },
  'Device:Q_NPN_BCE': { ref: 'Q', gfx: [poly([[0, 1.905], [0, -1.905]]), poly([[0, 0.635], [2.54, 2.54]]), poly([[0, -0.635], [2.54, -2.54]]), arrow([2.286, -2.35], [0.8, -0.6], [0.6, 0.8])], pins: [{ name: 'B', number: '1', x: -5.08, y: 0, a: 0, len: 5.08 }, { name: 'C', number: '2', x: 2.54, y: 5.08, a: 270, len: 2.54 }, { name: 'E', number: '3', x: 2.54, y: -5.08, a: 90, len: 2.54 }] },
  'Device:Q_PNP_BCE': { ref: 'Q', gfx: [poly([[0, 1.905], [0, -1.905]]), poly([[0, 0.635], [2.54, 2.54]]), poly([[0, -0.635], [2.54, -2.54]]), arrow([0.45, -0.9], [-0.8, 0.6], [0.6, 0.8])], pins: [{ name: 'B', number: '1', x: -5.08, y: 0, a: 0, len: 5.08 }, { name: 'C', number: '2', x: 2.54, y: 5.08, a: 270, len: 2.54 }, { name: 'E', number: '3', x: 2.54, y: -5.08, a: 90, len: 2.54 }] },
  'Device:Q_NMOS_GSD': { ref: 'Q', gfx: [poly([[-1.905, 1.27], [-1.905, -1.27]]), poly([[-1.27, 1.905], [-1.27, -1.905]]), poly([[-1.27, 1.27], [2.54, 1.27], [2.54, 2.54]]), poly([[-1.27, -1.27], [2.54, -1.27], [2.54, -2.54]])], pins: [{ name: 'G', number: '1', x: -5.08, y: 0, a: 0, len: 3.175 }, { name: 'S', number: '2', x: 2.54, y: -5.08, a: 90, len: 2.54 }, { name: 'D', number: '3', x: 2.54, y: 5.08, a: 270, len: 2.54 }] },
  'Device:Q_PMOS_GSD': { ref: 'Q', gfx: [poly([[-1.905, 1.27], [-1.905, -1.27]]), poly([[-1.27, 1.905], [-1.27, -1.905]]), poly([[-1.27, 1.27], [2.54, 1.27], [2.54, 2.54]]), poly([[-1.27, -1.27], [2.54, -1.27], [2.54, -2.54]]), circ([-2.222, 0], 0.317)], pins: [{ name: 'G', number: '1', x: -5.08, y: 0, a: 0, len: 2.54 }, { name: 'S', number: '2', x: 2.54, y: -5.08, a: 90, len: 2.54 }, { name: 'D', number: '3', x: 2.54, y: 5.08, a: 270, len: 2.54 }] },
};
const GNDDEF = '(symbol "power:GND" (power) (pin_names (offset 0)) (in_bom no) (on_board yes) (property "Reference" "#PWR" (id 0) (at 0 -6.35 0) (effects (font (size 1.27 1.27)) hide)) (property "Value" "GND" (id 1) (at 0 -3.81 0) (effects (font (size 1.27 1.27)))) (property "Footprint" "" (id 2) (at 0 0 0) (effects (font (size 1.27 1.27)) hide)) (property "Datasheet" "" (id 3) (at 0 0 0) (effects (font (size 1.27 1.27)) hide)) (symbol "GND_0_1" ' + poly([[0, 0], [0, -1.27], [1.27, -1.27], [0, -2.54], [-1.27, -1.27], [0, -1.27]]) + ') (symbol "GND_1_1" ' + pinx('GND', '1', 0, 0, 270, 0, 'power_in', true) + '))';   // i18n-ignore: text written into a KiCad file

function defText(lib) {
  const d = DEFS[lib], short = lib.split(':').pop();
  const prop = (k, v, id, y, hide) => `(property ${q(k)} ${q(v)} (id ${id}) (at 0 ${y} 0) (effects (font (size 1.27 1.27))${hide ? ' hide' : ''}))`;   // i18n-ignore: text written into a KiCad file
  return `(symbol ${q(lib)} (in_bom yes) (on_board yes) ${prop('Reference', d.ref, 0, 6.35)} ${prop('Value', short, 1, -6.35)} ${prop('Footprint', '', 2, 0, true)} ${prop('Datasheet', '~', 3, 0, true)} (symbol ${q(short + '_0_1')} ${d.gfx.join(' ')}) (symbol ${q(short + '_1_1')} ${d.pins.map((p) => pinx(p.name, p.number, p.x, p.y, p.a, p.len)).join(' ')}))`;   // i18n-ignore: text written into a KiCad file
}

export function writeKicad(plan) {
  const problems = [], skipped = [], uid = uuidGen(20231121), root = uid();
  const lib = new Set(), items = [], extraLib = new Map();
  const placed = [], idx = new Map();
  const netOfPin = new Map(); plan.nets.forEach((n, ni) => n.pins.forEach(([i, id]) => netOfPin.set(i + '.' + id, ni)));
  const occupied = new Map();
  plan.parts.forEach((p, i) => {
    const e = kicadSymbolFor(p.type);
    if (!e) { skipped.push({ kind: 'part', tag: p.tag, type: p.type }); return; }
    const def = DEFS[e.write], names = e.pins;
    // pin local positions (library frame) by our pin id
    const local = {};
    for (const [id, m] of Object.entries(names)) { const dp = def.pins.find((x) => (m.names || []).includes(x.name) || (m.numbers || []).includes(x.number)); if (!dp) continue; local[id] = [dp.x, dp.y, dp.number]; }
    // the angle whose pins sit closest to ours
    const ids = Object.keys(local).filter((id) => p.pins && p.pins[id]);
    const ours = ids.map((id) => [p.pins[id][0] / U, p.pins[id][1] / U]);
    const cen = (arr) => [arr.reduce((s, v) => s + v[0], 0) / arr.length, arr.reduce((s, v) => s + v[1], 0) / arr.length];
    const [cx, cy] = cen(ours);
    let best = null;
    for (const a of [0, 90, 180, 270]) {
      const rel = ids.map((id) => toSheet(local[id][0], local[id][1], a, '', 0)), [rx, ry] = cen(rel); let err = 0;
      ids.forEach((id, j) => { err += Math.hypot(rel[j][0] - rx - (ours[j][0] - cx), rel[j][1] - ry - (ours[j][1] - cy)); });
      if (!best || err < best.err - 1e-9) best = { a, err, rx, ry };
    }
    const bx = Math.round((cx - best.rx) / 2.54), by = Math.round((cy - best.ry) / 2.54);
    let X = 0, Y = 0, pins = null;
    for (const [sx, sy] of spiral(8)) {
      X = Number(((bx + sx) * 2.54).toFixed(2)); Y = Number(((by + sy) * 2.54).toFixed(2));
      const cand = {}; let free = true;
      for (const id of Object.keys(local)) { const [dx, dy] = toSheet(local[id][0], local[id][1], best.a, '', 0); cand[id] = [r4(X + dx), r4(Y + dy)]; const o = occupied.get(cand[id].join(',')), mine = netOfPin.has(i + '.' + id) ? netOfPin.get(i + '.' + id) : -1 - i; if (o !== undefined && o !== mine) free = false; }
      if (free) { pins = cand; break; }
    }
    if (!pins) { problems.push({ key: 'files.write.crowded', vars: { what: p.tag || p.type } }); X = Number((bx * 2.54).toFixed(2)); Y = Number((by * 2.54).toFixed(2)); pins = {}; for (const id of Object.keys(local)) { const [dx, dy] = toSheet(local[id][0], local[id][1], best.a, '', 0); pins[id] = [r4(X + dx), r4(Y + dy)]; } }
    for (const id of Object.keys(pins)) occupied.set(pins[id].join(','), netOfPin.has(i + '.' + id) ? netOfPin.get(i + '.' + id) : -1 - i);
    lib.add(e.write); idx.set(i, placed.length); placed.push({ i, e, X, Y, a: best.a, pins, local });
  });
  // symbols
  const v = (p, k) => (p.values || {})[k];
  placed.forEach((pl) => {
    const p = plan.parts[pl.i], e = pl.e, vals = p.values || {}, tag = p.tag || p.type;
    let value = '', cc = '';
    if (e.kind === 'value') value = toDialect(vals[e.key] ?? '', 'eda');
    else if (e.kind === 'source') { const [a, b] = writeSource(p.type, vals); value = a + (b ? ' ' + b : ''); }
    else if (e.kind === 'diode' || e.kind === 'bjt' || e.kind === 'mos') { const kind = MODEL_KIND[p.type]; value = p.type; cc = MODEL_OUT[kind].filter(([k]) => vals[k] !== undefined && String(vals[k]).trim() !== '').map(([k, n]) => `${n}=${vals[k]}`).join(' '); }
    else if (e.kind === 'opamp') { value = 'OPAMP'; cc = `gain=${vals.gain ?? '1e5'}`; }
    else if (e.kind === 'params') { value = e.main && vals[e.main] !== undefined ? toDialect(vals[e.main], 'eda') : p.type === 'SW' ? (vals.closed === 'yes' ? 'closed' : 'open') : p.type; cc = e.keys.filter((k) => vals[k] !== undefined && String(vals[k]).trim() !== '' && !/\s/.test(String(vals[k]))).map((k) => `${k}=${vals[k]}`).join(' '); }
    const hidden = '(effects (font (size 1.27 1.27)) hide)', shown = '(effects (font (size 1.27 1.27)) (justify left))';   // i18n-ignore: text written into a KiCad file
    const def = DEFS[e.write];
    items.push(`(symbol (lib_id ${q(e.write)}) (at ${pl.X} ${pl.Y} ${pl.a}) (unit 1) (in_bom yes) (on_board yes) (uuid ${uid()}) ` +   // i18n-ignore: text written into a KiCad file
      `(property "Reference" ${q(tag)} (id 0) (at ${(pl.X + 3.81).toFixed(2)} ${(pl.Y - 1.27).toFixed(2)} 0) ${shown}) ` +   // i18n-ignore: text written into a KiCad file
      `(property "Value" ${q(value)} (id 1) (at ${(pl.X + 3.81).toFixed(2)} ${(pl.Y + 1.27).toFixed(2)} 0) ${shown}) ` +   // i18n-ignore: text written into a KiCad file
      `(property "Footprint" "" (id 2) (at ${pl.X} ${pl.Y} 0) ${hidden}) (property "Datasheet" "~" (id 3) (at ${pl.X} ${pl.Y} 0) ${hidden})` +   // i18n-ignore: text written into a KiCad file
      (cc ? ` (property "CC_Params" ${q(cc)} (id 4) (at ${pl.X} ${pl.Y} 0) ${hidden})` : '') + ' ' +   // i18n-ignore: text written into a KiCad file
      def.pins.map((x) => `(pin ${q(x.number)} (uuid ${uid()}))`).join(' ') + ` (instances (project "cadcraft" (path "/${root}" (reference ${q(tag)}) (unit 1)))))`);   // i18n-ignore: text written into a KiCad file
  });
  // nets
  const pt = (i, id) => { const k = idx.get(i); return k === undefined ? null : placed[k].pins[id] || null; };
  const netPins = plan.nets.map((n) => n.pins.map(([i, id]) => ({ i, id, p: pt(i, id) })).filter((x) => x.p));
  let pwr = 0;
  const gndAt = (x, y) => `(symbol (lib_id "power:GND") (at ${mm(x)} ${mm(y)} 0) (unit 1) (in_bom no) (on_board yes) (uuid ${uid()}) (property "Reference" "#PWR${String(++pwr).padStart(2, '0')}" (id 0) (at ${mm(x)} ${mm(y) - 6.35} 0) (effects (font (size 1.27 1.27)) hide)) (property "Value" "GND" (id 1) (at ${mm(x)} ${mm(y) + 3.81} 0) (effects (font (size 1.27 1.27)))) (property "Footprint" "" (id 2) (at ${mm(x)} ${mm(y)} 0) (effects (font (size 1.27 1.27)) hide)) (property "Datasheet" "" (id 3) (at ${mm(x)} ${mm(y)} 0) (effects (font (size 1.27 1.27)) hide)) (pin "1" (uuid ${uid()})) (instances (project "cadcraft" (path "/${root}" (reference "#PWR${String(pwr).padStart(2, '0')}") (unit 1)))))`;   // i18n-ignore: text written into a KiCad file
  const lab = (name, x, y) => `(label ${q(name)} (at ${mm(x)} ${mm(y)} 0) (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid ${uid()}))`;   // i18n-ignore: text written into a KiCad file
  const wireItem = ([a, b, c, d]) => `(wire (pts (xy ${mm(a)} ${mm(b)}) (xy ${mm(c)} ${mm(d)})) (stroke (width 0) (type default)) (uuid ${uid()}))`;   // i18n-ignore: text written into a KiCad file
  const routed = routeNets(plan.nets.map((n, ni) => ({ pts: netPins[ni].map((x) => x.p), ground: n.ground })));
  const build = (force) => {
    const W = [], L = [], gnd = [];
    plan.nets.forEach((n, ni) => {
      const ps = netPins[ni]; if (!ps.length) return;
      if (n.ground) { for (const x of ps) gnd.push(x.p); return; }
      if (routed.flagged.has(ni) || (force && force.has(ni))) { const name = n.name || 'N' + String(ni + 1).padStart(3, '0'); for (const x of ps) L.push([name, ...x.p]); return; }
      for (const sg of routed.segs[ni] || []) W.push(sg);
      if (n.name) L.push([n.name, ...ps[0].p]);
    });
    return { W, L, gnd };
  };
  const check = (B) => {
    const pts = [...placed.flatMap((pl) => Object.values(pl.pins).map(([x, y]) => ({ x, y }))), ...B.L.map(([, x, y]) => ({ x, y }))];
    const g = resolve({ points: pts, segments: B.W }), bad = new Set(), root = new Map();
    plan.nets.forEach((n, ni) => { if (n.ground) return; const ps = netPins[ni]; for (const x of ps) { const r = g.rootOf(...x.p); if (root.has(r) && root.get(r) !== ni) { bad.add(ni); bad.add(root.get(r)); } else root.set(r, ni); } for (let k = 1; k < ps.length; k++) if (!g.same(...ps[0].p, ...ps[k].p)) bad.add(ni); });
    return bad;
  };
  let B = build(null); const bad = check(B);
  if (bad.size) { B = build(bad); problems.push({ key: 'files.kicad.flagged', vars: { n: bad.size } }); }
  else if (routed.flagged.size) problems.push({ key: 'files.kicad.flagged', vars: { n: routed.flagged.size } });
  const wires = B.W.map(wireItem), labels = B.L.map(([n, x, y]) => lab(n, x, y)), grounds = B.gnd.map(([x, y]) => gndAt(x, y));
  if (grounds.length) lib.add('power:GND');
  // notes
  let ty = 20;
  const maxy = Math.max(0, ...placed.map((pl) => pl.Y)) + 20;
  const texts = [], rawNotes = [];
  const textItem = (s) => { const t = `(text ${q(s)} (at 20 ${(maxy + ty).toFixed(2)} 0) (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid ${uid()}))`; ty += 5.08; return t; };   // i18n-ignore: text written into a KiCad file
  for (const d of plan.directives || []) { if (d.consumed) continue; if (d.format === 'kicad' && d.raw) rawNotes.push(d.raw); else texts.push(textItem(d.text.startsWith('.') ? d.text : d.text)); }
  for (const n of plan.notes || []) {
    if (n.format === 'kicad' && n.raw && n.raw.length) { rawNotes.push(...n.raw); if (n.kind === 'symbol' && n.libName && n.libRaw && !DEFS[n.libName]) extraLib.set(n.libName, n.libRaw); }
    else if (n.kind === 'comment' || n.kind === 'text') texts.push(textItem(String(n.text)));
    else if (n.kind === 'cosmetic') continue;
    else skipped.push({ kind: n.kind, text: n.text });
  }
  for (const s of skipped) problems.push({ key: s.kind === 'part' ? 'files.write.skippedpart' : 'files.write.skippednote', vars: { what: s.tag ? s.tag + ' (' + s.type + ')' : String(s.text || s.kind).slice(0, 60) } });
  const libText = [...lib].map((l) => (l === 'power:GND' ? GNDDEF : defText(l))).concat([...extraLib.values()]);
  const out = `(kicad_sch (version ${VERSION}) (generator ${q(GENERATOR)}) (uuid ${root}) (paper "A4")\n  (lib_symbols\n${libText.map((l) => '    ' + l).join('\n')}\n  )\n` +
    [...wires, ...labels, ...grounds, ...items, ...texts, ...rawNotes].map((l) => '  ' + l).join('\n') + `\n  (sheet_instances (path "/" (page "1")))\n)\n`;
  return { text: out, problems, skipped };
}
