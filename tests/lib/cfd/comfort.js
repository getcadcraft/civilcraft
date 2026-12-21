/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer errors and keys; a host words them */
/**
 * comfort.js — thermal comfort of a room-air result (0.16 FX.1355, on SU.1812's lib/cfd/room.js). Own code, Apache-2.0, host-free and DOM-free.
 * Everything here reads a RoomRun result (r.at, r.section, r.zone, r.flows) or plain numbers; nothing runs the solver.
 *
 *   pmv({ ta, tr, vel, rh, met, clo, wme? }) → { pmv, ppd }          ISO 7730:2005 Annex D (Fanger), the iterative clothing-surface solution; also ASHRAE 55 and EN 16798-1 (same PMV)
 *   draughtRate(ta, v, tu = 40) → DR %                               ISO 7730:2005 Annex B: DR = (34 - ta)(v - 0.05)^0.62 (0.37 v Tu + 3.14), v under 0.05 taken as 0.05, capped at 100
 *   operativeT(ta, tr, v) → °C                                       the weighted mean of air and radiant temperature (ISO 7726 / ASHRAE 55 weights from the air speed)
 *   CATEGORIES · categoryOf(pmv, ppd) → 'A' | 'B' | 'C' | null     ISO 7730 Annex A table A.1 (PPD under 6 / 10 / 15 %, PMV within 0.2 / 0.5 / 0.7)
 *   EN16798 · en16798Of(pmv) → 'I' | 'II' | 'III' | 'IV'          EN 16798-1 table B.? bands on PMV (0.2 / 0.5 / 0.7); ASHRAE55: |PMV| <= 0.5
 *   POSTURES · bodyPoints(occ) → [{ part, x, y, z }]                 head, neck, torso and ankles of a seated, standing or lying person
 *   assess(r, opts) → assessment                                     occupants against the result: local air speed at each body part, draught rate, PMV and PPD, operative temperature, the
 *                                                                    vertical air-temperature difference, a temperature-based ventilation effectiveness and a steady CO2 estimate, and the violations
 *   comfortSection(r, { axis, at, q: 'pmv' | 'ppd' | 'dr' | 'zone', env }) → the section() shape for the comfort quantity (zone: 0 comfortable, 1 category B broken, 2 category C broken)
 *   compare(a, b) → rows [{ key, a, b, delta, better }]              two assessments side by side (a design before and after)
 *   reportHtml(doc) → string · reportPages(doc) → pages for the host's PDF writer
 *
 * SOURCES (nothing here is a maker's value): ISO 7730:2005 (PMV/PPD, annex B draught, annex A categories, the example table E.1 used by the tests),
 * ASHRAE 55 (PMV within 0.5), EN 16798-1 (categories), EN 16798-1 annex B CO2 generation 0.00276 x A_Du x M (L/s per met, A_Du 1.8 m2).
 *
 * WHAT IT IS NOT (said on every report): the room-air solver has adiabatic walls and no radiation, so the mean radiant temperature is the number you type
 * (or the air temperature); the turbulence intensity is a typed value (40 % is ISO 7730's mixing-ventilation default), not the solver's; the draught rate is
 * worked out at the local air speed of the cell the body part is in; the CO2 figure assumes the room air is steady and fully mixed scaled by the temperature
 * effectiveness. A design aid: the responsible engineer checks the result.
 */

const fin = Number.isFinite;
const num = (v, d) => { const n = Number(v); return fin(n) ? n : d; };
const r1 = (v) => (fin(v) ? Math.round(v * 10) / 10 : v), r2 = (v) => (fin(v) ? Math.round(v * 100) / 100 : v);

// ---------------------------------------------------------------------------------------------------- PMV and PPD (ISO 7730 Annex D)
export function pmv({ ta, tr = ta, vel, rh, met = 1.2, clo = 0.5, wme = 0 }) {
  for (const [k, v] of Object.entries({ ta, tr, vel, rh, met, clo })) if (!fin(v)) { const e = new Error('comfort.err.number'); e.key = 'comfort.err.number'; e.vars = { k }; throw e; }
  const pa = rh * 10 * Math.exp(16.6536 - 4030.183 / (ta + 235));   // vapour pressure, Pa
  const icl = 0.155 * clo, m = met * 58.15, w = wme * 58.15, mw = m - w;
  const fcl = icl <= 0.078 ? 1 + 1.29 * icl : 1.05 + 0.645 * icl;
  const hcf = 12.1 * Math.sqrt(Math.max(vel, 0));
  const taa = ta + 273, tra = tr + 273;
  const tcla = taa + (35.5 - ta) / (3.5 * icl + 0.1);
  const p1 = icl * fcl, p2 = p1 * 3.96, p3 = p1 * 100, p4 = p1 * taa, p5 = 308.7 - 0.028 * mw + p2 * (tra / 100) ** 4;
  let xn = tcla / 100, xf = xn, hc = hcf;
  for (let n = 0; n < 150; n++) {
    xf = (xf + xn) / 2;
    const hcn = 2.38 * Math.abs(100 * xf - taa) ** 0.25;
    hc = Math.max(hcf, hcn);
    const next = (p5 + p4 * hc - p2 * xf ** 4) / (100 + p3 * hc);
    const done = Math.abs(next - xf) < 0.00015;
    xn = next;
    if (done) break;
  }
  const tcl = 100 * xn - 273;
  const hl1 = 3.05e-3 * (5733 - 6.99 * mw - pa), hl2 = mw > 58.15 ? 0.42 * (mw - 58.15) : 0, hl3 = 1.7e-5 * m * (5867 - pa), hl4 = 0.0014 * m * (34 - ta);
  const hl5 = 3.96 * fcl * (xn ** 4 - (tra / 100) ** 4), hl6 = fcl * hc * (tcl - ta);
  const ts = 0.303 * Math.exp(-0.036 * m) + 0.028;
  const P = ts * (mw - hl1 - hl2 - hl3 - hl4 - hl5 - hl6);
  const ppd = 100 - 95 * Math.exp(-0.03353 * P ** 4 - 0.2179 * P ** 2);
  return { pmv: P, ppd };
}

export function draughtRate(ta, v, tu = 40) {
  const vv = Math.max(v, 0.05);
  const dr = (34 - ta) * (vv - 0.05) ** 0.62 * (0.37 * vv * tu + 3.14);
  return Math.min(100, Math.max(0, dr));
}

/** Operative temperature: ta·A + tr·(1 - A), A = 0.5 below 0.2 m/s, 0.6 to 0.6 m/s, 0.7 to 1 m/s (ASHRAE 55 / ISO 7726 weights). */
export function operativeT(ta, tr, v) { const a = v < 0.2 ? 0.5 : v < 0.6 ? 0.6 : 0.7; return a * ta + (1 - a) * tr; }

// ---------------------------------------------------------------------------------------------------- categories
export const CATEGORIES = Object.freeze({
  A: { ppd: 6, pmv: 0.2, dr: 10, dT: 2 },
  B: { ppd: 10, pmv: 0.5, dr: 20, dT: 3 },
  C: { ppd: 15, pmv: 0.7, dr: 30, dT: 4 },
});
export function categoryOf(P, ppd) {
  for (const c of ['A', 'B', 'C']) if (Math.abs(P) <= CATEGORIES[c].pmv && ppd < CATEGORIES[c].ppd) return c;
  return null;
}
export const EN16798 = Object.freeze({ I: 0.2, II: 0.5, III: 0.7 });
export function en16798Of(P) { const a = Math.abs(P); return a <= 0.2 ? 'I' : a <= 0.5 ? 'II' : a <= 0.7 ? 'III' : 'IV'; }
export const ASHRAE55 = Object.freeze({ pmv: 0.5 });

// ---------------------------------------------------------------------------------------------------- occupants
/** Heights (mm above the floor) of the four body parts, and offsets along the person's facing direction (mm). Seated heads at 1.1 m, standing at 1.7 m (ISO 7726 table 2). */
export const POSTURES = Object.freeze({
  seated: { head: [1100, 0], neck: [950, 0], torso: [600, 0], ankles: [100, 0], met: 1.2 },
  standing: { head: [1700, 0], neck: [1500, 0], torso: [1100, 0], ankles: [100, 0], met: 1.6 },
  lying: { head: [500, 0], neck: [500, 250], torso: [500, 600], ankles: [500, 1600], met: 0.8 },
});
export function bodyPoints(occ) {
  const P = POSTURES[occ.posture] || POSTURES.seated, a = ((occ.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return Object.entries({ head: P.head, neck: P.neck, torso: P.torso, ankles: P.ankles })
    .map(([part, [z, off]]) => ({ part, x: occ.x + off * c, y: occ.y + off * s, z }));
}
export const DEFAULT_ENV = Object.freeze({ tr: null, trDelta: 0, clo: 0.5, rhOverride: null, tu: 40, drLimit: 20, speedLimit: 0.2, co2Out: 420, adu: 1.8, category: 'B' });
export function cleanEnv(raw = {}) {
  const e = { ...DEFAULT_ENV };
  for (const k of ['trDelta', 'clo', 'tu', 'drLimit', 'speedLimit', 'co2Out', 'adu']) e[k] = num(raw[k], e[k]);
  e.tr = fin(raw.tr) && raw.tr !== null && raw.tr !== '' ? Number(raw.tr) : null;
  e.rhOverride = fin(raw.rhOverride) && raw.rhOverride !== null && raw.rhOverride !== '' ? Number(raw.rhOverride) : null;
  e.category = ['A', 'B', 'C'].includes(raw.category) ? raw.category : 'B';
  return e;
}

/** The value of q near (x, y, z): the cell's own, else the mean of the air cells within two cells (a body part may sit in a fan coil or a wall cell). */
function sample(r, x, y, z, q) {
  let v = r.at(x, y, z, q);
  if (fin(v)) return v;
  const c = r.grid.cell; let s = 0, n = 0;
  for (let d = 1; d <= 2 && !n; d++) for (let i = -d; i <= d; i++) for (let j = -d; j <= d; j++) for (let k = -d; k <= d; k++) {
    const u = r.at(x + i * c, y + j * c, z + k * c, q); if (fin(u)) { s += u; n++; }
  }
  return n ? s / n : NaN;
}

const PART_LABEL = ['head', 'neck', 'torso', 'ankles'];

/**
 * assess(r, { occupants: [{ id?, name?, posture: 'seated'|'standing'|'lying', x, y, rot?, met?, clo? }], env?, label? }) → {
 *   label, category, env, occupants: [{ id, name, posture, met, clo, parts: { head: { x, y, z, speed, T, rh, dr, over }… }, ta, rh, tr, vel, to, pmv, ppd, cat, en16798, ashrae55,
 *     dT (head minus ankles, K), worstDr, worstPart, violations: [{ code, part?, value, limit }] }],
 *   room: { dTvertical (the result's 1.1 m minus 0.1 m), effectiveness (temperature based), co2 (ppm, steady estimate) | null, zone: share of occupied-zone cells over the category's draught limit… },
 *   summary: { n, pmvMean, ppdMean, worstPpd, worstDr, violations, passing } }
 */
export function assess(r, { occupants = [], env = {}, label = '' } = {}) {
  const E = cleanEnv(env), cat = CATEGORIES[E.category], rows = [];
  for (const occ of occupants) {
    const posture = POSTURES[occ.posture] ? occ.posture : 'seated', met = num(occ.met, POSTURES[posture].met), clo = num(occ.clo, E.clo);
    const parts = {};
    for (const b of bodyPoints({ ...occ, posture })) {
      const speed = sample(r, b.x, b.y, b.z, 'speed'), T = sample(r, b.x, b.y, b.z, 'T'), rh = sample(r, b.x, b.y, b.z, 'rh');
      parts[b.part] = { x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z), speed, T, rh, dr: fin(speed) && fin(T) ? draughtRate(T, speed, E.tu) : NaN };
    }
    const ok = PART_LABEL.every((p) => fin(parts[p].T) && fin(parts[p].speed));
    const violations = [];
    let worstDr = -1, worstPart = '';
    for (const p of PART_LABEL) {
      const q = parts[p]; if (!fin(q.speed)) continue;
      q.over = q.speed > E.speedLimit;
      if (q.over) violations.push({ code: 'speed', part: p, value: q.speed, limit: E.speedLimit });
      if (q.dr > E.drLimit) violations.push({ code: 'dr', part: p, value: q.dr, limit: E.drLimit });
      if (q.dr > worstDr) { worstDr = q.dr; worstPart = p; }
    }
    const row = { id: occ.id ?? 'o' + (rows.length + 1), name: occ.name || '', posture, met, clo, rot: occ.rot || 0, parts, worstDr: worstDr < 0 ? NaN : worstDr, worstPart, violations, ok };
    if (ok) {
      // ISO 7726 weights the parts of a body: head, torso (abdomen) and ankles 1:1:1 for a seated or standing person (3 heights); neck is shown, not weighted.
      const w = ['head', 'torso', 'ankles'], mean = (k) => w.reduce((a, p) => a + parts[p][k], 0) / 3;
      const ta = mean('T'), vel = mean('speed'), rh = E.rhOverride ?? mean('rh'), tr = E.tr ?? ta + E.trDelta;
      const res = pmv({ ta, tr, vel, rh, met, clo });
      Object.assign(row, { ta, vel, rh, tr, to: operativeT(ta, tr, vel), pmv: res.pmv, ppd: res.ppd, cat: categoryOf(res.pmv, res.ppd), en16798: en16798Of(res.pmv), ashrae55: Math.abs(res.pmv) <= ASHRAE55.pmv,
        dT: posture === 'lying' ? 0 : parts.head.T - parts.ankles.T });
      if (Math.abs(res.pmv) > cat.pmv || res.ppd >= cat.ppd) violations.push({ code: 'pmv', value: res.pmv, limit: cat.pmv });
      if (row.dT > cat.dT) violations.push({ code: 'dT', value: row.dT, limit: cat.dT });
    } else violations.push({ code: 'nodata' });
    rows.push(row);
  }
  // the room: vertical difference as the result measures it, temperature effectiveness and a steady CO2 estimate
  const z = r.zone || null, sup = (r.inlets || []).filter((i) => fin(i.T));
  const supT = sup.length ? sup.reduce((a, i) => a + i.T * (i.flowLps || 0), 0) / (sup.reduce((a, i) => a + (i.flowLps || 0), 0) || 1) : NaN;
  const eff = z && r.exhaust && fin(supT) && Math.abs(z.Tmean - supT) > 0.5 ? (r.exhaust.T - supT) / (z.Tmean - supT) : NaN;
  const Q = r.flows ? r.flows.supplyLps : NaN;
  const gen = rows.reduce((a, o) => a + 0.00276 * E.adu * o.met, 0);   // L/s of CO2
  const e = fin(eff) ? Math.min(1.5, Math.max(0.3, eff)) : 1;
  const co2 = Q > 0 && rows.length ? E.co2Out + (gen / (Q * e)) * 1e6 : null;
  const good = rows.filter((o) => o.ok), sum = (k) => good.reduce((a, o) => a + o[k], 0);
  const violated = rows.reduce((a, o) => a + o.violations.length, 0);
  return {
    label, category: E.category, env: E, time: r.time, occupants: rows,
    room: { dTvertical: z ? z.dTvertical : NaN, speedMean: z ? z.speedMean : NaN, Tmean: z ? z.Tmean : NaN, supplyT: supT, effectiveness: eff, co2, supplyLps: Q },
    summary: { n: rows.length, pmvMean: good.length ? sum('pmv') / good.length : NaN, ppdMean: good.length ? sum('ppd') / good.length : NaN,
      worstPpd: good.length ? Math.max(...good.map((o) => o.ppd)) : NaN, worstDr: rows.length ? Math.max(...rows.map((o) => (fin(o.worstDr) ? o.worstDr : 0))) : NaN,
      violations: violated, passing: rows.filter((o) => !o.violations.length).length },
  };
}

// ---------------------------------------------------------------------------------------------------- the plane
/**
 * The comfort quantity on a plane, in section()'s shape. q 'pmv' or 'ppd' (a person of the environment's clo and met 1.2, tr = air + trDelta, in each cell),
 * 'dr' (the draught rate at the cell's own speed) or 'zone' (0 within category, 1 over category B limits, 2 over category C limits: the uncomfortable zones).
 */
export function comfortSection(r, { axis = 'z', at = 1100, q = 'pmv', env = {}, met = 1.2 } = {}) {
  const E = cleanEnv(env), T = r.section({ axis, at, q: 'T' }), V = r.section({ axis, at, q: 'speed' }), H = r.section({ axis, at, q: 'rh' });
  const n = T.values.length, values = new Float32Array(n);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < n; i++) {
    const ta = T.values[i], v = V.values[i], rh = E.rhOverride ?? H.values[i];
    let x = NaN;
    if (fin(ta) && fin(v) && fin(rh)) {
      const dr = draughtRate(ta, v, E.tu);
      if (q === 'dr') x = dr;
      else {
        const p = pmv({ ta, tr: E.tr ?? ta + E.trDelta, vel: v, rh, met, clo: E.clo });
        if (q === 'pmv') x = p.pmv; else if (q === 'ppd') x = p.ppd;
        else if (q === 'zone') x = (Math.abs(p.pmv) > CATEGORIES.C.pmv || dr > CATEGORIES.C.dr) ? 2 : (Math.abs(p.pmv) > CATEGORIES.B.pmv || dr > CATEGORIES.B.dr) ? 1 : 0;
        else { const e = new Error('roomair.err.quantity'); e.key = 'roomair.err.quantity'; e.vars = { q }; throw e; }
      }
    }
    values[i] = x; if (x === x) { if (x < min) min = x; if (x > max) max = x; }
  }
  return { ...T, values, q, min, max };
}

/** Share of the air cells of a comfort section that are over the given level (zone sections: > 0). */
export function shareOver(sec, level = 0) { let n = 0, o = 0; for (const x of sec.values) if (x === x) { n++; if (x > level) o++; } return n ? o / n : 0; }

// ---------------------------------------------------------------------------------------------------- comparing designs
const METRICS = [
  ['pmvMean', (a) => a.summary.pmvMean, 'abs'], ['ppdMean', (a) => a.summary.ppdMean, 'low'], ['worstPpd', (a) => a.summary.worstPpd, 'low'],
  ['worstDr', (a) => a.summary.worstDr, 'low'], ['violations', (a) => a.summary.violations, 'low'], ['dTvertical', (a) => a.room.dTvertical, 'low'],
  ['effectiveness', (a) => a.room.effectiveness, 'high'], ['co2', (a) => a.room.co2, 'low'], ['speedMean', (a) => a.room.speedMean, 'low'],
];
export function compare(a, b) {
  return METRICS.map(([key, get, sense]) => {
    const x = get(a), y = get(b), delta = fin(x) && fin(y) ? y - x : NaN;
    let better = null;
    if (fin(delta) && Math.abs(delta) > 1e-9) better = sense === 'abs' ? Math.abs(y) < Math.abs(x) : sense === 'low' ? y < x : y > x;
    return { key, a: x, b: y, delta, better };
  });
}

// ---------------------------------------------------------------------------------------------------- the report
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f = (v, d = 1) => (fin(v) ? Number(v).toFixed(d) : '-');

/**
 * doc = { title, room (a name), date, by?, assessment, before? (the kept design's assessment), assumptions? [text], limits [text], words(key, vars) → text }
 * The words come from the host (`words`), so a report is in the person's language. reportModel(doc) → { sections } both writers read.
 */
export function reportModel(doc) {
  const w = doc.words || ((k) => k), A = doc.assessment, sections = [];
  sections.push({ h: w('rep.assumptions'), lines: [
    w('rep.env', { cat: A.category, tu: A.env.tu, clo: A.env.clo, tr: A.env.tr === null ? w('rep.tr.air', { d: A.env.trDelta }) : f(A.env.tr), dr: A.env.drLimit, v: A.env.speedLimit }),
    w('rep.sim', { t: f(A.time, 0), lps: f(A.room.supplyLps, 0) }), ...(doc.assumptions || [])] });
  const head = [w('rep.col.occ'), w('rep.col.posture'), 'PMV', 'PPD %', w('rep.col.to'), w('rep.col.dr'), w('rep.col.dt'), w('rep.col.cat'), w('rep.col.ok')];
  sections.push({ h: w('rep.results', { room: doc.room || '' }), table: { head, rows: A.occupants.map((o) => [o.name || o.id, w('posture.' + o.posture), f(o.pmv, 2), f(o.ppd, 0), f(o.to, 1), f(o.worstDr, 0) + (o.worstPart ? ' ' + w('part.' + o.worstPart) : ''), f(o.dT, 1), o.cat || '-', o.violations.length ? w('rep.no') : w('rep.yes')]) } });
  sections.push({ h: w('rep.local'), table: { head: [w('rep.col.occ'), ...PART_LABEL.map((p) => w('part.' + p) + ' m/s'), ...PART_LABEL.map((p) => w('part.' + p) + ' DR %')],
    rows: A.occupants.map((o) => [o.name || o.id, ...PART_LABEL.map((p) => f(o.parts[p].speed, 2)), ...PART_LABEL.map((p) => f(o.parts[p].dr, 0))]) } });
  sections.push({ h: w('rep.room'), lines: [
    w('rep.room.dt', { v: f(A.room.dTvertical, 1) }), w('rep.room.eff', { v: f(A.room.effectiveness, 2) }), w('rep.room.co2', { v: A.room.co2 === null ? '-' : f(A.room.co2, 0) })] });
  const viol = A.occupants.flatMap((o) => o.violations.map((v) => w('rep.v.' + v.code, { who: o.name || o.id, part: v.part ? w('part.' + v.part) : '', value: f(v.value, 2), limit: f(v.limit, 2) })));
  sections.push({ h: w('rep.violations'), lines: viol.length ? viol : [w('rep.none')] });
  if (doc.before) {
    const rows = compare(doc.before, A);
    sections.push({ h: w('rep.compare', { a: doc.before.label || 'A', b: A.label || 'B' }), table: { head: [w('rep.col.metric'), doc.before.label || 'A', A.label || 'B', w('rep.col.delta'), w('rep.col.better')],
      rows: rows.map((x) => [w('metric.' + x.key), f(x.a, 2), f(x.b, 2), fin(x.delta) ? (x.delta > 0 ? '+' : '') + f(x.delta, 2) : '-', x.better === null ? '-' : x.better ? w('rep.better') : w('rep.worse')]) } });
  }
  sections.push({ h: w('rep.limits'), lines: doc.limits || [] });
  return { title: doc.title || w('rep.title'), sub: [doc.room, doc.date, doc.by].filter(Boolean).join(' · '), sections };
}
export function reportHtml(doc) {
  const m = reportModel(doc);
  const body = m.sections.map((s) => '<h2>' + esc(s.h) + '</h2>' + (s.lines ? '<ul>' + s.lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '')
    + (s.table ? '<table><thead><tr>' + s.table.head.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' + s.table.rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '')).join('');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(m.title) + '</title><style>body{font:14px/1.45 system-ui,sans-serif;margin:2rem auto;max-width:60rem;padding:0 1rem;color:#111}'
    + 'table{border-collapse:collapse;width:100%;margin:.5rem 0 1.25rem}th,td{border:1px solid #999;padding:.25rem .5rem;text-align:left}th{background:#eee}@media print{body{margin:0}}</style></head><body><h1>'
    + esc(m.title) + '</h1><p>' + esc(m.sub) + '</p>' + body + '</body></html>';
}
/** Pages for the host's toPdf (A4 landscape, mm): text lines and a table as aligned text, Helvetica. */
export function reportPages(doc) {
  const m = reportModel(doc), W = 297, H = 210, L = 12, pages = [];
  let items = [], y = H - 14;
  const page = () => { pages.push({ w: W, h: H, items }); items = []; y = H - 14; };
  const text = (s, x, size, bold) => { if (y < 14) page(); items.push({ k: 'text', x, y, s: String(s), h: size, align: 'left', rot: 0, bold: !!bold }); };
  text(m.title, L, 7, true); y -= 8; text(m.sub, L, 4); y -= 8;
  for (const s of m.sections) {
    if (y < 40) page();
    text(s.h, L, 5, true); y -= 6;
    for (const l of s.lines || []) { text('- ' + l, L + 2, 3.4); y -= 5; }
    if (s.table) {
      const n = s.table.head.length, cw = (W - 2 * L) / n;
      s.table.head.forEach((c, i) => items.push({ k: 'text', x: L + i * cw, y, s: String(c).slice(0, Math.floor(cw / 1.9)), h: 3.2, align: 'left', rot: 0, bold: true })); y -= 5;
      for (const r of s.table.rows) { if (y < 14) { page(); } r.forEach((c, i) => items.push({ k: 'text', x: L + i * cw, y, s: String(c).slice(0, Math.floor(cw / 1.9)), h: 3.2, align: 'left', rot: 0, bold: false })); y -= 4.6; }
      y -= 3;
    }
    y -= 3;
  }
  page();
  return pages;
}
