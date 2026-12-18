/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-step is a standalone library; it returns codes and the file's own words (the app words them). */
/**
 * pmi.js — the product and manufacturing information a STEP AP242 file stores, read from the published long-form EXPRESS
 * schema (ISO 10303-47 shape variation tolerances, -46 presentation, -101 datums) and public test files: no other reader's code.
 *
 *   readStepPmi(bytes) → {
 *     datums:     [{ letter, faces: [faceId] }],
 *     tolerances: [{ name, char, tol (mm), dia, mod: ''|'M'|'L', datums: [{ letter, mod }], faces }],
 *     dims:       [{ name, type: 'diameter'|'radius'|'distance'|'angle'|'size', value (mm or degrees), plus?, minus?, upper?, lower?, fit?, faces, faces2? }],
 *     drawn:      [{ name, meaning: boolean (tied to one of the items above), strokes: [[x, y, z, …] (mm)] }],
 *     unread:     [{ kind, n }],   // entity kinds seen and not turned into anything
 *     cut:        boolean          // the drawn callouts were cut at MAX_POINTS
 *   }
 *   `faces` / faceId: the STEP instance numbers of the faces (readStep's solids[].faceIds).
 * Untrusted input: every reference is checked, recursion and sizes are capped; a record that does not resolve is left out.
 */
import { records, scanStep, MAX_BYTES, MAX_ENTITIES } from './read.js';

export const MAX_ITEMS = 2000;
export const MAX_POINTS = 60000;

export const CHAR_OF = {
  STRAIGHTNESS_TOLERANCE: 'straightness', FLATNESS_TOLERANCE: 'flatness', ROUNDNESS_TOLERANCE: 'circularity', CYLINDRICITY_TOLERANCE: 'cylindricity',
  LINE_PROFILE_TOLERANCE: 'profileLine', SURFACE_PROFILE_TOLERANCE: 'profileSurface', PERPENDICULARITY_TOLERANCE: 'perpendicularity',
  ANGULARITY_TOLERANCE: 'angularity', PARALLELISM_TOLERANCE: 'parallelism', POSITION_TOLERANCE: 'position', CONCENTRICITY_TOLERANCE: 'concentricity',
  COAXIALITY_TOLERANCE: 'concentricity', SYMMETRY_TOLERANCE: 'symmetry', CIRCULAR_RUNOUT_TOLERANCE: 'circularRunout', TOTAL_RUNOUT_TOLERANCE: 'totalRunout',
};
const SI = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 100, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12 };
const clean = (s, n = 60) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const fix = (v) => +v.toFixed(6);
const empty = () => ({ datums: [], tolerances: [], dims: [], drawn: [], unread: [], cut: false });

export function readStepPmi(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const out = empty();
  if (bytes.length > MAX_BYTES) return out;
  let ix;
  try { ix = scanStep(bytes); } catch { return out; }
  if (ix.count > MAX_ENTITIES) return out;
  const R = records(bytes, ix), { get, ref, part, num } = R;
  const list = (x) => (Array.isArray(x) ? x : []);
  const refs = (x) => list(x).map(ref).filter((v) => v !== null);
  const typesOf = (e) => (e ? (e.parts ? e.parts.map((p) => p.type) : [e.type]) : []);
  const unread = new Map();
  const skip = (kind) => unread.set(kind, (unread.get(kind) || 0) + 1);

  // ---- units: a measure's unit as millimeters or degrees
  const unit = (id, depth = 0) => {
    const e = get(id);
    if (!e || depth > 4) return null;
    const si = part(e, 'SI_UNIT');
    if (si) {
      const [prefix, name] = si.params.slice(-2);
      const f = prefix && prefix.enum ? SI[prefix.enum] ?? 1 : 1;
      return name?.enum === 'METRE' ? { k: 'mm', f: f * 1000 } : name?.enum === 'RADIAN' ? { k: 'deg', f: f * 180 / Math.PI } : null;
    }
    const cb = part(e, 'CONVERSION_BASED_UNIT');
    if (!cb) return null;
    const m = get(ref(cb.params.at(-1)));
    const p = m && (m.parts ? part(m, 'MEASURE_WITH_UNIT')?.params : m.params);
    const base = p && unit(ref(p[1]), depth + 1), v = p && num(p[0]);
    return base && Number.isFinite(v) ? { k: base.k, f: base.f * v } : null;
  };
  /** A measure entity → { v (mm or degrees), label } or null. */
  const measure = (id) => {
    const e = get(id);
    if (!e) return null;
    let p, label = '';
    if (e.parts) {
      p = part(e, 'MEASURE_WITH_UNIT')?.params || part(e, 'LENGTH_MEASURE_WITH_UNIT')?.params;
      label = clean(part(e, 'REPRESENTATION_ITEM')?.params?.[0]);
    } else if (e.type === 'MEASURE_REPRESENTATION_ITEM') { p = e.params.slice(1); label = clean(e.params[0]); } else p = e.params;
    if (!p || p.length < 2) return null;
    const v = num(p[0]), u = unit(ref(p[1]));
    return Number.isFinite(v) && u ? { v: v * u.f, label, unit: u.k } : null;
  };

  // ---- one pass: what there is
  const uses = [], sar = [], derive = [], tolIds = [], dimIds = [], dcr = new Map(), plus = new Map(), zones = [], datumIds = [], callouts = [], links = new Set(), occurrences = [];
  for (let i = 0; i < ix.count; i++) {
    const t = ix.names[ix.types[i]], id = ix.ids[i];
    if (t === '') {
      const e = get(id), ts = typesOf(e);
      if (ts.includes('GEOMETRIC_TOLERANCE')) tolIds.push(id);
      continue;
    }
    if (CHAR_OF[t]) tolIds.push(id);
    else if (t === 'GEOMETRIC_ITEM_SPECIFIC_USAGE' || t === 'ITEM_IDENTIFIED_REPRESENTATION_USAGE') uses.push(id);
    else if (t === 'SHAPE_ASPECT_RELATIONSHIP') sar.push(id);
    else if (t === 'SHAPE_ASPECT_DERIVING_RELATIONSHIP') derive.push(id);
    else if (t === 'DIMENSIONAL_SIZE' || t === 'DIMENSIONAL_SIZE_WITH_PATH' || t === 'DIMENSIONAL_LOCATION' || t === 'DIMENSIONAL_LOCATION_WITH_PATH' || t === 'ANGULAR_LOCATION' || t === 'ANGULAR_SIZE') dimIds.push(id);
    else if (t === 'DIMENSIONAL_CHARACTERISTIC_REPRESENTATION') { const p = get(id)?.params; if (p) dcr.set(ref(p[0]), ref(p[1])); }
    else if (t === 'PLUS_MINUS_TOLERANCE') { const p = get(id)?.params; if (p) plus.set(ref(p[1]), ref(p[0])); }
    else if (t === 'TOLERANCE_ZONE') zones.push(id);
    else if (t === 'DATUM') datumIds.push(id);
    else if (t === 'DRAUGHTING_CALLOUT') callouts.push(id);
    else if (t === 'DRAUGHTING_MODEL_ITEM_ASSOCIATION') { const p = get(id)?.params; if (p) links.add(id); }
    else if (t === 'TESSELLATED_ANNOTATION_OCCURRENCE' || t === 'ANNOTATION_CURVE_OCCURRENCE' || t === 'ANNOTATION_OCCURRENCE') occurrences.push(id);
  }

  // ---- shape aspect → faces
  const push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const facesAt = new Map(), members = new Map(), featureOf = new Map();
  for (const id of uses) {
    const p = get(id)?.params;
    if (!p) continue;
    const item = p[4], ids = Array.isArray(item) ? refs(item) : ref(item) !== null ? [ref(item)] : refs(Array.isArray(item?.value) ? item.value : item?.params?.[0]);   // (a list may be wrapped as SET_ / LIST_REPRESENTATION_ITEM)
    for (const f of ids) if (f !== null && /FACE/.test(get(f)?.type || '')) push(facesAt, ref(p[2]), f);
  }
  for (const id of [...sar, ...derive]) {
    const p = get(id)?.params;
    if (!p) continue;
    const a = ref(p[2]), b = ref(p[3]);
    push(members, a, b);
    push(featureOf, b, a);
  }
  const faces = (aspect, depth = 0, seen = new Set()) => {
    if (aspect === null || depth > 6 || seen.has(aspect) || seen.size > 500) return [];
    seen.add(aspect);
    const own = facesAt.get(aspect) || [];
    if (own.length) return own;
    return [...new Set((members.get(aspect) || []).flatMap((m) => faces(m, depth + 1, seen)))];
  };

  // ---- datums
  const letterOf = (id) => { const e = get(id); return e && e.type === 'DATUM' ? clean(e.params[4], 3).toUpperCase() : ''; };
  for (const id of datumIds.slice(0, MAX_ITEMS)) {
    const letter = letterOf(id);
    if (!letter) continue;
    const on = [...new Set((featureOf.get(id) || []).flatMap((a) => faces(a)))];
    out.datums.push({ letter, faces: on.length ? on : faces(id), id });
  }
  const modOf = (mods) => {
    const all = list(mods).map((m) => m?.enum || m?.value?.enum || '').join(' ');
    return /MAXIMUM_MATERIAL/.test(all) ? 'M' : /LEAST_MATERIAL/.test(all) ? 'L' : '';
  };
  /** A datum system (or a datum reference) → [{ letter, mod }] in precedence order. */
  const datumRefs = (ids) => {
    const got = [];
    const baseLetters = (b) => {
      if (Array.isArray(b)) return b.map((x) => baseLetters(x)).flat();
      const id = ref(b) ?? ref(b?.params?.[0]), e = get(id);
      if (!e) return Array.isArray(b?.params?.[0]) ? baseLetters(b.params[0]) : [];
      if (e.type === 'DATUM') return [letterOf(id)];
      if (e.type === 'DATUM_REFERENCE_ELEMENT') return baseLetters(e.params[4]);
      return [];
    };
    const ordered = [];
    for (const id of ids) {
      const e = get(id);
      if (!e) continue;
      if (e.type === 'DATUM_SYSTEM') for (const c of refs(e.params[4])) ordered.push(get(c));
      else if (e.type === 'DATUM_REFERENCE') ordered.push({ type: 'DATUM_REFERENCE', params: e.params, precedence: num(e.params[0]) });
      else ordered.push(e);
    }
    ordered.sort((a, b) => (a?.precedence || 0) - (b?.precedence || 0));
    for (const c of ordered) {
      if (!c) continue;
      if (c.type === 'DATUM_REFERENCE') got.push({ letter: letterOf(ref(c.params[1])), mod: '' });
      else if (c.type === 'DATUM_REFERENCE_COMPARTMENT') { const l = baseLetters(c.params[4]).filter(Boolean); if (l.length) got.push({ letter: l.join('-'), mod: modOf(c.params[5]) }); }
    }
    return got.filter((d) => d.letter).slice(0, 3);
  };

  // ---- geometric tolerances
  const zoneForm = new Map();
  for (const id of zones) {
    const p = get(id)?.params;
    if (!p) continue;
    const form = clean(get(ref(p.at(-1)))?.params?.[0]).toLowerCase();
    for (const t of refs(p.at(-2))) zoneForm.set(t, form);
  }
  const meaning = new Set();   // entities that became an item
  for (const id of tolIds.slice(0, MAX_ITEMS)) {
    const e = get(id);
    if (!e) continue;
    let base, kind, datumIdsOf = [], mods = [];
    if (e.parts) {
      base = part(e, 'GEOMETRIC_TOLERANCE')?.params;
      kind = typesOf(e).find((x) => CHAR_OF[x]);
      datumIdsOf = refs(part(e, 'GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE')?.params?.[0]);
      mods = [...list(part(e, 'GEOMETRIC_TOLERANCE_WITH_MODIFIERS')?.params?.[0]), ...list(part(e, 'MODIFIED_GEOMETRIC_TOLERANCE')?.params)];
    } else { base = e.params; kind = e.type; datumIdsOf = refs(e.params[4]); if (e.params[4]?.enum) mods = [e.params[4]]; }
    const m = base && measure(ref(base[2]));
    if (!kind || !base || !m || !(m.v > 0)) { skip('tolerance'); continue; }
    const form = zoneForm.get(id) || '';
    meaning.add(id); meaning.add(ref(base[3]));
    out.tolerances.push({ name: clean(base[0]), char: CHAR_OF[kind], tol: fix(m.v), dia: /cylindrical|diametrical/.test(form), mod: modOf(mods), datums: datumRefs(datumIdsOf), faces: faces(ref(base[3])) });
  }

  // ---- dimensions
  for (const id of dimIds.slice(0, MAX_ITEMS)) {
    const e = get(id);
    if (!e) continue;
    const size = /SIZE/.test(e.type), angular = /ANGULAR/.test(e.type);
    const label = clean(size ? e.params[1] : e.params[0]).toLowerCase();
    const rep = get(dcr.get(id));
    const d = { name: label, type: angular ? 'angle' : !size ? 'distance' : /diameter/.test(label) ? 'diameter' : /radius/.test(label) ? 'radius' : 'size' };
    for (const x of refs(rep?.params?.[1])) {
      const m = measure(x);
      if (!m) continue;
      if (/upper/.test(m.label)) d.upper = fix(m.v); else if (/lower/.test(m.label)) d.lower = fix(m.v); else if (d.value === undefined) d.value = fix(m.v);
    }
    const range = get(plus.get(id));
    if (range?.type === 'TOLERANCE_VALUE') {
      const lo = measure(ref(range.params[0])), hi = measure(ref(range.params[1]));
      if (lo && hi) { d.plus = fix(hi.v); d.minus = fix(lo.v); delete d.upper; delete d.lower; }
    } else if (range?.type === 'LIMITS_AND_FITS') d.fit = clean(range.params[0], 6) + clean(range.params[2], 6);
    if (d.value === undefined && d.upper !== undefined && d.lower !== undefined) d.value = fix((d.upper + d.lower) / 2);
    if (d.value === undefined) { skip('dimension'); continue; }
    if (size) d.faces = faces(ref(e.params[0]));
    else { d.faces = faces(ref(e.params[2])); d.faces2 = faces(ref(e.params[3])); }
    meaning.add(id); if (size) meaning.add(ref(e.params[0])); else { meaning.add(ref(e.params[2])); meaning.add(ref(e.params[3])); }
    out.dims.push(d);
  }
  for (const d of out.datums) { meaning.add(d.id); for (const a of featureOf.get(d.id) || []) meaning.add(a); delete d.id; }

  // ---- presentation: the drawn form of the callouts (polylines)
  let points = 0;
  const unitMm = lengthUnit();
  function lengthUnit() {
    for (let i = 0; i < ix.count; i++) {
      if (ix.names[ix.types[i]] !== '') continue;
      const g = part(get(ix.ids[i]), 'GLOBAL_UNIT_ASSIGNED_CONTEXT');
      if (!g) continue;
      for (const u of refs(g.params[0])) { const r = unit(u); if (r && r.k === 'mm') return r.f; }
      break;
    }
    return 1;
  }
  const xyz = (c) => (Array.isArray(c) && c.length >= 3 && c.every(Number.isFinite) ? c : null);
  const room = (n) => { if (points + n > MAX_POINTS) { out.cut = true; return false; } points += n; return true; };
  const placement = (id) => {
    const e = get(id);
    if (e?.type !== 'AXIS2_PLACEMENT_3D') return null;
    const v = (x, or) => { const c = get(ref(x))?.params?.[1]; return Array.isArray(c) ? c : or; };
    const n3 = (a) => { const l = Math.hypot(...a) || 1; return a.map((q) => q / l); };
    const o = v(e.params[1], [0, 0, 0]).map((q) => q * unitMm), z = n3(v(e.params[2], [0, 0, 1])), a = v(e.params[3], [1, 0, 0]);
    const k = a[0] * z[0] + a[1] * z[1] + a[2] * z[2], x = n3([a[0] - k * z[0], a[1] - k * z[1], a[2] - k * z[2]]);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return (p) => [0, 1, 2].map((i) => o[i] + x[i] * p[0] + y[i] * p[1] + z[i] * p[2]);
  };
  const strokesOf = (id, strokes, depth = 0, move = null) => {
    const e = get(id);
    if (!e || depth > 6) return;
    const set = part(e, 'TESSELLATED_GEOMETRIC_SET');
    const at = part(e, 'REPOSITIONED_TESSELLATED_ITEM');
    if (at) move = placement(ref(at.params.at(-1))) || move;
    if (set) { for (const c of refs(set.params.at(-1))) strokesOf(c, strokes, depth + 1, move); return; }
    if (e.type === 'GEOMETRIC_CURVE_SET' || e.type === 'GEOMETRIC_SET') { for (const c of refs(e.params[1])) strokesOf(c, strokes, depth + 1, move); return; }
    const curve = part(e, 'TESSELLATED_CURVE_SET');
    if (curve) {
      const p = curve.params.slice(-2), cl = get(ref(p[0]));
      const coords = list(cl?.params?.at(-1));
      for (const strip of list(p[1])) {
        const pts = list(strip).map((i) => xyz(coords[i - 1])).filter(Boolean);
        if (pts.length < 2 || !room(pts.length)) continue;
        strokes.push(pts.map((q) => { const s = q.map((v) => v * unitMm); return (move ? move(s) : s).map((v) => +v.toFixed(3)); }).flat());
      }
      return;
    }
    if (e.type === 'POLYLINE') {
      const pts = refs(e.params[1]).map((q) => xyz(get(q)?.params?.[1])).filter(Boolean);
      if (pts.length < 2 || !room(pts.length)) return;
      strokes.push(pts.map((q) => q.map((v) => +(v * unitMm).toFixed(3))).flat());
    }
  };
  const tied = new Set();   // callouts (and occurrences) that show an item read above
  for (const id of links) { const p = get(id).params; if (meaning.has(ref(p[2]))) for (const x of Array.isArray(p[4]) ? refs(p[4]) : [ref(p[4])]) tied.add(x); }
  const drawnIds = new Set();
  const draw = (name, ids, isTied) => {
    if (out.drawn.length >= MAX_ITEMS) return;
    const strokes = [];
    for (const o of ids) {
      const e = get(o);
      if (!e) continue;
      drawnIds.add(o);
      const item = e.parts ? ref(part(e, 'STYLED_ITEM')?.params?.[1]) : ref(e.params[2]);
      if (item !== null) strokesOf(item, strokes);
    }
    if (strokes.length) out.drawn.push({ name: clean(name), meaning: isTied, strokes });
    else skip('callout');
  };
  for (const id of callouts) { const p = get(id)?.params; if (p) { const c = refs(p[1]); draw(p[0] || get(c[0])?.params?.[0], c, tied.has(id) || c.some((x) => tied.has(x))); } }
  for (const id of occurrences) if (!drawnIds.has(id)) draw(get(id)?.params?.[0], [id], tied.has(id));
  out.unread = [...unread].map(([kind, n]) => ({ kind, n }));
  return out;
}

/** Is there anything in it? */
export const hasPmi = (p) => !!p && (p.datums.length + p.tolerances.length + p.dims.length + p.drawn.length > 0);
