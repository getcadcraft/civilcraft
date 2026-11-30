/* SPDX-License-Identifier: Apache-2.0 */
/**
 * roadstd.js: FX.367 (civilcraft#3 part 2). Check an alignment against a national road standard held as cited data. Host-free: no DOM, no app.
 *
 *   STANDARDS, standardById(id), categoryOf(std, catId)
 *   valueCitation(std, value) -> { doc, edition, page, pdf, table, section }     where a number comes from
 *   statusOf(std) -> { key: 'entered' | 'not-entered', date }                      the line the person is shown (words live in the app's lang file)
 *   crossfall(std, cat, R) -> percent | null     the standard's cross-fall at radius R (metres); inward positive, outward (normal) -2.5
 *   minTransitionLength(std, cat, R) -> metres | null
 *   checkAlignment({ std, cat, elements, curves, grades, toM }) -> [finding]
 *     elements: alignment.js elements (type line | arc | spiral, with r, len, io, tr, ccw); lengths in the project unit, toM = metres per unit
 *     curves:   profile.js curves (kind crest | sag, L, R or K, g1, g2, pvi, i);  grades: profile.js grades ({ from, to, g })
 *   finding = { rule, severity, msg: { key, vars }, value, req: { op, value, unit }, found: { value, unit }, cite, at: { sta } , part }
 *
 * Nothing here is a compliance statement: the registered professional decides (the status line says so).
 */
import { STANDARDS } from './data-fr.js';
export { STANDARDS };

export const standardById = (id) => STANDARDS.find((s) => s.id === id) || null;
export const categoryOf = (std, id) => std?.categories?.find((c) => c.id === id) || null;
export const countries = () => [...new Set(STANDARDS.map((s) => s.country))];

export function valueCitation(std, val) {
  const r = std?.refs?.[val?.ref];
  if (!r) return null;
  return { doc: std.code, edition: std.edition, page: r.page, pdf: r.pdf, ...(r.table ? { table: r.table } : {}), section: r.section || null };
}
export const statusOf = (std) => ({ key: std?.status === 'entered' ? 'entered' : 'not-entered', date: std?.entered || null });
export const citeText = (c) => (c ? c.doc + ' ' + c.edition + ', p. ' + c.page + (c.table ? ', ' + c.table : '') + (c.section ? ', section ' + c.section : '') : '');

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const m = (val) => (val && num(val.v) !== null ? val.v : null);

/** The cross-fall at radius R (metres) by the standard's own law: percent, inward positive. */
export function crossfall(std, cat, R) {
  const s = cat?.superelev;
  if (!s || !(R > 0)) return null;
  const rn = m(cat.rn), rm = s.rmEffective ? m(s.rmEffective) : m(cat.rm), d0 = m(s.normal);
  if (rn === null || rm === null || d0 === null) return null;
  if (s.kind === 'inv-r') {
    if (R >= rn) return d0;
    const a = m(s.atRn), b = m(s.atRm);
    if (R <= rm) return b;
    return a + (b - a) * (1 / R - 1 / rn) / (1 / rm - 1 / rn);
  }
  if (s.kind === 'lin-r') {
    const rdm = m(cat.rdm), a = m(s.atRdm), b = m(s.atRm);
    if (R >= rn) return d0;
    if (R >= rdm) return a;
    if (R <= rm) return b;
    return a + (b - a) * (rdm - R) / (rdm - rm);
  }
  return null;
}

/** The shortest transition in metres for an arc of radius R (metres), from the straight at normal cross-fall to the curve. */
export function minTransitionLength(std, cat, R) {
  const c = cat?.clothoid;
  if (!c || !(R > 0)) return null;
  const d0 = m(cat.superelev?.normal), d1 = crossfall(std, cat, R);
  if (d0 === null || d1 === null) return null;
  const dd = Math.abs(d1 - d0);
  return Math.max(...c.terms.map((t) => (t.form === 'dd' ? t.k * dd : t.form === 'r_over' ? R / t.k : t.form === 'r_pow' ? t.k * Math.pow(R, t.e) : 0)));
}

const find = (rule, severity, key, vars, req, found, cite, extra = {}) => ({ rule, severity, msg: { key, vars }, req, found, cite: citeText(cite), citeRef: cite, ...extra });
const dist = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0);

export function checkAlignment({ std, cat: catId, elements = [], curves = [], grades = [], toM = 1 } = {}) {
  const cat = typeof catId === 'string' ? categoryOf(std, catId) : catId;
  const out = [];
  if (!std || std.status !== 'entered' || !cat) return out;
  const cit = (val) => valueCitation(std, val);
  const rm = m(cat.rm), rn = m(cat.rn);
  const arcs = [];   // { i, r (m), ccw, before, after, sta }
  elements.forEach((e, i) => {
    if (e.type !== 'arc') return;
    const pv = elements[i - 1], nx = elements[i + 1];
    arcs.push({ i, e, r: e.r * toM, ccw: e.ccw, spiralBefore: pv && pv.type === 'spiral' ? pv : null, spiralAfter: nx && nx.type === 'spiral' ? nx : null, sta: e.sta });
  });
  const lim = (k) => (k.of === 'rn' ? rn : rm) * k.k;
  // 1 minimum radius
  if (rm !== null) for (const a of arcs) if (a.r < rm - 1e-9) out.push(find('rmin', 'warning', 'rdstd.rmin', { r: a.r.toFixed(1), min: rm, cat: cat.id }, { op: '>=', value: rm, unit: 'm' }, { value: a.r, unit: 'm' }, cit(cat.rm), { part: 'el' + (a.i + 1), at: { sta: a.sta } }));
  // 2 transitions
  if (cat.clothoid && rn !== null) {
    const below = lim(cat.clothoid.frame);
    for (const a of arcs) {
      if (!(a.r < below - 1e-9)) continue;
      const cite = { ...valueCitation(std, { ref: cat.clothoid.ref }) };
      const sp = [a.spiralBefore, a.spiralAfter];
      if (!sp[0] || !sp[1]) out.push(find('nospiral', 'warning', 'rdstd.nospiral', { r: a.r.toFixed(1), below: below.toFixed(0), n: sp[0] || sp[1] ? 1 : 2 }, { op: 'has', value: 2, unit: 'transitions' }, { value: (sp[0] ? 1 : 0) + (sp[1] ? 1 : 0), unit: 'transitions' }, cite, { part: 'el' + (a.i + 1), at: { sta: a.sta } }));
      const need = minTransitionLength(std, cat, a.r);
      for (const s of sp) {
        if (!s || s.io === 'cs') continue;
        const len = s.len * toM;
        if (need !== null && len < need - 1e-9) out.push(find('spirallen', 'warning', 'rdstd.spirallen', { r: a.r.toFixed(1), len: len.toFixed(1), need: need.toFixed(1) }, { op: '>=', value: need, unit: 'm' }, { value: len, unit: 'm' }, cite, { part: 'el' + (a.i + 1), at: { sta: s.sta } }));
        if (s.tr && s.tr !== 'clothoid') out.push(find('spiralshape', 'note', 'rdstd.spiralshape', { tr: s.tr }, null, null, cite, { part: 'el' + (a.i + 1), at: { sta: s.sta } }));
      }
    }
  }
  // 3 chaining: successive arcs
  if (cat.chain && rn !== null) {
    const ch = cat.chain, moderate = ch.ratio.whenR2Below * rn;
    for (let k = 0; k + 1 < arcs.length; k++) {
      const A = arcs[k], B = arcs[k + 1];
      if (B.r < moderate - 1e-9) {
        const lhs = A.r, rhs = ch.ratio.k * B.r, bad = ch.ratio.op === '<=' ? lhs > rhs + 1e-9 : lhs >= rhs - 1e-9;
        if (bad) out.push(find('ratio', 'warning', 'rdstd.ratio', { r1: A.r.toFixed(0), r2: B.r.toFixed(0), k: ch.ratio.k, op: ch.ratio.op }, { op: ch.ratio.op, value: rhs, unit: 'm' }, { value: lhs, unit: 'm' }, valueCitation(std, { ref: ch.ratio.ref }), { part: 'el' + (B.i + 1), at: { sta: B.sta } }));
      }
      const S = ch.straight, both = A.r < S.bothBelow * rn && B.r < S.bothBelow * rn;
      if (!both) continue;
      let straight = 0, between = true;
      for (let j = A.i + 1; j < B.i; j++) if (elements[j].type === 'line') straight += elements[j].len * toM; else if (elements[j].type !== 'spiral') between = false;
      if (!between) continue;
      const opposite = A.ccw !== B.ccw;
      if (S.sameDirectionOnly && opposite) continue;
      if (S.exceptOppositeWithClothoids && opposite && A.spiralAfter && B.spiralBefore) continue;
      if (S.exceptWhenR1LessR2 && A.r < B.r) continue;
      if (straight < S.m - 1e-9) out.push(find('straight', 'warning', 'rdstd.straight', { len: straight.toFixed(1), min: S.m, a: A.i + 1, b: B.i + 1 }, { op: '>=', value: S.m, unit: 'm' }, { value: straight, unit: 'm' }, valueCitation(std, { ref: S.ref }), { part: 'el' + (A.i + 1) + '-' + (B.i + 1), at: { sta: A.sta } }));
    }
  }
  // 4 profile
  const gmax = m(cat.grade);
  if (gmax !== null) for (const g of grades) { const p = Math.abs(g.g) * 100; if (p > gmax + 1e-9) out.push(find('grade', 'warning', 'rdstd.grade', { g: p.toFixed(2), max: gmax }, { op: '<=', value: gmax, unit: '%' }, { value: p, unit: '%' }, cit(cat.grade), { part: 'g' + g.from.toFixed(0), at: { sta: g.from } })); }
  for (const c of curves) {
    const dg = Math.abs((c.g2 ?? 0) - (c.g1 ?? 0));
    const R = (c.circ || c.R) ? c.R : dg > 1e-12 ? c.L / dg : null;
    if (R === null) continue;
    const Rm = R * toM, set = c.kind === 'crest' ? cat.crest : cat.sag;
    if (!set) continue;
    const mn = m(set.min), nm = set.normal ? m(set.normal) : null;
    if (mn !== null && Rm < mn - 1e-9) out.push(find(c.kind, 'warning', 'rdstd.' + c.kind, { r: Rm.toFixed(0), min: mn, pvi: c.i + 1 }, { op: '>=', value: mn, unit: 'm' }, { value: Rm, unit: 'm' }, cit(set.min), { part: 'pvi' + (c.i + 1), at: { sta: c.pvi } }));
    else if (nm !== null && Rm < nm - 1e-9) out.push(find(c.kind + 'n', 'note', 'rdstd.' + c.kind + 'n', { r: Rm.toFixed(0), norm: nm, pvi: c.i + 1 }, { op: '>=', value: nm, unit: 'm' }, { value: Rm, unit: 'm' }, cit(set.normal), { part: 'pvi' + (c.i + 1), at: { sta: c.pvi } }));
  }
  return out;
}

/** Every entered value of a standard with its citation, flat (for the check list and the tests). */
export function listValues(std) {
  const rows = [];
  const add = (cat, name, val) => { if (val && val.ref) rows.push({ std: std.id, cat: cat.id, name, v: val.v, unit: val.unit, cite: valueCitation(std, val) }); };
  for (const c of std.categories || []) {
    add(c, 'rm', c.rm); add(c, 'rdm', c.rdm); add(c, 'rn', c.rn);
    if (c.superelev) { add(c, 'crossfall.normal', c.superelev.normal); add(c, 'crossfall.atRn', c.superelev.atRn); add(c, 'crossfall.atRdm', c.superelev.atRdm); add(c, 'crossfall.atRm', c.superelev.atRm); add(c, 'rmEffective', c.superelev.rmEffective); }
    if (c.clothoid) for (const t of c.clothoid.terms) rows.push({ std: std.id, cat: c.id, name: 'clothoid.' + t.form, v: t.k, unit: t.form === 'r_pow' ? 'k (exponent ' + t.e + ')' : 'k', cite: valueCitation(std, { ref: c.clothoid.ref }) });
    if (c.clothoid) rows.push({ std: std.id, cat: c.id, name: 'clothoid.frameBelow', v: c.clothoid.frame.k, unit: 'x ' + c.clothoid.frame.of, cite: valueCitation(std, { ref: c.clothoid.frame.ref }) });
    if (c.chain) { rows.push({ std: std.id, cat: c.id, name: 'chain.ratio', v: c.chain.ratio.k, unit: c.chain.ratio.op, cite: valueCitation(std, { ref: c.chain.ratio.ref }) }); rows.push({ std: std.id, cat: c.id, name: 'chain.straight', v: c.chain.straight.m, unit: 'm', cite: valueCitation(std, { ref: c.chain.straight.ref }) }); }
    add(c, 'crest.min', c.crest?.min); add(c, 'crest.normal', c.crest?.normal); add(c, 'sag.min', c.sag?.min); add(c, 'sag.normal', c.sag?.normal); add(c, 'grade', c.grade);
  }
  return rows;
}
