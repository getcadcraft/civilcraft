/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-controls.js — template point controls for corridors built from templates. 0.13 WB.10. DOM-free; the Node test drives it
 * (bin/test-civilcraft-point-controls-*.mjs). Built on the offset alignment of WB.11 (offset-alignment.js).
 *
 * WHAT IT IS. A corridor built from templates (templates.js, corridor.js) places every template point from the one before it
 * (its `from`), by a width and a slope or a rise. A POINT CONTROL moves one point of one template use (one side, one region) so it
 * is placed by something else, and every point after it that is `from` it follows (a controlled point is an ordinary point once
 * placed: sections, volumes, 3D and the cross-section view read it like any other).
 *
 * SIGN CONVENTION (the same as the offset alignment): at a section, an offset to the RIGHT of the direction of stationing is +, to
 * the LEFT is −. A CROSS SLOPE is rise over run toward the right: elevation = reference elevation + cross slope × (signed offset of
 * the point − signed offset of the reference). So a normal crown is +2 % on the left side (the left edge, at −12, is 0.24 lower
 * than the crown) and −2 % on the right side; a plane tilting down to the right is a negative slope on both. (A template's own
 * `slope` is rise per run OUTWARD, as before: this rule is only for the controls and the super table.)
 *
 * TWO CONTROLS, either or both on a point (kinds slope, delta and vertical; never daylight, ground or wall):
 *   a  ALIGNMENT CONTROL  { src?, hz?, vt?, ho?, vo? }
 *        src  the control alignment: absent = the corridor's own alignment (plain station and offset: the section's station, the
 *             offset is `ho` from the centreline, the elevation is the corridor's profile + `vo`); an alignment id `a<n>`; or an
 *             offset alignment id `oa<n>` (WB.11). An alignment that IS the corridor's own is the same as absent.
 *        hz   the point's plan position follows the control alignment: at each corridor station the section line (square to the
 *             corridor's alignment) is cut with the control alignment and the point sits there, plus `ho`.
 *        vt   the point's elevation follows the control alignment's profile at that place, plus `vo`.
 *        ho   horizontal offset (default 0), measured along the section line, right +. vo vertical offset (default 0), up +.
 *        Both off = no control. An offset alignment whose parent is the corridor's alignment is asked by parent station
 *        (atParentStation: exact); any other control is cut by the section line.
 *        Where the control alignment does not reach the section (or its elevation is not known, or the point would cross the
 *        centreline to the other side) the point FALLS BACK to the template's own position for that station, and the report says
 *        so (a count and the first stations). Nothing jumps without a word.
 *   s  SUPER ELEVATION CONTROL  { rate, ref? }
 *        rate the key of a rate in the corridor's super table (`corridor.pc.rates`), ref = the reference point ('CL' the
 *        centreline at the profile: the default; '0' this template's own starting point; or the code of an earlier point of the
 *        same use). The point's elevation = reference elevation + rate at this station × (signed offset of the point − signed
 *        offset of the reference). With ref CL on the edge of a lane this is "the crown plus the cross slope times the offset"; with
 *        ref another point it is "the cross slope between two points": a progressive freeway super gives each lane its own rate
 *        (lane 1's edge from CL at rate r1, lane 2's edge from lane 1's edge at rate r2). The super control sets the elevation only;
 *        the plan position is the template's (or the alignment control's, when both are on). Where both set an elevation the super
 *        control wins.
 *
 * THE SUPER TABLE: corridor.pc = { rates: [{ key, name?, rows: [{ sta, v, tr? }] }] } — one rate per marked point or lane. A row is
 * the cross slope `v` (rise / run toward the right) at corridor station `sta`; between two rows it changes linearly in station
 * (tr 'curve' = a smooth S, 3u² − 2u³, level at both ends, 'hold' = keeps the last value to the next row, then steps); before the
 * first row and after the last it is held. A template point is marked as a super elevation control point in the template editor
 * (`sup: true`, only a mark: the corridor's Controls block lists marked points first); the controls themselves are per use.
 *
 * STORED (all keys optional, written only when used; a corridor with none is written byte for byte as before; older builds ignore
 * them): corridor.pc = { rates }; a use of a template (regions[].L|R.uses[] or .end) may carry ctl = { CODE: { a?: {…}, s?: {…} } }.
 * NOT in `offsetAlignments`.
 *
 *   cleanCtl(raw) → { CODE: spec } | null        cleanRates(list) → rates | null   cleanPc(raw) → { rates } | null
 *   rateValueAt(rate, sta) → slope | null        rateStations(pc) → [sta…]
 *   resolveCtl(ctl, env) → { CODE: { spec, src: Source | null, srcId, srcName, gone } }
 *     env = { alignmentId, alignmentOf(id) → { al, prof, name } | null, offsetOf(id) → { oa, name } | null }
 *   makeControl({ resolved, rates, sec, log, tplId }) → control(q, nat, base, pts) → { o?, z?, mark } | null  (templates.evalTemplate's `control`)
 *   newLog() → Map; logRows(log) → report rows
 *   Source: { kind, name, at(sec, natSigned) → { t, z, sta } | { why }, stations() → [corridor stations] }
 */

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;
const CODE_RE = /^[A-Z][A-Z0-9_]{0,15}$/;
const SRC_RE = /^(a|oa)\d{1,16}$/;
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
export const MAX_RATES = 12, MAX_RATE_ROWS = 400, MAX_CTL = 16, MAX_SLOPE = 1;
export const CONTROL_KINDS = new Set(['slope', 'delta', 'vertical']);
export const TRANSITIONS = ['linear', 'curve', 'hold'];

// ------------------------------------------------------------------------------------------------- untrusted input
/** The controls of a use (untrusted): { CODE: { a?, s? } } or null. */
export function cleanCtl(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const [code, c] of Object.entries(raw).slice(0, 64)) {
    if (!CODE_RE.test(code) || !c || typeof c !== 'object') continue;
    const spec = {};
    const a = c.a;
    if (a && typeof a === 'object' && (a.hz === true || a.vt === true)) {
      const e = {};
      if (typeof a.src === 'string' && SRC_RE.test(a.src)) e.src = a.src;
      if (a.hz === true) e.hz = true;
      if (a.vt === true) e.vt = true;
      if (fin(a.ho) && a.ho !== 0 && Math.abs(a.ho) <= 1e6) e.ho = a.ho;
      if (fin(a.vo) && a.vo !== 0 && Math.abs(a.vo) <= 1e6) e.vo = a.vo;
      spec.a = e;
    }
    const s = c.s;
    if (s && typeof s === 'object' && typeof s.rate === 'string' && KEY_RE.test(s.rate)) {
      const e = { rate: s.rate };
      if (typeof s.ref === 'string' && s.ref !== 'CL' && (s.ref === '0' || CODE_RE.test(s.ref))) e.ref = s.ref;
      spec.s = e;
    }
    if (spec.a || spec.s) out[code] = spec;
    if (Object.keys(out).length >= MAX_CTL) break;
  }
  return Object.keys(out).length ? out : null;
}
/** The rates of the super table (untrusted). */
export function cleanRates(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list.slice(0, 64) : []) {
    if (!r || typeof r !== 'object' || !KEY_RE.test(String(r.key)) || out.some((x) => x.key === r.key)) continue;
    const rows = [];
    for (const q of Array.isArray(r.rows) ? r.rows.slice(0, MAX_RATE_ROWS) : []) {
      if (!q || !fin(q.sta) || !fin(q.v) || Math.abs(q.v) > MAX_SLOPE || Math.abs(q.sta) > 1e9) continue;
      const e = { sta: q.sta, v: q.v };
      if (q.tr === 'curve' || q.tr === 'hold') e.tr = q.tr;
      rows.push(e);
    }
    rows.sort((a, b) => a.sta - b.sta);
    const keep = rows.filter((q, i) => !i || q.sta - rows[i - 1].sta > 1e-9);   // one row per station (the first wins)
    if (!keep.length) continue;
    const nm = str(r.name, 60);
    const rec = { key: r.key, ...(nm ? { name: nm } : {}), rows: keep };
    out.push(rec);
    if (out.length >= MAX_RATES) break;
  }
  return out.length ? out : null;
}
export function cleanPc(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rates = cleanRates(raw.rates);
  return rates ? { rates } : null;
}

// ------------------------------------------------------------------------------------------------- the super table as a file of its own
/** The super elevation table as CSV, one row per station: rate,name,station,slope_percent,transition. Stations in the alignment's stationing. */
export function ratesToCsv(rates) {
  const q = (s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const out = ['rate,name,station,slope_percent,transition'];   // i18n-ignore: file columns
  for (const r of rates || []) for (const row of r.rows) out.push([r.key, q(r.name || ''), String(row.sta), String(Math.round(row.v * 1e8) / 1e6), row.tr || 'linear'].join(','));
  return out.join('\n') + '\n';
}
/** A CSV table (untrusted) → rates, or null when it holds none. Rows of a rate are put in station order. */
export function ratesFromCsv(text) {
  const by = new Map();
  const lines = String(text ?? '').slice(0, 2e6).split(/\r?\n/);
  for (const line of lines.slice(1)) {
    const f = [];
    for (const m of line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)) { f.push(m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]); if (!m[2]) break; }
    const [key, name, sta, pct, tr] = f.map((x) => x.trim());
    if (!key || sta === '' || pct === '' || sta === undefined || pct === undefined) continue;
    let r = by.get(key);
    if (!r) by.set(key, (r = { key, ...(name ? { name } : {}), rows: [] }));
    r.rows.push({ sta: Number(sta), v: Number(pct) / 100, ...(tr && tr !== 'linear' ? { tr } : {}) });
  }
  for (const r of by.values()) r.rows.sort((a, b) => a.sta - b.sta);
  return cleanRates([...by.values()]);
}

// ------------------------------------------------------------------------------------------------- the super table
/** The cross slope of one rate at a station (rise / run toward the right); null with no rows. */
export function rateValueAt(rate, sta) {
  const R = rate?.rows || [];
  if (!R.length) return null;
  if (sta <= R[0].sta) return R[0].v;
  if (sta >= R[R.length - 1].sta) return R[R.length - 1].v;
  let i = 0;
  while (R[i + 1].sta < sta) i++;
  const a = R[i], b = R[i + 1], u = (sta - a.sta) / (b.sta - a.sta);
  if (b.tr === 'hold') return sta < b.sta ? a.v : b.v;
  const w = b.tr === 'curve' ? u * u * (3 - 2 * u) : u;
  return a.v + (b.v - a.v) * w;
}
/** Every station a rate table names (a corridor puts a section on each). */
export function rateStations(pc) {
  const out = [];
  for (const r of pc?.rates || []) for (const q of r.rows) out.push(q.sta);
  return out;
}

// ------------------------------------------------------------------------------------------------- control sources
/** The corridor's own alignment: plain station and offset. */
class SelfSource {
  constructor() { this.kind = 'self'; this.name = ''; }
  at(sec) { return { t: 0, z: sec.z0, sta: sec.sta }; }
  stations() { return []; }
}
/** An offset alignment whose parent is the corridor's alignment: asked by the corridor's station (exact). */
class ParentOffsetSource {
  constructor(oa, name) { this.kind = 'offset'; this.oa = oa; this.name = name; }
  at(sec) {
    const oa = this.oa;
    if (!oa?.ok) return { why: 'gone' };
    const r = oa.atParentStation(sec.sta);
    if (!r || r.outside) return { why: 'range' };
    return { t: r.off, z: fin(r.z) ? r.z : null, sta: r.sta };
  }
  stations() { return this.oa?.ok ? [this.oa.S0, this.oa.S1] : []; }
}
/** Any other alignment (an alignment, or an offset alignment of another parent): the section line is cut with it. */
class LineSource {
  /** line = { start, end, pointAt(sta) → { x, y, dir }, elevationAt(sta) → z | null } (own stationing) */
  constructor(kind, name, line) { this.kind = kind; this.name = name; this.line = line; this._s = null; }
  stations() { return []; }
  _samples() {
    if (this._s) return this._s;
    const L = this.line, len = L.end - L.start, N = Math.min(20000, Math.max(200, Math.ceil(len)));
    const xs = new Float64Array(N + 1), ys = new Float64Array(N + 1);
    for (let k = 0; k <= N; k++) { const q = L.pointAt(L.start + (len * k) / N); xs[k] = q.x; ys[k] = q.y; }
    return (this._s = { N, xs, ys, len });
  }
  at(sec, natSigned) {
    const L = this.line;
    if (!L || !(L.end - L.start > 1e-9)) return { why: 'gone' };
    const { N, xs, ys, len } = this._samples();
    const fx = Math.cos(sec.dir), fy = Math.sin(sec.dir), rx = sec.rx, ry = sec.ry;
    const nAt = (x, y) => (x - sec.px) * fx + (y - sec.py) * fy;   // along the corridor's stationing: 0 on the section line
    const found = [];
    let n0 = nAt(xs[0], ys[0]);
    for (let k = 1; k <= N; k++) {
      const n1 = nAt(xs[k], ys[k]);
      if ((n0 <= 0 && n1 >= 0 && !(n0 === 0 && n1 === 0)) || (n0 >= 0 && n1 <= 0 && !(n0 === 0 && n1 === 0))) found.push(k);
      n0 = n1;
    }
    if (!found.length) return { why: 'range' };
    let best = null;
    for (const k of found) {
      let lo = L.start + (len * (k - 1)) / N, hi = L.start + (len * k) / N;
      const sgn = nAt(xs[k - 1], ys[k - 1]) < 0 ? -1 : 1;
      let s = (lo + hi) / 2;
      const nl = nAt(xs[k - 1], ys[k - 1]), nh = nAt(xs[k], ys[k]);
      if (Math.abs(nl) < 1e-12) s = lo;
      else if (Math.abs(nh) < 1e-12) s = hi;
      else {
        for (let i = 0; i < 70; i++) {
          s = (lo + hi) / 2;
          const q = L.pointAt(s), v = nAt(q.x, q.y);
          if ((v < 0 ? -1 : 1) === sgn) lo = s; else hi = s;
        }
        s = (lo + hi) / 2;
      }
      const q = L.pointAt(s), t = (q.x - sec.px) * rx + (q.y - sec.py) * ry;
      if (!best || Math.abs(t - natSigned) < Math.abs(best.t - natSigned)) best = { t, s };
    }
    const z = L.elevationAt ? L.elevationAt(best.s) : null;
    return { t: best.t, z: fin(z) ? z : null, sta: best.s };
  }
}

/**
 * Resolve a use's controls to sources. env = { alignmentId (the corridor's), alignmentOf(id), offsetOf(id) }. A control alignment
 * that is not there any more resolves to src null with gone: true (it falls back and says so).
 */
export function resolveCtl(ctl, env) {
  const out = {}, cache = new Map();
  const srcOf = (id) => {
    if (cache.has(id)) return cache.get(id);
    let s = null;
    if (!id || id === env.alignmentId) s = new SelfSource();
    else if (id.startsWith('oa')) {
      const o = env.offsetOf?.(id);
      if (o?.oa) {
        if (o.oa.parent === env.alignmentId) s = new ParentOffsetSource(o.oa, o.name);
        else if (o.oa.ok) { const a = o.oa; s = new LineSource('offset', o.name, { start: a.start, end: a.end, pointAt: (x) => a.pointAt(x), elevationAt: (x) => a.elevationAt(x) }); }
        else s = new ParentOffsetSource(o.oa, o.name);   // not ok: says 'gone' at every station
      }
    } else {
      const a = env.alignmentOf?.(id);
      if (a?.al?.ok) { const al = a.al, pr = a.prof?.ok ? a.prof : null; s = new LineSource('alignment', a.name, { start: al.start, end: al.end, pointAt: (x) => al.pointAt(x), elevationAt: (x) => (pr ? pr.elevationAt(x) : null) }); }
    }
    cache.set(id, s);
    return s;
  };
  for (const [code, spec] of Object.entries(ctl || {})) {
    const e = { spec, src: null, srcId: spec.a?.src || '', srcName: '', gone: false };
    if (spec.a) { e.src = srcOf(spec.a.src); e.gone = !e.src; e.srcName = e.src?.name || ''; }
    out[code] = e;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the evaluator
export const newLog = () => new Map();
const entry = (log, key, init) => { let e = log.get(key); if (!e) { e = { ...init, n: 0, used: 0, fb: [], nfb: 0, why: {}, minRate: Infinity, maxRate: -Infinity }; log.set(key, e); } return e; };
const fallback = (e, sta, why) => { e.nfb++; e.why[why] = (e.why[why] || 0) + 1; if (e.fb.length < 6) e.fb.push(sta); };
/**
 * The evaluator for ONE side of ONE section.
 *   sec = { sta, px, py, dir, rx, ry (the unit vector to the right), sx (−1 left, +1 right), z0 (the profile's elevation), side, region, use }
 *   log = a Map the corridor shares across stations (newLog()).
 * Returns control(q, nat {o, z}, base, pts) for templates.evalTemplate; null when nothing applies.
 */
export function makeControl({ resolved, rates, sec, log, tplId = '' }) {
  if (!resolved || !Object.keys(resolved).length) return null;
  return (q, nat, base, pts) => {
    const r = resolved[q.code];
    if (!r || !CONTROL_KINDS.has(q.kind)) return null;
    const out = {}, sx = sec.sx;
    const key = sec.side + '|' + sec.region + '|' + sec.use + '|' + q.code;
    const init = { side: sec.side, region: sec.region, use: sec.use, code: q.code, tpl: tplId };
    let mark = '';
    const a = r.spec.a;
    if (a) {
      const e = entry(log, key + '|a', { ...init, type: 'a', hz: !!a.hz, vt: !!a.vt, src: r.srcId, srcName: r.srcName, ho: a.ho || 0, vo: a.vo || 0 });
      e.n++;
      const c = r.src ? r.src.at(sec, sx * nat.o) : { why: 'gone' };
      if (c.why) { if (a.hz) fallback(e, sec.sta, c.why); else if (a.vt) fallback(e, sec.sta, c.why); }
      else {
        let ok = true;
        if (a.hz) {
          const o = sx * (c.t + (a.ho || 0));
          if (o < -1e-9) { fallback(e, sec.sta, 'side'); ok = false; } else { out.o = o; mark = 'a'; }
        }
        if (a.vt) {
          if (c.z === null || c.z === undefined) { fallback(e, sec.sta, 'noz'); ok = false; } else { out.z = c.z + (a.vo || 0); mark = 'a'; }
        }
        if (ok) e.used++;
      }
    }
    const s = r.spec.s;
    if (s) {
      const e = entry(log, key + '|s', { ...init, type: 's', rate: s.rate, ref: s.ref || 'CL' });
      e.n++;
      const rate = (rates || []).find((x) => x.key === s.rate), slope = rate ? rateValueAt(rate, sec.sta) : null;
      const ref = (s.ref || 'CL') === 'CL' ? { o: 0, z: sec.z0 } : pts.get(s.ref);
      if (slope === null) fallback(e, sec.sta, 'norate');
      else if (!ref || !fin(ref.z)) fallback(e, sec.sta, 'noref');
      else {
        const o = out.o !== undefined ? out.o : nat.o;
        out.z = ref.z + slope * sx * (o - ref.o);
        mark = mark ? 'as' : 's';
        e.used++; e.minRate = Math.min(e.minRate, slope); e.maxRate = Math.max(e.maxRate, slope);
      }
    }
    if (out.o === undefined && out.z === undefined) return null;
    out.mark = mark;
    return out;
  };
}
/** The log as rows for the report (info.controls): sorted by side, region, use, code. */
export function logRows(log) {
  const rows = [...log.values()].map((e) => ({ ...e, minRate: e.minRate === Infinity ? null : e.minRate, maxRate: e.maxRate === -Infinity ? null : e.maxRate }));
  rows.sort((p, q) => (p.side < q.side ? -1 : p.side > q.side ? 1 : p.region - q.region || String(p.use).localeCompare(String(q.use)) || p.code.localeCompare(q.code) || p.type.localeCompare(q.type)));
  return rows;
}
