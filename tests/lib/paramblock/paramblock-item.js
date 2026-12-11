/* SPDX-License-Identifier: Apache-2.0 */
/**
 * paramblock-item.js — a parametric block worked out on the Library item itself (0.12 PB.2). DOM-free. CANONICAL COPY in lib/paramblock/;
 * hosts carry byte-identical copies (node tools/paramblock/sync.mjs <host>). It imports only ./paramblock.js and ./expr.js.
 *
 * For a host that places a Library item as it is (BimCraft: one element with a plan drawing and a body; any app that only draws the plan):
 * the person sets the block's values BEFORE it is placed, and the host places the item those values give. Nothing of the host's own
 * geometry is needed: the actions run on the item's plan objects (millimetres, degrees; line, circle, arc, poly, text, point, ellipse, hatch).
 * CadCraft keeps the block live after placing instead (blockparams.js); both run the same actions (paramblock.js), so both draw the same shape.
 *
 *   dynamicOf(item)                      → { params, vis, acts, grips, tables } cleaned, or null when the item is not a parametric block
 *   dynamicValues(dyn, vals)             → { values: Map(name → number), errors: [names with no value] }   vals: { name: number | formula text }
 *   dynamicStates(dyn, values, chosen)   → { [visibility name]: state name }
 *   dynamicFields(dyn, vals, chosen)     → what a form shows, in order:
 *        [{ kind: 'table', name, rows: [names], value (row name | '') } | { kind: 'state', name, states: [names], value } |
 *         { kind: 'number' | 'list' | 'yesno', name, note, value, min?, max?, step?, list?, worked (true: it comes from a formula) }]
 *   fitDynamicValue(dyn, name, v)        → the nearest value the parameter takes
 *   tableChoice(dyn, tableName, rowName) → { name: number } the values that row sets, or null
 *   configureItem(item, { vals, vis })   → { ok, item (no `dynamic`; `connectors` worked out at the values when it has any (MW.447); its plan and its width and depth are what the values give), values: { name: number },
 *                                            states, changed: [names set away from their default], label ('Width 2400, Depth 900' | ''), id ('pb-…'), problems }
 */
import { cleanDyn, cleanValueSet, applyActs, valueOf, fitValue, tableRow, tableValues, sinCos, sinCosDeg, atan2 } from './paramblock.js';   // sinCos / atan2: the same bits in every engine (PB.1 review P8)
import { parse, formatNumber } from './expr.js';
import { resolveConnectors, readyConnectors } from './connectors.js';   // 0.14 MW.447: connectors follow the sizes

const KINDS = ['number', 'length', 'angle', 'count', 'yesno'];
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const LIMITS = Object.freeze({ params: 200, vis: 20, states: 64, expr: 400, label: 64, entities: 50000 });
const fin = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12;
const txt = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const isKey = (k) => Number.isInteger(k) && k >= 0 && k <= 1e9;

// -------------------------------------------------------------------------------------------------------- reading the item's section

/** The item's `dynamic` section, cleaned (untrusted data: what is not sound is dropped), or null. Never throws. */
export function dynamicOf(item) {
  const d = item?.dynamic;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const params = [], names = new Set();
  for (const p of (Array.isArray(d.params) ? d.params : []).slice(0, LIMITS.params)) {
    if (!p || typeof p.name !== 'string' || !NAME_RE.test(p.name) || names.has(p.name) || typeof p.expr !== 'string' || p.expr.length > LIMITS.expr || !parse(p.expr).ok) continue;
    const q = { name: p.name, expr: p.expr };
    if (KINDS.includes(p.kind) && p.kind !== 'number') q.kind = p.kind;
    if (p.note) q.note = txt(p.note, 200);
    Object.assign(q, cleanValueSet(p));
    params.push(q); names.add(p.name);
  }
  if (!params.length) return null;
  const vis = [], seen = new Set();
  for (const v of (Array.isArray(d.vis) ? d.vis : []).slice(0, LIMITS.vis)) {
    const name = txt(v?.name, LIMITS.label);
    if (!name || seen.has(name.toLowerCase())) continue;
    const objects = [...new Set((Array.isArray(v.objects) ? v.objects : []).filter(isKey))];
    const own = new Set(objects), states = [], st = new Set();
    for (const s of (Array.isArray(v.states) ? v.states : []).slice(0, LIMITS.states)) {
      const sn = txt(s?.name, LIMITS.label);
      if (!sn || st.has(sn.toLowerCase())) continue;
      st.add(sn.toLowerCase());
      const one = { name: sn, show: [...new Set((Array.isArray(s.show) ? s.show : []).filter((k) => own.has(k)))] };
      if (fin(s.when)) one.when = s.when;
      states.push(one);
    }
    if (!states.length) continue;
    seen.add(name.toLowerCase());
    const q = { name, objects, states };
    if (typeof v.expr === 'string' && v.expr.trim() && v.expr.length <= LIMITS.expr && parse(v.expr, [...names]).ok) q.expr = v.expr.trim();
    if (typeof v.def === 'string' && states.some((s) => s.name === v.def)) q.def = v.def;
    vis.push(q);
  }
  const dyn = cleanDyn(d, [...names], vis.map((v) => v.name));
  return { params, vis, acts: dyn.acts, grips: dyn.grips, tables: dyn.tables };
}

/** Every parameter's value: the person's own (`vals`: a number, or a formula) where given, else its formula's. */
export function dynamicValues(dyn, vals = null) {
  const values = new Map(), src = new Map();
  for (const p of dyn.params) {
    const own = vals && Object.prototype.hasOwnProperty.call(vals, p.name) ? vals[p.name] : undefined;
    if (fin(own)) values.set(p.name, own);
    else src.set(p.name, typeof own === 'string' && own.trim() && own.length <= LIMITS.expr && parse(own, dyn.params.map((q) => q.name)).ok ? own : p.expr);
  }
  for (let pass = 0; pass <= dyn.params.length && src.size; pass++) {   // a formula may name parameters listed after it
    let any = false;
    for (const [name, expr] of [...src]) { const v = valueOf(expr, values); if (fin(v)) { values.set(name, v); src.delete(name); any = true; } }
    if (!any) break;
  }
  return { values, errors: [...src.keys()] };
}

/** The state each visibility parameter shows: its formula's when it has one, else the person's choice, else its default, else its first. */
export function dynamicStates(dyn, values, chosen = null) {
  const out = {};
  for (const v of dyn.vis) {
    const pick = (n) => v.states.find((s) => s.name === n) || null;
    let st = null;
    if (v.expr) {
      const n = valueOf(v.expr, values);
      if (fin(n)) st = v.states.find((s) => fin(s.when) && Math.abs(s.when - n) < 1e-9) || (!v.states.some((s) => fin(s.when)) && Math.abs(n - Math.round(n)) < 1e-9 ? v.states[Math.round(n) - 1] : null) || null;
    } else st = pick(chosen && chosen[v.name]);
    out[v.name] = (st || pick(v.def) || v.states[0]).name;
  }
  return out;
}

export const fitDynamicValue = (dyn, name, v) => fitValue(dyn.params.find((p) => p.name === name), v);

/** What choosing a size table's row sets, as numbers: { name: number }, or null. */
export function tableChoice(dyn, tableName, rowName) {
  const tb = dyn.tables.find((t) => t.name === tableName), row = tb && tableValues(tb, rowName);
  if (!row) return null;
  const base = dynamicValues(dyn).values, out = {};
  for (const [name, expr] of Object.entries(row)) { const v = valueOf(expr, base); if (!fin(v)) return null; out[name] = v; }
  return out;
}

/** The fields a form shows for this block, with what each holds now. */
export function dynamicFields(dyn, vals = null, chosen = null) {
  const { values } = dynamicValues(dyn, vals), states = dynamicStates(dyn, values, chosen), out = [];
  for (const tb of dyn.tables) out.push({ kind: 'table', name: tb.name, rows: tb.rows.map((r) => r.name), value: tableRow(tb, values)?.name ?? '' });
  for (const v of dyn.vis) if (!v.expr) out.push({ kind: 'state', name: v.name, states: v.states.map((s) => s.name), value: states[v.name] });
  for (const p of dyn.params) {
    const worked = parse(p.expr).uses?.length > 0;
    const f = { kind: p.kind === 'yesno' ? 'yesno' : Array.isArray(p.list) && p.list.length ? 'list' : 'number', name: p.name, note: p.note || '', value: values.get(p.name), worked, type: p.kind || 'number' };
    for (const k of ['min', 'max', 'step', 'list']) if (p[k] !== undefined) f[k] = p[k];
    out.push(f);
  }
  return out;
}

// -------------------------------------------------------------------------------------------------------- the item's plan objects (paramblock.js ops)

const X = (e) => (e.x ?? e.cx), Y = (e) => (e.y ?? e.cy);
const setXY = (e, x, y) => ('cx' in e && !('x' in e) ? { ...e, cx: x, cy: y } : { ...e, x, y });
const norm360 = (a) => { const r = ((a % 360) + 360) % 360; return Number(r.toFixed(9)); };
const D2R = Math.PI / 180;
const ptOf = (p) => (Array.isArray(p) ? { x: p[0], y: p[1], b: p[2] || 0 } : { x: p?.x, y: p?.y, b: p?.b || 0 });
const ptBack = (p) => (p.b ? [p.x, p.y, p.b] : [p.x, p.y]);
const loopsOf = (e) => (e.loops || []).map((l) => (Array.isArray(l[0]) ? l.flat() : l.slice()));

/** e put through the affine m = [a, b, c, d, tx, ty] (x' = a x + c y + tx, y' = b x + d y + ty): a move, a turn, an even scale or a mirror. */
function tx(e, m) {
  const P = (x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  const det = m[0] * m[3] - m[1] * m[2], s = Math.sqrt(Math.abs(det)), flip = det < 0, rot = atan2(m[1], m[0]) / D2R;
  switch (e.type) {
    case 'line': { const a = P(e.x1, e.y1), b = P(e.x2, e.y2); return { ...e, x1: a.x, y1: a.y, x2: b.x, y2: b.y }; }
    case 'point': { const a = P(X(e), Y(e)); return setXY(e, a.x, a.y); }
    case 'circle': { const c = P(X(e), Y(e)); return { ...setXY(e, c.x, c.y), r: e.r * s }; }
    case 'arc': {
      const cx = X(e), cy = Y(e), c = P(cx, cy);
      const end = (a) => { const [sa, ca] = sinCosDeg(a); const q = P(cx + e.r * ca, cy + e.r * sa); return atan2(q.y - c.y, q.x - c.x) / D2R; };
      const a0 = end(e.a0), a1 = end(e.a1);
      return { ...setXY(e, c.x, c.y), r: e.r * s, a0: norm360(flip ? a1 : a0), a1: norm360(flip ? a0 : a1) };
    }
    case 'poly': return { ...e, pts: (e.pts || []).map((p0) => { const p = ptOf(p0), q = P(p.x, p.y); return ptBack({ x: q.x, y: q.y, b: flip ? -p.b : p.b }); }) };
    case 'text': {
      const a = P(e.x, e.y), [sr, cr] = sinCosDeg(e.rot || 0), d = { x: m[0] * cr + m[2] * sr, y: m[1] * cr + m[3] * sr };
      return { ...e, x: a.x, y: a.y, h: (e.h || 100) * s, rot: flip ? norm360(atan2(d.y, d.x) / D2R + 180) : norm360((e.rot || 0) + rot) };   // a mirrored text stays readable
    }
    case 'ellipse': {
      const c = P(X(e), Y(e)), mx = m[0] * e.mx + m[2] * e.my, my = m[1] * e.mx + m[3] * e.my;
      const o = { ...setXY(e, c.x, c.y), mx, my };
      if (flip && fin(e.t0) && fin(e.t1)) { o.t0 = norm360(-e.t1); o.t1 = norm360(-e.t0); }
      return o;
    }
    case 'hatch': return { ...e, loops: loopsOf(e).map((l) => { const o = l.slice(); for (let i = 0; i + 1 < l.length; i += 2) { const q = P(l[i], l[i + 1]); o[i] = q.x; o[i + 1] = q.y; } return o; }) };
    default: return e;
  }
}
const about = (cx, cy, a, b, c, d) => [a, b, c, d, cx - a * cx - c * cy, cy - b * cx - d * cy];
const SET_FIELDS = { line: ['x1', 'y1', 'x2', 'y2'], circle: ['cx', 'cy', 'r'], arc: ['cx', 'cy', 'r', 'a0', 'a1'], text: ['x', 'y', 'h', 'rot'], point: ['x', 'y'] };

/** How a Library item's plan objects move, turn and stretch. The field names of `set` are the ones every host uses (cx, cy for a centre). */
export const ITEM_OPS = {
  key: (e) => e._k,
  move: (e, dx, dy) => tx(e, [1, 0, 0, 1, dx, dy]),
  rotate: (e, r, cx, cy, deg) => { const [sn, c] = Number.isFinite(deg) ? sinCosDeg(deg) : sinCos(r); return tx(e, about(cx, cy, c, sn, -sn, c)); },
  scale: (e, s, cx, cy) => tx(e, about(cx, cy, s, 0, 0, s)),
  mirror(e, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy, a = (dx * dx - dy * dy) / L, b = 2 * dx * dy / L;
    return tx(e, about(x0, y0, a, b, b, -a));
  },
  stretch(e, inside, dx, dy) {
    switch (e.type) {
      case 'line': {
        const a = inside({ x: e.x1, y: e.y1 }), b = inside({ x: e.x2, y: e.y2 });
        return a || b ? { ...e, ...(a ? { x1: e.x1 + dx, y1: e.y1 + dy } : {}), ...(b ? { x2: e.x2 + dx, y2: e.y2 + dy } : {}) } : null;
      }
      case 'poly': {
        let any = false;
        const pts = (e.pts || []).map((p0) => { const p = ptOf(p0); if (!inside(p)) return p0; any = true; return ptBack({ x: p.x + dx, y: p.y + dy, b: p.b }); });
        return any ? { ...e, pts } : null;
      }
      case 'hatch': {
        let any = false;
        const loops = loopsOf(e).map((l) => { const o = l.slice(); for (let i = 0; i + 1 < l.length; i += 2) if (inside({ x: l[i], y: l[i + 1] })) { o[i] += dx; o[i + 1] += dy; any = true; } return o; });
        return any ? { ...e, loops } : null;
      }
      case 'circle': case 'arc': case 'ellipse': case 'text': case 'point': return inside({ x: X(e), y: Y(e) }) ? tx(e, [1, 0, 0, 1, dx, dy]) : null;
      default: return null;
    }
  },
  set(e, f) {
    if (e.type === 'poly') {
      const pts = (e.pts || []).map(ptOf);
      let any = false;
      for (const [name, v] of Object.entries(f)) { const m = /^([xyb])(\d{1,5})$/.exec(name), p = m && pts[+m[2]]; if (!p) continue; p[m[1]] = v; any = true; }
      return any ? { ...e, pts: pts.map(ptBack) } : null;
    }
    let out = { ...e }, any = false;
    for (const name of SET_FIELDS[e.type] || []) {
      const v = f[name];
      if (v === undefined) continue;
      if ((name === 'r' || name === 'h') && !(v > 0)) return null;
      if (name === 'cx') out = setXY(out, v, Y(out)); else if (name === 'cy') out = setXY(out, X(out), v);
      else out[name] = name === 'a0' || name === 'a1' || name === 'rot' ? norm360(v) : v;
      any = true;
    }
    return any ? out : null;
  },
  label: (e, s) => (e.type === 'text' && s ? { ...e, value: s } : null),
};

/** The plan objects' extent: { minX, minY, maxX, maxY } or null (curves by their points along them). */
export function planExtent(entities) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { if (!fin(x) || !fin(y)) return; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  const sweep = (cx, cy, r, a0, a1) => { let s = a1 - a0; if (s <= 0) s += 360; for (let i = 0; i <= 24; i++) { const a = (a0 + s * i / 24) * D2R; add(cx + r * Math.cos(a), cy + r * Math.sin(a)); } };
  for (const e of entities || []) {
    switch (e?.type) {
      case 'line': add(e.x1, e.y1); add(e.x2, e.y2); break;
      case 'circle': add(X(e) - e.r, Y(e) - e.r); add(X(e) + e.r, Y(e) + e.r); break;
      case 'arc': sweep(X(e), Y(e), e.r, e.a0, e.a1); break;
      case 'poly': {
        const pts = (e.pts || []).map(ptOf), n = pts.length;
        pts.forEach((p, i) => {
          add(p.x, p.y);
          const q = pts[(i + 1) % n];
          if (!p.b || (!e.closed && i === n - 1)) return;
          const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, h = p.b / 2;   // the middle of the arc: half the chord times the bulge, to the right of the way it runs
          add(mx + (q.y - p.y) * h, my - (q.x - p.x) * h);
        });
        break;
      }
      case 'ellipse': { const L = Math.hypot(e.mx, e.my); add(X(e) - L, Y(e) - L); add(X(e) + L, Y(e) + L); break; }
      case 'hatch': for (const l of loopsOf(e)) for (let i = 0; i + 1 < l.length; i += 2) add(l[i], l[i + 1]); break;
      case 'point': case 'text': add(X(e), Y(e)); break;
      default: break;
    }
  }
  return x0 <= x1 && y0 <= y1 ? { minX: x0, minY: y0, maxX: x1, maxY: y1 } : null;
}

// -------------------------------------------------------------------------------------------------------- the item a set of values gives

const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const round = (e) => { const o = {}; for (const [k, v] of Object.entries(e)) o[k] = typeof v === 'number' ? r6(v) : k === 'pts' ? v.map((p) => p.map(r6)) : k === 'loops' ? v.map((l) => l.map(r6)) : v; return o; };

/**
 * The Library item the values give: the same item with no `dynamic` section, its plan drawn at those values and its width and depth
 * measured from that plan. A body that is a box follows the plan's extent; a mesh body is left as it is (said in `problems`).
 */
/**
 * The item's dynamic.text (PB.1 review): Map(plan index → { x, y, ha, va, wf, ww?, ls?, s?, more? }) with `skip` (the line copies of a multi-line
 * text that an app reading this section leaves out). Bad entries are left out.
 */
function textPlaces(d) {
  const m = new Map();
  for (const x of Array.isArray(d?.text) ? d.text.slice(0, 2000) : []) {
    if (!x || typeof x !== 'object' || !Number.isInteger(x.key) || x.key < 0 || !fin(x.x) || !fin(x.y)) continue;
    const o = { x: x.x, y: x.y, ha: ['left', 'center', 'right'].includes(x.ha) ? x.ha : 'left', va: ['baseline', 'bottom', 'middle', 'top'].includes(x.va) ? x.va : 'baseline', wf: fin(x.wf) && x.wf >= 0.01 && x.wf <= 100 ? x.wf : 1 };
    if (typeof x.text === 'string' && x.text.trim()) o.s = x.text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, 4000);
    if (fin(x.ww) && x.ww > 0) o.ww = x.ww;
    if (fin(x.ls) && x.ls >= 0.25 && x.ls <= 4) o.ls = x.ls;
    if (Array.isArray(x.more)) o.more = x.more.filter((k) => Number.isInteger(k) && k >= 0 && k !== x.key).slice(0, 500);
    m.set(x.key, o);
  }
  m.skip = new Set([...m.values()].flatMap((o) => (o.s && o.more ? o.more : [])));
  return m;
}
const LINE_SPACING = 5 / 3;   // × the height, baseline to baseline (CadCraft's, AutoCAD's MTEXT default)
/** Words wrapped to `ww` (a word longer than the width stands alone), as CadCraft wraps multi-line text. */
function wrapWords(line, ww, W) {
  if (!(ww > 0) || W(line) <= ww) return [line];
  const out = [];
  let cur = '';
  for (const word of line.split(' ')) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && W(next) > ww) { out.push(cur); cur = word; } else cur = next;
  }
  out.push(cur);
  return out;
}
/**
 * An aligned text worked on by the actions (its own point, its alignment, maybe several lines) → plan texts, each left and on its baseline,
 * the form the item format holds. `textWidth(s, h, wf)` is the host's measure (CadCraft's and BimCraft's font.js); without one, an estimate.
 */
function alignedToPlan(e, textWidth) {
  const t = e._al, h = e.h > 0 ? e.h : 100, sc = t.h0 > 0 ? h / t.h0 : 1, wf = t.wf;
  const W = (s) => { const v = textWidth ? textWidth(s, h, wf) : null; return fin(v) && v >= 0 ? v : String(s).length * 0.6 * h * wf; };
  const lines = String(e.value ?? '').split('\n').flatMap((l) => wrapWords(l, t.ww ? t.ww * sc : 0, W));
  const LS = LINE_SPACING * (t.ls || 1), H = h + (lines.length - 1) * h * LS;
  const top = t.va === 'top' ? 0 : t.va === 'middle' ? H / 2 : t.va === 'bottom' ? H : h;
  const [sn, c] = sinCosDeg(e.rot || 0);
  const { _al, _k, ...rest } = e;
  void _al; void _k;
  const out = [];
  lines.forEach((l, j) => {
    if (!l.trim()) return;
    const w = W(l), fx = t.ha === 'center' ? -w / 2 : t.ha === 'right' ? -w : 0, by = top - h - j * h * LS;
    out.push({ ...rest, x: e.x + fx * c - by * sn, y: e.y + fx * sn + by * c, value: l.slice(0, 500) });
  });
  return out;
}

/**
 * opts.textWidth(s, h, wf) → the width of a line of text in item units: the host's font measure. With it, a centred or right-aligned label (and
 * multi-line text) whose words change keeps its place exactly; without it the width is estimated.
 */
export function configureItem(item, { vals = null, vis = null } = {}, { textWidth = null } = {}) {
  const dyn = dynamicOf(item);
  if (!dyn) return { ok: false, item, values: {}, states: {}, changed: [], label: '', id: '', problems: ['not-parametric'] };
  const { values, errors } = dynamicValues(dyn, vals), states = dynamicStates(dyn, values, vis);
  const base = dynamicValues(dyn).values;
  const hidden = new Set();
  for (const v of dyn.vis) { const on = new Set(v.states.find((s) => s.name === states[v.name]).show); for (const k of v.objects) if (!on.has(k)) hidden.add(k); }
  // PB.1 review: a text with a place in dynamic.text is worked on at its own point with its alignment (and its whole text), then written back
  const places = textPlaces(item.dynamic);
  const src = (Array.isArray(item.plan?.entities) ? item.plan.entities : []).slice(0, LIMITS.entities).map((e, i) => {
    const t = e && e.type === 'text' ? places.get(i) : null;
    return t ? { ...e, _k: i, x: t.x, y: t.y, ...(t.s ? { value: t.s } : {}), _al: { ...t, h0: e.h } } : { ...e, _k: i };
  }).filter((e) => !hidden.has(e._k) && !places.skip.has(e._k));
  const r = applyActs({ acts: dyn.acts }, src, values, ITEM_OPS);
  const entities = r.parts.flatMap((e) => (e._al ? alignedToPlan(e, textWidth) : [(() => { const c = { ...e }; delete c._k; return c; })()])).map(round);
  const changed = dyn.params.filter((p) => { const a = values.get(p.name), b = base.get(p.name); return fin(a) && fin(b) && Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); }).map((p) => p.name);
  const own = changed.filter((n) => !(parse(dyn.params.find((p) => p.name === n).expr).uses?.length > 0));   // what the person set, not what follows from it
  const defStates = dynamicStates(dyn, base, null), stateWords = dyn.vis.filter((v) => !v.expr && states[v.name] !== defStates[v.name]).map((v) => states[v.name]);
  const label = [...stateWords, ...own.map((n) => n + ' ' + formatNumber(Number(values.get(n).toPrecision(10))))].join(', ').slice(0, 120);
  const out = { ...item, plan: { ...(item.plan || {}), entities } };
  // 0.14 MW.447: the block's connectors (its own `dynamic.connectors`, or a top-level list, or the ones we give the starter blocks), worked out at these values
  const rawConn = Array.isArray(item.dynamic?.connectors) ? item.dynamic.connectors : Array.isArray(item.connectors) ? item.connectors : readyConnectors(item);
  const conn = rawConn ? resolveConnectors(rawConn, values) : [];
  delete out.dynamic;
  if (conn.length) out.connectors = conn; else delete out.connectors;
  const ext = planExtent(entities), params = { ...(item.params || {}) };
  if (ext) { params.width = r6(ext.maxX - ext.minX); params.depth = r6(ext.maxY - ext.minY); }
  out.params = params;
  const problems = [...errors.map((n) => 'no-value:' + n), ...r.problems.map((p) => 'action:' + (p.i + 1))];
  if (ext && item.body && item.body.type === 'box' && fin(item.body.h)) out.body = { ...item.body, x: r6(ext.minX), y: r6(ext.minY), w: params.width, d: params.depth };
  else if (item.body && changed.length) problems.push('body-kept');
  const all = {};
  for (const p of dyn.params) if (fin(values.get(p.name))) all[p.name] = r6(values.get(p.name));
  const id = label ? 'pb-' + fnv(JSON.stringify([all, states])) : '';
  return { ok: !errors.length, item: out, values: all, states, changed, label, id, problems };
}
