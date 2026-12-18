/* SPDX-License-Identifier: Apache-2.0 */
/**
 * index.js — NASTRAN bulk data meshes (.nas, .bdf, .dat): reader, writer and the faces to show. DOM-free, written from the public
 * description of the format. One source (lib/nastran), copied into ModelCraft and PartCraft by tools/nastran/sync.mjs.
 *
 *   readBdf(textOrBytes) → { nodes: { ids, xyz: Float64Array }, elements: [{ type, eid, pid, g: [node index] }],
 *                            props: [{ card, pid, mid, t }], counts: { nodes, TYPE: n, … }, skipped: { CARD: n }, bad, coordSystems }
 *       small (8), large (16, "GRID*") and free (comma) field, tabs, continuation lines, reals without "E" ("1.5-3").
 *       Cards that are not read are counted by name in `skipped`; an element with a missing or repeated grid is counted in `bad`.
 *   writeBdf({ xyz, ids?, elements, props?, materials?, comments? }, { format: 'small'|'large'|'free' }) → text
 *       elements: { type?, pid, g: [node index] } — the type follows the node count inside its family when left out.
 *   surfaceGroups(model, { separate }) → [{ pid, solid, type, eid, faces: [[node index, …]] }]
 *       solid elements show their outer faces (per property id); with `separate` or fewer solid elements (default 50) each
 *       element is its own closed body. Faces point outwards. A curved (midside) face is split through its midside nodes.
 *
 * The format carries no unit and no up axis: the callers say which they assume.
 */

export const MAX_BYTES = 200 * 1024 * 1024;
export const MAX_NODES = 5000000, MAX_ELEMENTS = 5000000;
export const SEPARATE = 50;

/** corners per element card, and the largest node count (with midside nodes) */
export const ELEMENTS = {
  CTRIA3: { corners: 3, sizes: [3], solid: false }, CTRIA6: { corners: 3, sizes: [6], solid: false },
  CQUAD4: { corners: 4, sizes: [4], solid: false }, CQUAD8: { corners: 4, sizes: [8], solid: false },
  CTETRA: { corners: 4, sizes: [4, 10], solid: true }, CPENTA: { corners: 6, sizes: [6, 15], solid: true },
  CHEXA: { corners: 8, sizes: [8, 20], solid: true },
};

class NastranError extends Error { constructor(key, vars = {}) { super(key); this.code = key; this.vars = vars; } }
const fail = (key, vars) => { throw new NastranError(key, vars); };

export const isNastranName = (name) => /\.(nas|bdf|dat)$/i.test(name || '');

/** A NASTRAN real or integer: "1.5", "-.5", "1.5E-3", "1.5-3", "1.D+2"; blank → dflt; anything else → NaN. */
export function number(s, dflt = 0) {
  s = String(s ?? '').trim();
  if (!s) return dflt;
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eEdD]([+-]?\d+)|([+-]\d+))?$/.exec(s);
  if (!m) return NaN;
  const ex = m[2] ?? m[3];
  return ex === undefined ? Number(m[1]) : Number(m[1] + 'e' + ex);
}
const integer = (s) => { s = String(s ?? '').trim(); return /^\+?\d+$/.test(s) ? Number(s) : NaN; };

const expandTabs = (line) => {
  if (line.indexOf('\t') < 0) return line;
  let out = '';
  for (const ch of line) out += ch === '\t' ? ' '.repeat(8 - (out.length % 8)) : ch;
  return out;
};

/** The file's cards: { name, fields: [string] } with continuation lines joined on. */
export function cards(text, each) {
  const lines = String(text).split(/\r\n|\r|\n/);
  let start = 0;
  for (let i = 0; i < lines.length; i++) if (/^\s*BEGIN\s+BULK\b/i.test(lines[i])) { start = i + 1; break; }
  let card = null;
  const flush = () => { if (card) each(card); card = null; };
  for (let i = start; i < lines.length; i++) {
    let line = lines[i];
    const c = line.indexOf('$');
    if (c >= 0) line = line.slice(0, c);
    if (!line.trim()) continue;
    const free = line.indexOf(',') >= 0;
    let head, data;
    if (free) {
      const f = line.split(',').map((x) => x.trim());
      head = f[0].toUpperCase();
      data = f.slice(1);
      if (data.length > 8 && (data[8].startsWith('+') || data.length === 9)) data.splice(8, 1);   // the continuation marker
    } else {
      line = expandTabs(line);
      head = line.slice(0, 8).trim().toUpperCase();
    }
    const cont = !head || head[0] === '+' || head[0] === '*';
    const large = cont ? head[0] === '*' : head.endsWith('*');
    const width = large ? 4 : 8;
    if (!free) {
      data = [];
      const w = large ? 16 : 8;
      for (let k = 0; k < width; k++) data.push(line.slice(8 + k * w, 8 + (k + 1) * w).trim());
    } else while (data.length < width) data.push('');
    if (cont) { if (card) for (const x of data) card.fields.push(x); continue; }
    flush();
    const name = large ? head.slice(0, -1).trim() : head;
    if (/^ENDDATA/.test(name)) return;
    card = { name, fields: data };
  }
  flush();
}

export function readBdf(input) {
  let text = input;
  if (typeof input !== 'string') {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length > MAX_BYTES) fail('nas.err.too_big', { mb: Math.round(MAX_BYTES / 1048576) });
    if (bytes.subarray(0, 4096).includes(0)) fail('nas.err.binary');
    text = new TextDecoder('utf-8').decode(bytes);
  }
  const ids = [], xyz = [], at = new Map(), raw = [], props = [], skipped = {};
  let bad = 0, coordSystems = 0;
  const skip = (name) => { const n = String(name).replace(/[^A-Z0-9_=]/g, '?').slice(0, 8) || '?'; skipped[n] = (skipped[n] || 0) + 1; };
  cards(text, ({ name, fields: f }) => {
    if (name === 'GRID') {
      const id = integer(f[0]), x = number(f[2]), y = number(f[3]), z = number(f[4]);
      if (!(id > 0) || at.has(id) || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) { bad++; return; }
      if (integer(f[1]) > 0) coordSystems++;
      if (ids.length >= MAX_NODES) fail('nas.err.too_many', { max: MAX_NODES });
      at.set(id, ids.length); ids.push(id); xyz.push(x, y, z);
    } else if (Object.hasOwn(ELEMENTS, name)) {
      if (raw.length >= MAX_ELEMENTS) fail('nas.err.too_many', { max: MAX_ELEMENTS });
      raw.push({ type: name, f });
    } else if (name === 'PSHELL' || name === 'PSOLID') {
      const pid = integer(f[0]);
      if (pid > 0) props.push({ card: name, pid, mid: integer(f[1]) || null, t: name === 'PSHELL' && String(f[2] ?? '').trim() ? number(f[2]) : null });
      else bad++;
    } else skip(name);
  });
  // elements after every GRID is known (a file may list them first)
  const elements = [], seen = new Set();
  const counts = { nodes: ids.length };
  for (const { type, f } of raw) {
    const K = ELEMENTS[type], eid = integer(f[0]);
    const pid = String(f[1] ?? '').trim() ? integer(f[1]) : eid;   // a blank PID means the element's own id
    const full = K.sizes[K.sizes.length - 1];
    let g = [];
    for (let k = 0; k < full; k++) g.push(String(f[2 + k] ?? '').trim());
    // midside nodes: all of them, or the element is read by its corners; on a shell card the fields after the grids are not grids
    if (K.sizes.length > 1 && g.slice(K.corners).some((s) => !(integer(s) > 0))) g = g.slice(0, K.corners);
    const idx = g.map((s) => at.get(integer(s)));
    if (!(eid > 0) || !(pid > 0) || seen.has(eid) || idx.some((v) => v === undefined) || new Set(idx).size !== idx.length) { bad++; continue; }
    seen.add(eid);
    elements.push({ type, eid, pid, g: idx });
    counts[type] = (counts[type] || 0) + 1;
  }
  if (!ids.length) fail('nas.err.no_grid');
  if (!elements.length) fail('nas.err.no_elements');
  return { nodes: { ids, xyz: Float64Array.from(xyz) }, elements, props, counts, skipped, bad, coordSystems };
}

// ---- writer -----------------------------------------------------------------------------------------------------------

/** A real with a decimal point in at most `width` characters, as exact as the width allows ("1.5-3" style when that is shorter). */
export function real(v, width = 16) {
  if (!Number.isFinite(v)) fail('nas.err.not_finite');
  if (v === 0) return '0.';
  const tidy = (s) => {
    let [m, e] = s.split('e');
    if (m.includes('.')) m = m.replace(/0+$/, ''); else m += '.';
    m = m.replace(/^(-?)0\./, '$1.');
    return e === undefined ? m : m + (e[0] === '-' ? '-' : '+') + e.replace(/^[+-]/, '');
  };
  let best = null, err = Infinity;
  for (let p = 17; p >= 1; p--) {
    for (const s of [tidy(String(Number(v.toPrecision(p)))), tidy(v.toExponential(p - 1))]) {
      if (s.length > width) continue;
      const d = Math.abs(number(s) - v);
      if (d < err || (d === err && s.length < best.length)) { best = s; err = d; }
    }
    if (err === 0) break;
  }
  return best;
}

const TYPE_OF = (type, n) => {
  if (type && ELEMENTS[type]) return type;
  fail('nas.err.element', { n });
};

export function writeBdf({ xyz, ids = null, elements, props = [], materials = [], comments = [] }, { format = 'large' } = {}) {
  const nn = xyz.length / 3, idOf = (i) => (ids ? ids[i] : i + 1);
  const L = [];
  for (const c of comments) L.push('$ ' + String(c).replace(/[^\x20-\x7e]/g, '?').slice(0, 70));
  L.push('BEGIN BULK');
  const card = (name, fields) => {
    if (format === 'free') {
      for (let i = 0; i < fields.length || i === 0; i += 8) L.push((i ? '+' : name) + ',' + fields.slice(i, i + 8).join(','));
      return;
    }
    for (let i = 0; i < fields.length || i === 0; i += 8) L.push(((i ? '' : name).padEnd(8) + fields.slice(i, i + 8).map((x) => String(x).padEnd(8)).join('')).trimEnd());
  };
  for (let i = 0; i < nn; i++) {
    const p = [xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]];
    if (format === 'large') {
      const s = p.map((v) => real(v, 16));
      L.push('GRID*   ' + String(idOf(i)).padEnd(16) + ''.padEnd(16) + s[0].padEnd(16) + s[1]);
      L.push('*       ' + s[2]);
    } else card('GRID', [idOf(i), '', ...p.map((v) => real(v, 8))]);
  }
  elements.forEach((e, k) => {
    const type = TYPE_OF(e.type, e.g.length);
    if (!ELEMENTS[type].sizes.includes(e.g.length)) fail('nas.err.element', { n: e.g.length });
    card(type, [e.eid || k + 1, e.pid || 1, ...Array.from(e.g, idOf)]);
  });
  for (const p of props) card(p.card, p.card === 'PSHELL' ? [p.pid, p.mid || 1, real(p.t > 0 ? p.t : 1, 8), p.mid || 1] : [p.pid, p.mid || 1]);
  for (const m of materials) card('MAT1', [m.mid, real(m.E, 8), '', real(m.nu, 8), m.rho > 0 ? real(m.rho, 8) : '']);
  L.push('ENDDATA');
  return L.join('\n') + '\n';
}

// ---- faces to show ----------------------------------------------------------------------------------------------------

// outward faces of a solid's corners, and the midside node (element position) of each face edge
const FACES = {
  CTETRA: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  CPENTA: [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]],
  CHEXA: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
};
const EDGES = {
  CTETRA: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]],
  CPENTA: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 4], [2, 5], [3, 4], [4, 5], [5, 3]],
  CHEXA: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7], [4, 5], [5, 6], [6, 7], [7, 4]],
  CTRIA6: [[0, 1], [1, 2], [2, 0]],
  CQUAD8: [[0, 1], [1, 2], [2, 3], [3, 0]],
};

/** Signed volume (×6) of a solid from its outward corner faces: negative = the element is numbered inside out. */
function volume6(faces, X, g) {
  let v = 0;
  const o = 3 * g[0];
  const p = (i) => [X[3 * g[i]] - X[o], X[3 * g[i] + 1] - X[o + 1], X[3 * g[i] + 2] - X[o + 2]];
  for (const f of faces) {
    const a = p(f[0]);
    for (let k = 1; k + 1 < f.length; k++) {
      const b = p(f[k]), c = p(f[k + 1]);
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
  }
  return v;
}

/** One corner face (element positions) as the faces to draw (node indices): split through its midside nodes when it has them. */
function drawFace(e, f) {
  const g = e.g, K = ELEMENTS[e.type];
  if (g.length === K.corners) return [f.map((i) => g[i])];
  const edges = EDGES[e.type];
  const mid = f.map((a, k) => { const b = f[(k + 1) % f.length]; const j = edges.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a)); return g[K.corners + j]; });
  const c = f.map((i) => g[i]), n = f.length;
  const out = c.map((v, k) => [v, mid[k], mid[(k + n - 1) % n]]);
  if (n === 3) out.push([mid[0], mid[1], mid[2]]);
  else out.push([mid[0], mid[1], mid[2]], [mid[0], mid[2], mid[3]]);
  return out;
}

export function surfaceGroups(model, { separate = SEPARATE } = {}) {
  const X = model.nodes.xyz, groups = [], byPid = new Map();
  const solids = model.elements.filter((e) => ELEMENTS[e.type].solid);
  const each = solids.length <= separate;
  const groupOf = (e, solid) => {
    const key = (solid ? 's' : 'f') + e.pid;
    let gr = byPid.get(key);
    if (!gr) { gr = { pid: e.pid, solid, type: e.type, eid: null, faces: [] }; byPid.set(key, gr); groups.push(gr); }
    return gr;
  };
  const skin = new Map();   // corner key → [element, face] | null once a second element shares it
  for (const e of model.elements) {
    if (!ELEMENTS[e.type].solid) {
      const gr = groupOf(e, false);
      for (const f of drawFace(e, ELEMENTS[e.type].corners === 3 ? [0, 1, 2] : [0, 1, 2, 3])) gr.faces.push(f);
      continue;
    }
    let faces = FACES[e.type];
    if (volume6(faces, X, e.g) < 0) faces = faces.map((f) => f.slice().reverse());
    if (each) {
      const gr = { pid: e.pid, solid: true, type: e.type, eid: e.eid, faces: [] };
      for (const f of faces) for (const d of drawFace(e, f)) gr.faces.push(d);
      groups.push(gr);
      continue;
    }
    for (const f of faces) {
      const key = e.pid + ':' + f.map((i) => e.g[i]).sort((a, b) => a - b).join(',');   // per property, so each part stays closed
      skin.set(key, skin.has(key) ? null : [e, f]);
    }
  }
  for (const v of skin.values()) if (v) { const gr = groupOf(v[0], true); for (const d of drawFace(v[0], v[1])) gr.faces.push(d); }
  return groups;
}
