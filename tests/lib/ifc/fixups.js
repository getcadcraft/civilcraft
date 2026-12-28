/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; results are codes with parameters, an app words them. */
/**
 * fixups.js — IFC fix-ups: ready changes run on an IFC file that give back a NEW file. DOM-free.
 *
 * A fix-up works on the file's entities as lines: every line it does not need to change is copied byte for byte, so a
 * file is not degraded by a round trip through a model. What it removes, it removes whole; what it changes, it writes anew
 * (numbers keep their REAL/INTEGER kind from the schema).
 *
 *   FIXUPS                                  [{ id, inputs: [{ name, kind: number|text|choice|filter, choices?, optional?, def? }], multi? }]
 *   plan(id, files, inputs, opts)           → { ok, refused: null | { code, ...p }, counts, examples: [{ code, ...p }], lines: [{ code, ...p }] }
 *   run(id, files, inputs, opts)            → { ok, refused, plan, files: [{ name, bytes }], report: { lines: [{ code, ...p }] } }
 *   files = [{ name, bytes: Uint8Array }]   (single-file fix-ups read files[0]; merge reads all)
 *   opts  = { progress(fraction), cancelled() → bool }   cancelled → run throws { code: 'cancelled' }
 *   runSet(set, files, opts)                set = { name, steps: [{ id, inputs }] } → the steps in order; each step's first output feeds the next
 *   parseSet(text) / setToJson(set)         the small JSON file of a saved set
 *
 * Messages are codes (`fixup.moved`, …) with plain parameters; refusals are `refused.code`. Never English text.
 */
import { IfcFile } from './model.js';
import { formatValue, formatString, DERIVED } from './step.js';
import { upgradeToIfc43 } from './upgrade.js';
import { GeoCtx } from './geo-ctx.js';
import { PLACES_PSET, parseRecords, findRecord, hashOf, compose, invert } from './places.js';

// ---------------------------------------------------------------------------------------------------------------- the file as lines

const FOOT = 'ENDSEC;\nEND-ISO-10303-21;\n';
const latin1 = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
const decode1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
const refuse = (code, p = {}) => ({ ok: false, refused: { code, ...p }, counts: {}, examples: [], lines: [] });
const cancelled = () => Object.assign(new Error('cancelled'), { code: 'cancelled' });

export class Doc {
  constructor(bytes, name = '') {
    this.name = name;
    this.m = IfcFile.open(bytes);
    this.bytes = this.m.bytes;
    this.ix = this.m.ix;
    this.schema = this.m.schema;
    this.schemaName = this.m.fileSchema || this.m.schemaName;
    this.order = Array.from(this.ix.ids);
    this.removed = new Set();
    this.edits = new Map();   // id → { type, params } (a line written anew, new or replacing)
    this.addIds = [];
    this.text = new Map();    // id → a whole line as text (patched bytes)
    this.nextId = this.ix.maxId + 1;
    this._types = null;
  }
  has(id) { return !this.removed.has(id) && (this.edits.has(id) || this.m.rec(id) >= 0); }
  type(id) { const e = this.edits.get(id); return e ? e.type : this.m.type(id); }
  params(id) {
    const e = this.edits.get(id);
    if (e) return e.params;
    const t = this.m.type(id);
    if (t === '' || t === null) { try { return (this.m.complex(id) || []).flatMap((p) => p.params); } catch (x) { return []; } }
    return this.m.params(id) || [];
  }
  ids() { return this.order.filter((i) => !this.removed.has(i)).concat(this.addIds.filter((i) => !this.removed.has(i))); }
  ofType(up) {   // every live id of the entity and its subtypes
    if (!this._types) {
      this._types = new Map();
      for (const id of this.ids()) { const t = this.type(id); if (!this._types.has(t)) this._types.set(t, []); this._types.get(t).push(id); }
    }
    const out = [];
    for (const t of this.schema.subtypes(up)) for (const id of this._types.get(t) || []) if (this.has(id)) out.push(id);
    return out;
  }
  is(id, up) { return this.schema.isA(this.type(id), up); }
  invalidate() { this._types = null; }
  attr(id, name) {
    const e = this.schema.entity(this.type(id));
    const k = e ? e.index.get(name) : undefined;
    return k === undefined ? undefined : this.params(id)[k];
  }
  set(id, params, type) { this.edits.set(id, { type: type || this.type(id), params }); this.text.delete(id); this.invalidate(); }
  add(type, byName) {
    const e = this.schema.entity(type);
    const params = new Array(e ? e.attrs.length : 0).fill(null);
    if (e) for (const [k, v] of Object.entries(byName)) { const i = e.index.get(k); if (i !== undefined) params[i] = v; }
    const id = this.nextId++;
    this.edits.set(id, { type, params }); this.addIds.push(id); this.invalidate();
    return id;
  }
  addRaw(type, params) { const id = this.nextId++; this.edits.set(id, { type, params }); this.addIds.push(id); this.invalidate(); return id; }
  remove(id) { this.removed.add(id); this.invalidate(); }
  /** The line as its original bytes (latin1 text), from "#id=" to ";". */
  rawText(id) {
    const i = this.m.rec(id);
    let s = this.ix.starts[i] - 1;
    while (s > 0 && this.bytes[s] !== 35) s--;
    return decode1(this.bytes.subarray(s, this.ix.ends[i] + 1));
  }
  line(id) {
    if (this.text.has(id)) return this.text.get(id);
    const e = this.edits.get(id);
    if (!e) return this.rawText(id);
    const ent = this.schema.entity(e.type);
    const real = (p) => { if (!ent) return false; const a = ent.attrs[+p.split('/')[1]]; return !!a && (a.t.base === 'r' || a.t.base === 'n' || this.schema.isRealType(a.t.tname)); };
    return '#' + id + '=' + e.type + formatValue(e.params, real, (n) => this.schema.isRealType(n)) + ';';
  }
  /** Ids a line points at (every {ref}, nested). */
  refs(id) { const out = []; collect(this.params(id), out); return out; }
  /** id → number of live lines pointing at it. */
  inbound() {
    const c = new Map();
    for (const id of this.ids()) for (const r of this.refs(id)) c.set(r, (c.get(r) || 0) + 1);
    return c;
  }
  headerText() {
    const head = !this.order.length ? decode1(this.bytes) : decode1(this.bytes.subarray(0, this.ix.starts[0] - this.rawLead(this.order[0])));
    return head.replace(/^\/\* CadCraft-Checksum: sha256 [0-9a-f]{64} \*\/\r?\n/m, '');   // MW.1726: the old file's checksum is not this file's
  }
  rawLead(id) { const i = this.m.rec(id); let s = this.ix.starts[i] - 1; while (s > 0 && this.bytes[s] !== 35) s--; return this.ix.starts[i] - s; }
  /** The new file: header, every live line, footer. `header` replaces the header text. */
  save(opts = {}) {
    const parts = [latin1(opts.header ?? this.headerText())];
    const ids = this.ids();
    for (let k = 0; k < ids.length; k++) {
      parts.push(latin1(this.line(ids[k]) + '\n'));
      if ((k & 4095) === 0) { opts.progress?.(k / ids.length); if (opts.cancelled?.()) throw cancelled(); }
    }
    parts.push(latin1(FOOT));
    let n = 0; for (const p of parts) n += p.length;
    const out = new Uint8Array(n); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
}
function collect(v, out) {
  if (v === null || v === undefined || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) collect(x, out); return; }
  if ('ref' in v) out.push(v.ref); else if ('typed' in v) collect(v.value, out);
}
const R = (id) => ({ ref: id });
const refList = (v) => (Array.isArray(v) ? v.filter((x) => x && x.ref !== undefined).map((x) => x.ref) : v && v.ref !== undefined ? [v.ref] : []);
const bump = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const obj = (m) => Object.fromEntries([...m].sort());
const glob = (pat) => {
  const p = String(pat).trim();
  if (p.startsWith('/') && p.lastIndexOf('/') > 0) { try { return new RegExp(p.slice(1, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1) || 'i'); } catch (e) { /* fall to glob */ } }
  return new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
};
const classOf = (doc, id) => doc.schema.pretty(doc.type(id)) || doc.type(id);
const tick = (opts, i, n) => { if ((i & 1023) === 0) { opts.progress?.(n ? i / n : 1); if (opts.cancelled?.()) throw cancelled(); } };

/** Delete the lines in `seed` and every line only they pointed at (nothing else points at it). */
function dropWithOrphans(doc, seed) {
  const inb = doc.inbound();
  const q = [...seed], gone = new Set(seed);
  for (const s of seed) doc.remove(s);
  while (q.length) {
    const id = q.pop();
    for (const r of doc.refs(id)) {
      const n = (inb.get(r) || 0) - 1;
      inb.set(r, n);
      if (n <= 0 && doc.has(r) && !gone.has(r) && !keepAlways(doc, r)) { gone.add(r); doc.remove(r); q.push(r); }
    }
  }
  return gone;
}
// a line the file needs even when nothing points at it
const keepAlways = (doc, id) => doc.is(id, 'IFCROOT') || doc.is(id, 'IFCREPRESENTATIONCONTEXT') || doc.type(id) === 'IFCUNITASSIGNMENT';

const spatialOf = (doc, id) => doc.is(id, 'IFCSPATIALELEMENT') || doc.is(id, 'IFCSPATIALSTRUCTUREELEMENT') || doc.is(id, 'IFCPROJECT');
const isElement = (doc, id) => doc.is(id, 'IFCELEMENT');
const storeyList = (doc) => doc.ofType('IFCBUILDINGSTOREY');
const nameOf = (doc, id) => { const n = doc.attr(id, 'Name'); return typeof n === 'string' ? n : ''; };
const elevOf = (doc, id) => { const e = doc.attr(id, 'Elevation'); return typeof e === 'number' ? e : 0; };
const countsByClass = (doc, ids) => { const m = new Map(); for (const id of ids) bump(m, classOf(doc, id)); return obj(m); };
const elementCount = (doc) => doc.ofType('IFCELEMENT').length;
const sample = (arr, n = 5) => arr.slice(0, n);

// ---------------------------------------------------------------------------------------------------------------- units

const PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 0.001, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18 };
const UNITS = { mm: ['MILLI', 0.001], cm: ['CENTI', 0.01], m: [null, 1], in: ['INCH', 0.0254], ft: ['FOOT', 0.3048] };
const UNIT_NAMES = { INCH: 0.0254, FOOT: 0.3048, YARD: 0.9144, MILE: 1609.344 };
const enumName = (v) => (v && v.enum !== undefined ? v.enum : null);

/** The file's length unit: { id, scale (metres per unit), key } or null. */
export function lengthUnit(doc) {
  for (const ua of doc.ofType('IFCUNITASSIGNMENT')) {
    for (const u of refList(doc.params(ua)[0])) {
      if (!doc.has(u)) continue;
      const t = doc.type(u), p = doc.params(u);
      if (t === 'IFCSIUNIT' && enumName(p[1]) === 'LENGTHUNIT') {
        const pre = enumName(p[2]);
        const scale = pre ? PREFIX[pre] ?? 1 : 1;
        return { id: u, assignment: ua, scale, key: pre === 'MILLI' ? 'mm' : pre === 'CENTI' ? 'cm' : !pre ? 'm' : null };
      }
      if (t === 'IFCCONVERSIONBASEDUNIT' && enumName(p[1]) === 'LENGTHUNIT') {
        let scale = UNIT_NAMES[String(p[2] || '').toUpperCase()] ?? null;
        const mu = p[3] && p[3].ref ? doc.params(p[3].ref) : null;
        if (mu && mu[0] && typeof (mu[0].value ?? mu[0]) === 'number') {
          const f = mu[0].value ?? mu[0];
          const base = mu[1] && mu[1].ref ? doc.params(mu[1].ref) : null;
          const bs = base && enumName(base[2]) ? PREFIX[enumName(base[2])] ?? 1 : 1;
          scale = f * bs;
        }
        const nm = String(p[2] || '').toUpperCase();
        return { id: u, assignment: ua, scale: scale ?? 1, key: nm === 'INCH' ? 'in' : nm === 'FOOT' ? 'ft' : null };
      }
    }
  }
  return null;
}

const LEN_TYPES = new Set(['IFCLENGTHMEASURE', 'IFCPOSITIVELENGTHMEASURE', 'IFCNONNEGATIVELENGTHMEASURE']);
const NO_SCALE = new Set(['IFCMAPCONVERSION', 'IFCPROJECTEDCRS', 'IFCMAPCONVERSIONSCALED', 'IFCRIGIDOPERATION']);
const rnd = (x) => Number(x.toPrecision(15));
/** Scale every length value of the file by f (coordinates, lengths in properties and quantities, context precision). → number of lines changed. */
export function scaleLengths(doc, f, opts = {}) {
  if (f === 1) return 0;
  let changed = 0;
  const ids = doc.ids();
  const sc = (v, a, whole) => {
    if (typeof v === 'number') return whole || (a && LEN_TYPES.has(a.t.tname)) ? rnd(v * f) : v;
    if (Array.isArray(v)) return v.map((x) => sc(x, a, whole));
    if (v && typeof v === 'object' && 'typed' in v) return LEN_TYPES.has(v.typed) ? { typed: v.typed, value: sc(v.value, null, true) } : v;
    return v;
  };
  for (let k = 0; k < ids.length; k++) {
    tick(opts, k, ids.length);
    const id = ids[k], t = doc.type(id);
    if (!t || NO_SCALE.has(t) || doc.edits.has(id)) { if (!doc.edits.has(id)) continue; }
    const e = doc.schema.entity(t);
    if (!e) continue;
    const p = doc.params(id);
    let next = null;
    const set = (i, v) => { if (!next) next = p.slice(); next[i] = v; };
    for (let i = 0; i < e.attrs.length && i < p.length; i++) {
      const a = e.attrs[i];
      if (e.derived.has(a.name)) continue;
      let v = p[i];
      if (v === null || typeof v !== 'object' && typeof v !== 'number') continue;
      let nv;
      if (t === 'IFCCARTESIANPOINTLIST2D' || t === 'IFCCARTESIANPOINTLIST3D') nv = sc(v, null, true);
      else if (t === 'IFCGEOMETRICREPRESENTATIONCONTEXT' && a.name === 'Precision') nv = sc(v, null, true);
      else if (t === 'IFCPROPERTYSINGLEVALUE' && a.name === 'NominalValue' && p[e.index.get('Unit')]) continue;   // a value with its own unit keeps it
      else nv = sc(v, a, false);
      if (JSON.stringify(nv) !== JSON.stringify(v)) set(i, nv);
    }
    if (next) { doc.set(id, next); changed++; }
  }
  return changed;
}

// ---------------------------------------------------------------------------------------------------------------- 1. move to the origin

const lowMedian = (a) => { const s = a.slice().sort((x, y) => x - y); return s[(s.length - 1) >> 1]; };
const topPlacements = (doc) => doc.ofType('IFCLOCALPLACEMENT').filter((id) => { const r = doc.params(id)[0]; return !r || r.ref === undefined; });
const pointOf = (doc, placement) => {
  const rel = doc.params(placement)[1];
  const ax = rel && rel.ref !== undefined && doc.has(rel.ref) ? rel.ref : null;
  if (!ax) return null;
  const loc = doc.params(ax)[0];
  const pt = loc && loc.ref !== undefined && doc.has(loc.ref) && doc.type(loc.ref) === 'IFCCARTESIANPOINT' ? loc.ref : null;
  return pt ? { ax, pt, xyz: doc.params(pt)[0] } : null;
};

function prepMoveOrigin(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const axes = inp.axes === 'xyz' ? 3 : 2;
  const tops = topPlacements(doc).map((id) => ({ id, ...pointOf(doc, id) })).filter((x) => x.pt && Array.isArray(x.xyz) && x.xyz.every((n) => typeof n === 'number'));
  if (!tops.length) return { doc, plan: refuse('fixup.move.noplacement') };
  const off = [0, 1, 2].map((k) => (k < axes && tops.every((x) => x.xyz.length > k) ? lowMedian(tops.map((x) => x.xyz[k])) : 0));
  const moving = tops.filter((x) => x.xyz.some((n, k) => off[k] !== 0 && k < 3));
  const u = lengthUnit(doc);
  const metres = Math.hypot(...off) * (u ? u.scale : 1);
  const conv = doc.ofType('IFCMAPCONVERSION');
  const plan = { ok: true, refused: null, counts: { placements: moving.length, topPlacements: tops.length, mapConversions: conv.length }, examples: [], lines: [] };
  plan.offset = off.slice();
  if (!moving.length || off.every((n) => n === 0)) { plan.lines.push({ code: 'fixup.move.already' }); plan.counts.placements = 0; return { doc, plan, none: true }; }
  plan.lines.push({ code: 'fixup.move.offset', x: off[0], y: off[1], z: off[2], metres: Math.round(metres * 1000) / 1000 });
  plan.lines.push({ code: 'fixup.move.count', n: moving.length, of: tops.length });
  for (const x of sample(moving, 3)) plan.examples.push({ code: 'fixup.move.example', id: x.id, from: x.xyz.slice(), to: x.xyz.map((n, k) => rnd(n - (off[k] || 0))) });
  const crs = String(inp.crs || '').trim();
  const mapKind = conv.length ? 'update' : (crs && doc.schema.has('IFCMAPCONVERSION') ? 'create' : 'report');
  plan.lines.push({ code: mapKind === 'update' ? 'fixup.move.map.update' : mapKind === 'create' ? 'fixup.move.map.create' : (doc.schema.has('IFCMAPCONVERSION') ? 'fixup.move.map.none' : 'fixup.move.map.schema') });
  const emit = () => {
    const done = new Set();
    let n = 0;
    const inb = doc.inbound();
    for (const x of moving) {
      const sole = (inb.get(x.ax) || 0) === 1 && (inb.get(x.pt) || 0) === 1;
      const moved = x.xyz.map((c, k) => rnd(c - (off[k] || 0)));
      if (sole) { if (!done.has(x.pt)) { doc.set(x.pt, [moved]); done.add(x.pt); } }
      else {
        const np = doc.add('IFCCARTESIANPOINT', { Coordinates: moved });
        const axp = doc.params(x.ax).slice(); axp[0] = R(np);
        const na = doc.addRaw(doc.type(x.ax), axp);
        const lp = doc.params(x.id).slice(); lp[1] = R(na);
        doc.set(x.id, lp);
      }
      n++; tick(opts, n, moving.length);
    }
    const lines = plan.lines.slice();
    if (mapKind === 'update') {
      for (const c of conv) {
        const p = doc.params(c).slice();
        const a = typeof p[5] === 'number' ? p[5] : 1, b = typeof p[6] === 'number' ? p[6] : 0, s = typeof p[7] === 'number' ? p[7] : 1;
        const e0 = p[2], n0 = p[3], h0 = p[4];
        p[2] = rnd(e0 + s * (a * off[0] - b * off[1]));
        p[3] = rnd(n0 + s * (b * off[0] + a * off[1]));
        if (axes === 3 && typeof h0 === 'number') p[4] = rnd(h0 + s * off[2]);
        doc.set(c, p);
        lines.push({ code: 'fixup.move.map.done', eastings: p[2], northings: p[3], height: p[4] });
      }
    } else if (mapKind === 'create') {
      const ctxs = doc.ofType('IFCGEOMETRICREPRESENTATIONCONTEXT').filter((c) => !doc.has(c) || doc.type(c) === 'IFCGEOMETRICREPRESENTATIONCONTEXT');
      const ctx0 = ctxs.find((c) => doc.attr(c, 'ContextType') === 'Model') || ctxs[0];
      if (ctx0) {
        const pc = doc.add('IFCPROJECTEDCRS', { Name: crs });
        const mc = doc.add('IFCMAPCONVERSION', { SourceCRS: R(ctx0), TargetCRS: R(pc), Eastings: rnd(off[0]), Northings: rnd(off[1]), OrthogonalHeight: rnd(axes === 3 ? off[2] : 0), XAxisAbscissa: 1, XAxisOrdinate: 0, Scale: 1 });
        lines.push({ code: 'fixup.move.map.done', eastings: rnd(off[0]), northings: rnd(off[1]), height: rnd(axes === 3 ? off[2] : 0), id: mc });
      }
    }
    lines.push({ code: 'fixup.move.elements', n: elementCount(doc) });
    return { doc, lines };
  };
  return { doc, plan, emit };
}

// ---------------------------------------------------------------------------------------------------------------- relations (keep only, split)

const PULL = /^IFCREL(DEFINES|ASSOCIATES|ASSIGNS|CONTAINEDINSPATIALSTRUCTURE|AGGREGATES|DECLARES|NESTS)/;
function relAttrs(doc, id) {
  const e = doc.schema.entity(doc.type(id));
  if (!e) return null;
  const relating = [], related = [];
  e.attrs.forEach((a, i) => { if (/^Relating/.test(a.name)) relating.push(i); else if (/^Related/.test(a.name)) related.push(i); });
  return { relating, related };
}

/** The lines a set of seed products needs: spatial parents, types, materials, property sets, classifications, styles. → { keep: Set, rels: Map relId → params } */
function closure(doc, seeds, opts = {}) {
  const K = new Set(), rels = new Map(), q = [];
  const add = (id) => { if (id !== undefined && id !== null && !K.has(id) && doc.has(id)) { K.add(id); q.push(id); } };
  const drain = () => { while (q.length) { const id = q.pop(); for (const r of doc.refs(id)) add(r); } };
  const relIds = doc.ofType('IFCRELATIONSHIP').map((id) => ({ id, a: relAttrs(doc, id), t: doc.type(id) })).filter((r) => r.a);
  const attachments = [];
  for (const [t, name] of [['IFCSTYLEDITEM', 'Item'], ['IFCMATERIALDEFINITIONREPRESENTATION', 'RepresentedMaterial'], ['IFCINDEXEDCOLOURMAP', 'MappedTo'], ['IFCINDEXEDTEXTUREMAP', 'MappedTo'], ['IFCPRESENTATIONLAYERASSIGNMENT', 'AssignedItems']]) {
    if (!doc.schema.has(t)) continue;
    const idx = doc.schema.entity(t).index.get(name);
    if (idx === undefined) continue;
    for (const id of doc.ofType(t)) attachments.push({ id, idx });
  }
  seeds.forEach(add); drain();
  let changed = true, rounds = 0, lastSig = -1;
  while (changed && rounds++ < 40) {
    changed = false;
    tick(opts, rounds, 40);
    for (const r of relIds) {
      const p = doc.params(r.id);
      const relatedAll = r.a.related.flatMap((i) => refList(p[i]));
      const relatingAll = r.a.relating.flatMap((i) => refList(p[i]));
      const before = K.size;
      const had = rels.has(r.id);
      let take = false;
      const t = r.t;
      const keptRelated = relatedAll.filter((x) => K.has(x));
      if (t === 'IFCRELVOIDSELEMENT') { if (relatingAll.every((x) => K.has(x))) { take = true; relatedAll.forEach(add); } }
      else if (t === 'IFCRELFILLSELEMENT') take = relatingAll.every((x) => K.has(x)) && relatedAll.every((x) => K.has(x));
      else if (PULL.test(t) && keptRelated.length) {
        take = true; relatingAll.forEach(add);
      } else if (/^IFCREL(AGGREGATES|NESTS)$/.test(t) && relatingAll.every((x) => K.has(x)) && !relatingAll.some((x) => spatialOf(doc, x) || doc.is(x, 'IFCPROJECT'))) { take = true; relatedAll.forEach(add); }
      else if (!PULL.test(t)) take = relatingAll.every((x) => K.has(x)) && relatedAll.length > 0 && relatedAll.every((x) => K.has(x));
      if (!take) continue;
      // the list(s) of related objects keep only what is kept; a relation with nothing left is not written
      let np = p;
      for (const i of r.a.related) {
        if (Array.isArray(p[i])) {
          const keepList = p[i].filter((x) => x && x.ref !== undefined ? K.has(x.ref) : true);
          if (keepList.length !== p[i].length) { if (np === p) np = p.slice(); np[i] = keepList; }
        }
      }
      if (r.a.related.every((i) => Array.isArray(np[i]) && np[i].length === 0)) continue;
      rels.set(r.id, np);
      for (const i of [...r.a.relating]) for (const x of refList(np[i])) add(x);
      // OwnerHistory and the like
      const e = doc.schema.entity(t);
      e.attrs.forEach((a, i) => { if (!r.a.related.includes(i) && !r.a.relating.includes(i)) for (const x of refList(np[i])) add(x); });
      void had; void before;
    }
    drain();
    for (const at of attachments) {
      if (rels.has(at.id) || K.has(at.id)) continue;
      const p = doc.params(at.id);
      const tg = refList(p[at.idx]);
      if (!tg.some((x) => K.has(x))) continue;
      if (Array.isArray(p[at.idx])) {   // a list (layers): the items kept, the layer itself with its name
        const np = p.slice(); np[at.idx] = p[at.idx].filter((x) => x && K.has(x.ref));
        rels.set(at.id, np);
        doc.schema.entity(doc.type(at.id)).attrs.forEach((a, i) => { if (i !== at.idx) for (const x of refList(np[i])) add(x); });
      } else { add(at.id); }
      changed = true;
    }
    drain();
    const sig = K.size + rels.size;   // loop until the set stops growing
    changed = sig !== lastSig;
    lastSig = sig;
  }
  return { keep: K, rels };
}

function emitKept(doc, c, opts = {}) {
  const out = new Doc(doc.bytes, doc.name);
  out.m = doc.m; out.edits = new Map(doc.edits); out.addIds = doc.addIds.slice(); out.text = new Map(doc.text); out.nextId = doc.nextId;
  for (const id of out.ids()) {
    if (c.keep.has(id)) continue;
    if (c.rels.has(id)) { const p = c.rels.get(id); if (p !== doc.params(id)) out.set(id, p); continue; }
    out.remove(id);
  }
  out.invalidate();
  return out;
}

function storeyElements(doc, storeyIds) {
  const inSt = new Set();
  const want = new Set(storeyIds);
  const comp = doc.ofType('IFCRELCONTAINEDINSPATIALSTRUCTURE');
  for (const r of comp) { const s = doc.attr(r, 'RelatingStructure'); if (s && want.has(s.ref)) for (const x of refList(doc.attr(r, 'RelatedElements'))) inSt.add(x); }
  for (const r of doc.ofType('IFCRELAGGREGATES')) { const s = doc.attr(r, 'RelatingObject'); if (s && want.has(s.ref)) for (const x of refList(doc.attr(r, 'RelatedObjects'))) inSt.add(x); }
  // furniture and equipment contained in a space of the storey belong to the storey
  const spaces = new Set([...inSt].filter((x) => doc.has(x) && doc.is(x, 'IFCSPACE')));
  if (spaces.size) for (const r of comp) { const s = doc.attr(r, 'RelatingStructure'); if (s && spaces.has(s.ref)) for (const x of refList(doc.attr(r, 'RelatedElements'))) inSt.add(x); }
  return inSt;
}

const propValue = (doc, prop) => {
  const t = doc.type(prop);
  if (t === 'IFCPROPERTYSINGLEVALUE') { const v = doc.params(prop)[2]; const x = v && typeof v === 'object' && 'typed' in v ? v.value : v; return x && x.enum !== undefined ? x.enum : x === null || x === undefined ? '' : String(x); }
  return null;
};
function propertyIndex(doc) {
  const byEl = new Map();
  for (const rel of doc.ofType('IFCRELDEFINESBYPROPERTIES')) {
    const pd = doc.attr(rel, 'RelatingPropertyDefinition');
    const sets = refList(pd);
    for (const s of sets) {
      if (!doc.has(s) || doc.type(s) !== 'IFCPROPERTYSET') continue;
      const sname = nameOf(doc, s);
      const props = refList(doc.attr(s, 'HasProperties')).filter((x) => doc.has(x)).map((x) => ({ n: nameOf(doc, x), v: propValue(doc, x) }));
      for (const el of refList(doc.attr(rel, 'RelatedObjects'))) { if (!byEl.has(el)) byEl.set(el, []); byEl.get(el).push({ set: sname, props }); }
    }
  }
  return byEl;
}

function pickStoreys(doc, text) {
  const all = storeyList(doc).sort((a, b) => elevOf(doc, a) - elevOf(doc, b));
  const want = String(text || '').trim();
  const lower = want.toLowerCase();
  let hit = all.filter((s) => nameOf(doc, s).toLowerCase() === lower || String(doc.attr(s, 'LongName') || '').toLowerCase() === lower);
  if (!hit.length && /^\d+$/.test(want) && all[+want - 1] !== undefined) hit = [all[+want - 1]];
  if (!hit.length) { const g = glob(want); hit = all.filter((s) => g.test(nameOf(doc, s))); }
  return { all, hit };
}

function prepKeep(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const storey = String(inp.storey || '').trim(), classes = String(inp.classes || '').trim(), nameP = String(inp.name || '').trim(), propP = String(inp.property || '').trim();
  if (!storey && !classes && !nameP && !propP) return { doc, plan: refuse('fixup.keep.nofilter') };
  let cand = doc.ids().filter((id) => doc.is(id, 'IFCPRODUCT') && !(doc.is(id, 'IFCSPATIALSTRUCTUREELEMENT') && !doc.is(id, 'IFCSPACE')) && !doc.is(id, 'IFCSPATIALELEMENT') || doc.is(id, 'IFCSPACE'));
  const lines = [];
  if (storey) {
    const { all, hit } = pickStoreys(doc, storey);
    if (!hit.length) return { doc, plan: { ...refuse('fixup.keep.nostorey', { storeys: all.map((s) => nameOf(doc, s)).slice(0, 12).join(', ') }) } };
    const inSt = storeyElements(doc, hit);
    // parts of those elements (aggregates, nests) belong with them
    let grew = true;
    const rels = [...doc.ofType('IFCRELAGGREGATES'), ...doc.ofType('IFCRELNESTS')];
    while (grew) { grew = false; for (const r of rels) { const s = doc.attr(r, 'RelatingObject'); if (s && inSt.has(s.ref)) for (const x of refList(doc.attr(r, 'RelatedObjects'))) if (!inSt.has(x)) { inSt.add(x); grew = true; } } }
    cand = cand.filter((id) => inSt.has(id));
    lines.push({ code: 'fixup.keep.storey', name: hit.map((s) => nameOf(doc, s)).join(', ') });
  }
  if (classes) {
    const want = classes.split(/[,;\s]+/).filter(Boolean).map((s) => s.toUpperCase());
    cand = cand.filter((id) => want.some((w) => doc.is(id, w)));
    lines.push({ code: 'fixup.keep.classes', classes: want.join(', ') });
  }
  if (nameP) { const g = glob(nameP); cand = cand.filter((id) => g.test(nameOf(doc, id))); lines.push({ code: 'fixup.keep.name', pattern: nameP }); }
  if (propP) {
    const m = /^(?:(.+?)\.)?([^.=]+?)\s*(=|~)\s*(.*)$/.exec(propP);
    if (!m) return { doc, plan: refuse('fixup.keep.badproperty') };
    const [, setN, propN, op, val] = m;
    const idx = propertyIndex(doc);
    const gv = op === '~' ? glob(val) : null, gs = setN ? glob(setN) : null, gp = glob(propN);
    cand = cand.filter((id) => (idx.get(id) || []).some((s) => (!gs || gs.test(s.set)) && s.props.some((p) => gp.test(p.n) && p.v !== null && (op === '=' ? String(p.v).toLowerCase() === val.trim().toLowerCase() : gv.test(String(p.v))))));
    lines.push({ code: 'fixup.keep.property', pattern: propP });
  }
  if (!cand.length) return { doc, plan: refuse('fixup.keep.none') };
  const before = countsByClass(doc, doc.ofType('IFCELEMENT'));
  const c = closure(doc, cand, opts);
  const keptEls = [...c.keep].filter((id) => doc.is(id, 'IFCELEMENT'));
  const after = countsByClass(doc, keptEls);
  const plan = { ok: true, refused: null, counts: { elementsBefore: elementCount(doc), elementsAfter: keptEls.length, picked: cand.length, linesBefore: doc.ids().length, linesAfter: c.keep.size + c.rels.size }, examples: [], lines: [...lines, { code: 'fixup.keep.count', before: elementCount(doc), after: keptEls.length, picked: cand.length }] };
  for (const id of sample(cand, 4)) plan.examples.push({ code: 'fixup.keep.example', cls: classOf(doc, id), name: nameOf(doc, id) });
  const emit = () => {
    const out = emitKept(doc, c, opts);
    const types = [...c.keep].filter((id) => doc.is(id, 'IFCTYPEOBJECT')).length;
    const psets = [...c.keep].filter((id) => doc.type(id) === 'IFCPROPERTYSET' || doc.type(id) === 'IFCELEMENTQUANTITY').length;
    return { doc: out, lines: [...plan.lines, { code: 'fixup.keep.types', n: types }, { code: 'fixup.keep.psets', n: psets }, { code: 'fixup.keep.byclass', before: JSON.stringify(before), after: JSON.stringify(after) }] };
  };
  return { doc, plan, emit };
}

// ---------------------------------------------------------------------------------------------------------------- 3. remove property / quantity sets

function prepRemoveSets(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const pat = String(inp.pattern || '').trim();
  if (!pat) return { doc, plan: refuse('fixup.sets.nopattern') };
  const kind = inp.kind === 'property' || inp.kind === 'quantity' ? inp.kind : 'both';
  const g = glob(pat);
  const types = kind === 'property' ? ['IFCPROPERTYSET'] : kind === 'quantity' ? ['IFCELEMENTQUANTITY'] : ['IFCPROPERTYSET', 'IFCELEMENTQUANTITY'];
  const hit = types.flatMap((t) => doc.ofType(t)).filter((id) => g.test(nameOf(doc, id)));
  const hitSet = new Set(hit);
  if (!hit.length) return { doc, plan: { ok: true, refused: null, counts: { sets: 0 }, examples: [], lines: [{ code: 'fixup.sets.none', pattern: pat }] }, none: true };
  const rels = doc.ofType('IFCRELDEFINESBYPROPERTIES').filter((r) => refList(doc.attr(r, 'RelatingPropertyDefinition')).some((x) => hitSet.has(x)));
  const names = new Map();
  for (const id of hit) bump(names, nameOf(doc, id));
  const users = hit.reduce((n, id) => n, 0);
  void users;
  const plan = { ok: true, refused: null, counts: { sets: hit.length, relations: rels.length, setsBefore: doc.ofType('IFCPROPERTYSET').length + doc.ofType('IFCELEMENTQUANTITY').length }, examples: [], lines: [{ code: 'fixup.sets.count', n: hit.length, names: [...names.keys()].slice(0, 6).join(', '), relations: rels.length }] };
  for (const [n, c] of sample([...names], 5)) plan.examples.push({ code: 'fixup.sets.example', name: n, n: c });
  const emit = () => {
    // type objects list their sets: the reference goes
    for (const id of doc.ofType('IFCTYPEOBJECT')) {
      const i = doc.schema.entity(doc.type(id)).index.get('HasPropertySets');
      const l = i === undefined ? null : doc.params(id)[i];
      if (Array.isArray(l) && l.some((x) => x && hitSet.has(x.ref))) { const p = doc.params(id).slice(); const nl = l.filter((x) => !(x && hitSet.has(x.ref))); p[i] = nl.length ? nl : null; doc.set(id, p); }
    }
    dropWithOrphans(doc, [...rels, ...hit]);
    const left = doc.ofType('IFCPROPERTYSET').length + doc.ofType('IFCELEMENTQUANTITY').length;
    return { doc, lines: [...plan.lines, { code: 'fixup.sets.left', n: left }] };
  };
  return { doc, plan, emit };
}

// ---------------------------------------------------------------------------------------------------------------- 4. merge

const remapText = (text, map) => text.replace(/'(?:[^']|'')*'|#(\d+)/g, (m, d) => (d === undefined ? m : '#' + (map(+d))));
const SPATIAL_MERGE = ['IFCSITE', 'IFCBUILDING'];

/** In a joined file, what two inputs both carried (same GlobalId) becomes one: types, property sets and storeys; relations take the union of what they relate. Products stay. */
function unifyDuplicates(doc) {
  const groups = new Map();
  for (const id of doc.ofType('IFCROOT')) { const g = doc.params(id)[0]; if (typeof g === 'string') { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(id); } }
  const map = new Map(), dropped = [];
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    const first = ids[0], t0 = doc.type(first);
    for (const id of ids.slice(1)) {
      if (doc.type(id) !== t0) continue;
      if (doc.is(id, 'IFCRELATIONSHIP')) {
        const ra = relAttrs(doc, id);
        if (!ra) continue;
        const np = doc.params(first).slice();
        for (const i of ra.related) {
          if (Array.isArray(np[i]) && Array.isArray(doc.params(id)[i])) { const have = new Set(np[i].map((x) => x && x.ref)); np[i] = np[i].concat(doc.params(id)[i].filter((x) => x && !have.has(x.ref))); }
        }
        doc.set(first, np);
      } else if (!(doc.is(id, 'IFCTYPEOBJECT') || doc.is(id, 'IFCPROPERTYSETDEFINITION') || doc.is(id, 'IFCBUILDINGSTOREY'))) continue;
      map.set(id, first); dropped.push(id);
    }
  }
  if (dropped.length) dropWithOrphans(doc, dropped);
  return { map, dropped: dropped.length };
}
Doc.prototype.saveMapped = function saveMapped(map) {
  const parts = [latin1(this.headerText())];
  for (const id of this.ids()) parts.push(latin1(remapText(this.line(id), (n) => (map.has(n) ? map.get(n) : n)) + '\n'));
  parts.push(latin1(FOOT));
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/** The kept places of a model file (places.js): the records of its project's property set CadCraft_Places. */
export function placeRecords(bytes, name = '') {
  const doc = new Doc(bytes, name);
  const props = {};
  for (const id of doc.ofType('IFCPROPERTYSET')) {
    if (doc.attr(id, 'Name') !== PLACES_PSET) continue;
    for (const p of refList(doc.attr(id, 'HasProperties'))) {
      if (!doc.has(p) || doc.type(p) !== 'IFCPROPERTYSINGLEVALUE') continue;
      const n = doc.attr(p, 'Name'), v = doc.attr(p, 'NominalValue');
      const text = v && typeof v === 'object' && 'typed' in v ? v.value : v;
      if (typeof n === 'string' && typeof text === 'string') props[n] = text;
    }
  }
  return parseRecords(props);
}

/** Where a file's own map conversion puts it, in meters: { x, y, z, turn, scale, system } or null. */
function mapPlace(doc) {
  let g = null;
  try { g = new GeoCtx(doc.m).georef(); } catch (e) { g = null; }
  if (!g || !g.matrix) return null;
  const fileM = lengthUnit(doc)?.scale ?? 1;
  let mapM = fileM;   // IFC: a projected CRS without MapUnit uses the project's length unit
  const crs = doc.ofType('IFCPROJECTEDCRS')[0];
  if (crs !== undefined) {
    const u = doc.attr(crs, 'MapUnit');
    if (u && u.ref !== undefined && doc.type(u.ref) === 'IFCSIUNIT') mapM = PREFIX[enumName(doc.params(u.ref)[2])] ?? 1;
  }
  const M = g.matrix;
  return { x: M[12] * mapM, y: M[13] * mapM, z: M[14] * mapM, turn: Math.atan2(M[1], M[0]) * 180 / Math.PI,
    scale: Math.hypot(M[0], M[1]) * mapM / fileM, system: String(g.crs?.name ?? '').replace(/\s+/g, '').toUpperCase() };
}

/** The place of every input of a merge (meters, relative to the first file's own coordinates for --by-map, else as recorded): [place | null]. */
function mergePlaces(files, docs, inp) {
  const lines = [];
  const places = docs.map(() => null);
  const records = Array.isArray(inp.records) ? inp.records : [];
  if (inp.byMap) {
    const a = mapPlace(docs[0]);
    if (!a) return { refused: { code: 'fixup.merge.nomap', file: files[0].name } };
    for (let k = 1; k < docs.length; k++) {
      const b = mapPlace(docs[k]);
      if (!b) return { refused: { code: 'fixup.merge.nomap', file: files[k].name } };
      if (a.system && b.system && a.system !== b.system) return { refused: { code: 'fixup.merge.mapsystem', file: files[k].name } };
      if (Math.abs(b.scale / a.scale - 1) > 1e-6) return { refused: { code: 'fixup.merge.mapscale', file: files[k].name } };
      const rel = compose(invert(a), b);
      places[k] = { ...rel, x: rel.x / a.scale, y: rel.y / a.scale, z: rel.z / a.scale };
    }
  }
  for (let k = 0; k < docs.length; k++) {
    const hit = findRecord(records, { name: files[k].name, size: files[k].bytes.length, hash: hashOf(files[k].bytes) });
    if (!hit) continue;
    places[k] = hit.record;
    if (hit.changed) lines.push({ code: 'fixup.merge.placed.changed', file: files[k].name });
  }
  for (const name of inp.typed || []) {   // typed places: each must name one of the files being merged
    if (!files.some((f) => f.name.toLowerCase() === String(name).toLowerCase())) return { refused: { code: 'fixup.merge.place.unknown', file: name } };
  }
  const n = (v) => Math.round(v * 1e6) / 1e6;
  for (let k = 0; k < docs.length; k++) {
    const p = places[k];
    if (p && !(p.x || p.y || p.z || p.turn)) places[k] = null;
    else if (p) lines.push({ code: 'fixup.merge.placed', file: files[k].name, x: n(p.x), y: n(p.y), z: n(p.z), turn: n(p.turn) });
  }
  return { places, lines };
}

/** Move everything a file places: every local placement that stands on its own is hung under one new placement (no coordinate is rewritten). */
function placeFile(doc, place, unitM) {
  const roots = doc.ofType('IFCLOCALPLACEMENT').filter((id) => !doc.attr(id, 'PlacementRelTo'));
  if (!roots.length) return 0;
  const c = Math.cos(place.turn * Math.PI / 180), s = Math.sin(place.turn * Math.PI / 180);
  const clean = (v) => (Math.abs(v) < 1e-15 ? 0 : v);
  const at = doc.add('IFCCARTESIANPOINT', { Coordinates: [rnd(place.x / unitM), rnd(place.y / unitM), rnd(place.z / unitM)] });
  const up = doc.add('IFCDIRECTION', { DirectionRatios: [0, 0, 1] });
  const along = doc.add('IFCDIRECTION', { DirectionRatios: [clean(c), clean(s), 0] });
  const axis = doc.add('IFCAXIS2PLACEMENT3D', { Location: R(at), Axis: R(up), RefDirection: R(along) });
  const top = doc.add('IFCLOCALPLACEMENT', { RelativePlacement: R(axis) });
  for (const id of roots) { const p = doc.params(id).slice(); p[0] = R(top); doc.set(id, p); }
  return roots.length;
}

function prepMerge(files, inp, opts) {
  if (files.length < 2) return { doc: null, plan: refuse('fixup.merge.needtwo') };
  const docs = files.map((f) => new Doc(f.bytes, f.name));
  const fam = (d) => d.schema.name;
  if (docs.some((d) => fam(d) !== fam(docs[0]))) return { doc: docs[0], plan: refuse('fixup.merge.schema', { schemas: docs.map((d) => d.schemaName).join(', ') }) };
  const units = docs.map(lengthUnit);
  const same = units.every((u) => (u ? u.scale : 1) === (units[0] ? units[0].scale : 1));
  const convert = inp.convert === true || inp.convert === 'yes' || inp.convert === 'true';
  if (!same && !convert) return { doc: docs[0], plan: refuse('fixup.merge.units', { units: units.map((u) => (u ? (u.key || u.scale) : '?')).join(', ') }) };
  if (!same && units.some((u) => !u)) return { doc: docs[0], plan: refuse('fixup.merge.nounit') };
  const plan = { ok: true, refused: null, counts: { files: docs.length, elements: docs.map(elementCount).reduce((a, b) => a + b, 0) }, examples: [], lines: [{ code: 'fixup.merge.count', files: docs.length, elements: docs.map(elementCount).reduce((a, b) => a + b, 0) }] };
  if (!same) plan.lines.push({ code: 'fixup.merge.convert' });
  const placed = mergePlaces(files, docs, inp);
  if (placed.refused) { const { code, ...p } = placed.refused; return { doc: docs[0], plan: refuse(code, p) }; }
  plan.lines.push(...placed.lines);
  // products that share a GlobalId across the files stay two (they are reported); types, property sets and relations that are the same are joined
  const seenP = new Map();
  let dup = 0;
  for (const d of docs) for (const id of d.ofType('IFCPRODUCT')) {
    if (d.is(id, 'IFCSITE') || d.is(id, 'IFCBUILDING') || d.is(id, 'IFCBUILDINGSTOREY')) continue;
    const gid = d.params(id)[0];
    if (typeof gid !== 'string') continue;
    if (seenP.has(gid) && seenP.get(gid) !== d) dup++;
    if (!seenP.has(gid)) seenP.set(gid, d);
  }
  if (dup) plan.lines.push({ code: 'fixup.merge.dupids', n: dup });
  const emit = () => {
    const base = docs[0];
    if (!same) for (let k = 1; k < docs.length; k++) scaleLengths(docs[k], units[k].scale / units[0].scale, opts);
    const unitM = units[0] ? units[0].scale : 1;
    for (let k = 0; k < docs.length; k++) if (placed.places[k]) placeFile(docs[k], placed.places[k], unitM);
    const project = base.ofType('IFCPROJECT')[0];
    const header = base.headerText();
    const outLines = [];
    for (const id of base.ids()) outLines.push(base.line(id));
    // spatial objects of the first file by GlobalId
    const byGuid = new Map();
    for (const t of SPATIAL_MERGE) for (const id of base.ofType(t)) byGuid.set(t + ':' + base.params(id)[0], id);
    let maxBase = base.nextId - 1;
    let merged = 0, dropped = 0;
    for (let k = 1; k < docs.length; k++) {
      const d = docs[k];
      const shift = maxBase;
      const map = new Map();
      const prj = d.ofType('IFCPROJECT')[0];
      if (prj !== undefined && project !== undefined) map.set(prj, project);
      const into = new Map();
      for (const t of SPATIAL_MERGE) for (const id of d.ofType(t)) { const hit = byGuid.get(t + ':' + d.params(id)[0]); if (hit !== undefined) { map.set(id, hit); into.set(id, hit); } }
      const mapId = (n) => (map.has(n) ? map.get(n) : n + shift);
      const same2 = new Set(map.keys());
      const ids = d.ids();
      for (let i = 0; i < ids.length; i++) {
        tick(opts, i, ids.length);
        const id = ids[i];
        if (same2.has(id)) { dropped++; continue; }
        // an aggregation that only ties unified objects together is already in the first file
        if (d.type(id) === 'IFCRELAGGREGATES') {
          const rel = refList(d.attr(id, 'RelatingObject')), rs = refList(d.attr(id, 'RelatedObjects'));
          if (rel.every((x) => same2.has(x)) && rs.every((x) => same2.has(x))) { dropped++; continue; }
        }
        let line = d.line(id);
        line = remapText(line, mapId);
        outLines.push(line.replace(/^#(\d+)/, (m, n) => '#' + (+n)));
        maxBase = Math.max(maxBase, id + shift);
      }
      for (const [id, hit] of into) { void id; void hit; merged++; }
    }
    // lines of later files were renumbered by remapText for references; give their own ids the shift too
    const finalLines = [];
    // (the leading #id of a later line is not a reference: it needs the shift, done in the loop above through mapId on the whole line)
    for (const l of outLines) finalLines.push(l);
    const joined = new Doc(latin1(header + finalLines.join('\n') + '\n' + FOOT), 'merged');
    const uni = unifyDuplicates(joined);
    const bytesOut = uni.map.size ? joined.saveMapped(uni.map) : latin1(header + finalLines.join('\n') + '\n' + FOOT);
    dropped += uni.dropped;
    return { bytes: bytesOut, lines: [...plan.lines, { code: 'fixup.merge.done', merged, dropped }] };
  };
  return { doc: docs[0], plan, emit, bytesOut: true, docs };
}

// ---------------------------------------------------------------------------------------------------------------- 5. split by storey

function prepSplit(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const storeys = storeyList(doc).sort((a, b) => elevOf(doc, a) - elevOf(doc, b));
  if (storeys.length < 2) return { doc, plan: refuse('fixup.split.onestorey') };
  const lines = [];
  const placed = new Set();
  const parts = storeys.map((s) => {
    const inSt = storeyElements(doc, [s]);
    const rels = [...doc.ofType('IFCRELAGGREGATES'), ...doc.ofType('IFCRELNESTS')];
    let grew = true;
    while (grew) { grew = false; for (const r of rels) { const o = doc.attr(r, 'RelatingObject'); if (o && inSt.has(o.ref)) for (const x of refList(doc.attr(r, 'RelatedObjects'))) if (!inSt.has(x)) { inSt.add(x); grew = true; } } }
    const els = [...inSt].filter((id) => doc.has(id) && doc.is(id, 'IFCPRODUCT'));
    els.forEach((e) => placed.add(e));
    return { s, els, name: nameOf(doc, s) || ('storey-' + s) };
  });
  const total = elementCount(doc);
  const closures = parts.map((p) => { const c = closure(doc, p.els.length ? p.els : [p.s], opts); c.keep.add(p.s); for (const r of doc.refs(p.s)) c.keep.add(r); return c; });
  const inAny = new Set(); for (const c of closures) for (const id of c.keep) if (doc.is(id, 'IFCELEMENT')) inAny.add(id);
  const unplaced = total - inAny.size;
  const plan = { ok: true, refused: null, counts: { storeys: storeys.length, elements: total, unplaced }, examples: [], lines: [{ code: 'fixup.split.count', n: storeys.length, elements: total }] };
  if (unplaced) plan.lines.push({ code: 'fixup.split.unplaced', n: unplaced });
  for (const p of sample(parts, 5)) plan.examples.push({ code: 'fixup.split.example', name: p.name, n: p.els.filter((x) => doc.is(x, 'IFCELEMENT')).length });
  const base = files[0].name.replace(/\.ifc$/i, '');
  const emit = () => {
    const outs = [];
    const used = new Set();
    parts.forEach((p, i) => {
      tick(opts, i, parts.length);
      const c = closures[i];
      const d2 = emitKept(doc, c, opts);
      let slug = p.name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || ('storey' + (i + 1));
      while (used.has(slug)) slug += '_' + (i + 1);
      used.add(slug);
      outs.push({ name: base + '-' + slug + '.ifc', bytes: d2.save(opts), elements: c.keep ? [...c.keep].filter((x) => doc.is(x, 'IFCELEMENT')).length : 0 });
    });
    return { files: outs, lines: [...plan.lines, ...outs.map((o) => ({ code: 'fixup.split.file', name: o.name, elements: o.elements }))] };
  };
  return { doc, plan, emit, multiOut: true };
}

// ---------------------------------------------------------------------------------------------------------------- 6. change length unit

function prepUnit(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const target = String(inp.unit || '').trim();
  if (!UNITS[target]) return { doc, plan: refuse('fixup.unit.badunit') };
  const cur = lengthUnit(doc);
  if (!cur) return { doc, plan: refuse('fixup.unit.nounit') };
  const [pre, scale] = UNITS[target];
  const factor = cur.scale / scale;
  const plan = { ok: true, refused: null, counts: { factor }, examples: [], lines: [] };
  if (Math.abs(factor - 1) < 1e-12 && cur.key === target) { plan.lines.push({ code: 'fixup.unit.same', unit: target }); plan.counts.changed = 0; return { doc, plan, none: true }; }
  // count what would be scaled without keeping the edit
  const probe = new Doc(files[0].bytes, files[0].name);
  const n = scaleLengths(probe, factor, opts);
  plan.counts.lines = n;
  plan.lines.push({ code: 'fixup.unit.change', from: cur.key || String(cur.scale), to: target, factor: rnd(factor), n });
  for (const id of sample(probe.ofType('IFCCARTESIANPOINT').filter((x) => probe.edits.has(x)), 2)) plan.examples.push({ code: 'fixup.unit.example', from: JSON.stringify(doc.params(id)[0]), to: JSON.stringify(probe.params(id)[0]) });
  const emit = () => {
    scaleLengths(doc, factor, opts);
    if (pre === 'INCH' || pre === 'FOOT') {
      const si = doc.addRaw('IFCSIUNIT', [DERIVEDV, { enum: 'LENGTHUNIT' }, null, { enum: 'METRE' }]);
      const dim = doc.addRaw('IFCDIMENSIONALEXPONENTS', [1, 0, 0, 0, 0, 0, 0]);
      const mu = doc.addRaw('IFCMEASUREWITHUNIT', [{ typed: 'IFCRATIOMEASURE', value: UNITS[target][1] }, R(si)]);
      doc.set(cur.id, [R(dim), { enum: 'LENGTHUNIT' }, pre, R(mu)], 'IFCCONVERSIONBASEDUNIT');
    } else {
      const old = doc.type(cur.id);
      doc.set(cur.id, [DERIVEDV, { enum: 'LENGTHUNIT' }, pre ? { enum: pre } : null, { enum: 'METRE' }], 'IFCSIUNIT');
      if (old === 'IFCCONVERSIONBASEDUNIT') dropWithOrphans(doc, []);
    }
    return { doc, lines: [...plan.lines, { code: 'fixup.unit.done', unit: target }] };
  };
  return { doc, plan, emit };
}
const DERIVEDV = DERIVED;

// ---------------------------------------------------------------------------------------------------------------- 7. new ids for duplicates

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
export function guidFrom(seed) {
  // 128 bits from a text seed (two FNV-1a 64 passes), written the IFC way: 22 characters, the first of 2 bits
  let h1 = 0xcbf29ce484222325n, h2 = 0x84222325cbf29ce4n;
  const P = 0x100000001b3n, M = (1n << 64n) - 1n;
  for (let i = 0; i < seed.length; i++) { const c = BigInt(seed.charCodeAt(i)); h1 = ((h1 ^ c) * P) & M; h2 = ((h2 ^ (c + 31n)) * P) & M; }
  let v = (h1 << 64n) | h2;
  let s = '';
  for (let i = 0; i < 22; i++) { s = B64[Number(v & 63n)] + s; v >>= 6n; }
  return s;
}
function prepDupIds(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const seen = new Map();
  const dups = [];
  for (const id of doc.ofType('IFCROOT')) {
    const g = doc.params(id)[0];
    if (typeof g !== 'string') continue;
    if (seen.has(g)) dups.push({ id, first: seen.get(g), guid: g }); else seen.set(g, id);
  }
  const plan = { ok: true, refused: null, counts: { duplicates: dups.length }, examples: [], lines: [] };
  if (!dups.length) { plan.lines.push({ code: 'fixup.dup.none' }); return { doc, plan, none: true }; }
  plan.lines.push({ code: 'fixup.dup.count', n: dups.length });
  for (const d of sample(dups, 5)) plan.examples.push({ code: 'fixup.dup.example', guid: d.guid, first: d.first, second: d.id });
  const emit = () => {
    const used = new Set(seen.keys());
    const pairs = [];
    for (const d of dups) {
      let n = 0, g;
      do { g = guidFrom(d.guid + ':' + d.id + ':' + n++); g = B64[Math.min(3, B64.indexOf(g[0]))] + g.slice(1); } while (used.has(g));
      used.add(g);
      const line = doc.line(d.id);
      doc.text.set(d.id, line.replace(/^(#\d+\s*=\s*[A-Za-z0-9_]+\s*\(\s*)'(?:[^']|'')*'/, (m, a) => a + formatString(g)));
      pairs.push({ code: 'fixup.dup.renewed', old: d.guid, new: g, first: d.first, second: d.id });
    }
    return { doc, lines: [...plan.lines, ...pairs.slice(0, 50)] };
  };
  return { doc, plan, emit };
}

// ---------------------------------------------------------------------------------------------------------------- 8. header only

function prepHeader(files, inp, opts) {
  const doc = new Doc(files[0].bytes, files[0].name);
  const want = String(inp.schema || 'keep');
  const desc = String(inp.description || '').trim();
  const head = doc.headerText();
  const have = doc.schemaName;
  let next = head;
  const lines = [];
  if (want !== 'keep' && want.toUpperCase() !== String(have).toUpperCase()) {
    next = next.replace(/(FILE_SCHEMA\s*\(\s*\(\s*)'[^']*'/i, "$1'" + want.toUpperCase() + "'");
    // the header may change alone only when the content already is what the new identifier says
    const fam = (n) => (/^IFC2X3/i.test(n) ? '2X3' : /^IFC4X3/i.test(n) ? '4X3' : /^IFC4/i.test(n) ? '4' : '?');
    let why = null;
    if (fam(have) === fam(want)) why = null;
    else if (fam(have) === '4' && fam(want) === '4X3') {
      const u = upgradeToIfc43(doc.m);
      if (u.changed > 0 || u.problems.some((p) => p.severity === 'error')) why = { n: u.changed, first: (u.problems[0] && u.problems[0].text) || '' };
    } else why = { n: 0, first: '' };
    if (why) return { doc, plan: refuse('fixup.header.content', { from: have, to: want.toUpperCase(), n: why.n, first: String(why.first).slice(0, 120) }) };
    lines.push({ code: 'fixup.header.schema', from: have, to: want.toUpperCase() });
  }
  if (desc) {
    const had = /FILE_DESCRIPTION/i.test(next);
    if (!had) return { doc, plan: refuse('fixup.header.nodescription') };
    next = next.replace(/(FILE_DESCRIPTION\s*\(\s*\()([\s\S]*?)(\)\s*,)/i, (m, a, b, c2) => a + formatString(desc) + c2);
    lines.push({ code: 'fixup.header.description', text: desc });
  }
  if (!lines.length) return { doc, plan: { ok: true, refused: null, counts: { changed: 0 }, examples: [], lines: [{ code: 'fixup.header.nothing' }] }, none: true };
  const plan = { ok: true, refused: null, counts: { changed: lines.length }, examples: [], lines };
  const emit = () => ({ doc, header: next, lines: plan.lines.slice() });
  return { doc, plan, emit };
}

// ---------------------------------------------------------------------------------------------------------------- registry

export const FIXUPS = [
  { id: 'move-origin', prep: prepMoveOrigin, inputs: [{ name: 'axes', kind: 'choice', choices: ['xy', 'xyz'], def: 'xy' }, { name: 'crs', kind: 'text', optional: true }] },
  { id: 'keep-only', prep: prepKeep, inputs: [{ name: 'storey', kind: 'filter', optional: true }, { name: 'classes', kind: 'filter', optional: true }, { name: 'name', kind: 'filter', optional: true }, { name: 'property', kind: 'filter', optional: true }] },
  { id: 'remove-sets', prep: prepRemoveSets, inputs: [{ name: 'pattern', kind: 'text' }, { name: 'kind', kind: 'choice', choices: ['both', 'property', 'quantity'], def: 'both' }] },
  { id: 'merge', prep: prepMerge, multi: true, inputs: [{ name: 'convert', kind: 'choice', choices: ['no', 'yes'], def: 'no' }] },
  { id: 'split-storeys', prep: prepSplit, inputs: [], multiOut: true },
  { id: 'change-unit', prep: prepUnit, inputs: [{ name: 'unit', kind: 'choice', choices: ['mm', 'cm', 'm', 'in', 'ft'], def: 'm' }] },
  { id: 'new-ids', prep: prepDupIds, inputs: [] },
  { id: 'header-only', prep: prepHeader, inputs: [{ name: 'schema', kind: 'choice', choices: ['keep', 'IFC2X3', 'IFC4', 'IFC4X3_ADD2'], def: 'keep' }, { name: 'description', kind: 'text', optional: true }] },
];
const find = (id) => FIXUPS.find((f) => f.id === id);
const withDefaults = (f, inp) => { const o = { ...(inp || {}) }; for (const i of f.inputs) if (o[i.name] === undefined && i.def !== undefined) o[i.name] = i.def; return o; };
const guard = (fn) => { try { return fn(); } catch (e) { if (e && e.code === 'cancelled') throw e; return { _err: e }; } };

export function plan(id, files, inputs = {}, opts = {}) {
  const f = find(id);
  if (!f) return refuse('fixup.unknown', { id });
  if (!files || !files.length) return refuse('fixup.nofile');
  const r = guard(() => f.prep(files, withDefaults(f, inputs), opts));
  if (r._err) return refuse('fixup.unreadable', { why: String(r._err.message || r._err).slice(0, 160) });
  return { ...r.plan, none: !!r.none };
}

export function run(id, files, inputs = {}, opts = {}) {
  const f = find(id);
  if (!f) return { ...refuse('fixup.unknown', { id }), files: [], report: { lines: [] } };
  if (!files || !files.length) return { ...refuse('fixup.nofile'), files: [], report: { lines: [] } };
  const r = guard(() => f.prep(files, withDefaults(f, inputs), opts));
  if (r._err) return { ...refuse('fixup.unreadable', { why: String(r._err.message || r._err).slice(0, 160) }), files: [], report: { lines: [] } };
  if (!r.plan.ok) return { ...r.plan, plan: r.plan, files: [], report: { lines: [] } };
  const stem = (files[0].name || 'model.ifc').replace(/\.ifc$/i, '');
  if (r.none || !r.emit) return { ok: true, refused: null, none: true, plan: r.plan, files: [], report: { lines: r.plan.lines } };
  const out = r.emit();
  let outFiles;
  if (r.multiOut) outFiles = out.files.map((o) => ({ name: o.name, bytes: o.bytes }));
  else if (r.bytesOut) outFiles = [{ name: stem + '-merged.ifc', bytes: out.bytes }];
  else outFiles = [{ name: stem + '-' + id + '.ifc', bytes: out.doc.save({ ...opts, header: out.header }) }];
  return { ok: true, refused: null, none: false, plan: r.plan, files: outFiles, report: { lines: out.lines } };
}

/** A set: fix-ups in order. Each step's first output file feeds the next step (a merge or split step must come first or last). */
export function runSet(set, files, opts = {}) {
  let cur = files;
  const lines = [];
  let outFiles = files;
  for (let k = 0; k < set.steps.length; k++) {
    const st = set.steps[k];
    const r = run(st.id, cur, st.inputs || {}, opts);
    lines.push({ code: 'fixup.set.step', n: k + 1, id: st.id });
    if (!r.ok) return { ok: false, refused: { ...r.refused, step: k + 1, id: st.id }, files: [], report: { lines } };
    lines.push(...r.report.lines);
    if (r.files.length) { outFiles = r.files; cur = r.files.length > 1 && !find(set.steps[k + 1]?.id)?.multi ? r.files : r.files; }
  }
  return { ok: true, refused: null, files: outFiles, report: { lines } };
}

export function setToJson(set) { return JSON.stringify({ format: 'cc-ifc-fixup-set', version: 1, name: set.name || '', steps: set.steps.map((s) => ({ id: s.id, inputs: s.inputs || {} })) }, null, 2); }
export function parseSet(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return { error: 'fixup.set.bad' }; }
  if (!o || o.format !== 'cc-ifc-fixup-set' || !Array.isArray(o.steps) || !o.steps.every((s) => s && find(s.id))) return { error: 'fixup.set.bad' };
  return { name: String(o.name || ''), steps: o.steps.map((s) => ({ id: s.id, inputs: s.inputs && typeof s.inputs === 'object' ? s.inputs : {} })) };
}
