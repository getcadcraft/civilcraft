/* SPDX-License-Identifier: Apache-2.0 */
/**
 * trayfill.js — cable tray and conduit fill with routed lengths (0.12 EC.5.2; DOM-free). Written from geometry; no standard's table is copied.
 *
 * The project holds a list of ROUTE SEGMENTS (a run of tray or a run of conduit with a length and a size). A cable names the segments it runs through
 * (`cable.route`). From that:
 *   length     the cable's length = the sum of the lengths of its segments + `extraM` (the slack and the legs to the equipment, which the person types).
 *              It replaces `cable.lengthM` before the calculation (calc.js calls applyRoutes first), so voltage drop, fault currents and the check of the
 *              disconnection time all use the routed length.
 *   diameter   the cable's outside diameter, as the maker states it (`odMm`); else ESTIMATED here (estimateOdMm, below) and marked as an estimate.
 *   fill       conduit: sum of the cables' cross-section areas (π/4 · OD²) over the inside area (π/4 · ID²), against a limit that depends on how many cables
 *              share it; tray: the same over width × usable depth, and the cables laid in layers: layers = ceil(Σ OD / width), height = layers · largest OD,
 *              which must fit the usable depth. The check never packs circles: Σ OD over the width is the single-layer test, an upper bound on what fits.
 *   grouping   the person's own table "count, factor" (text) gives the grouping factor for the number of cables in a segment; a cable that asks for it
 *              (`kFromRoute`) takes the lowest factor over its segments as kGroup. No grouping table is shipped (same reason as the capacity tables).
 *
 * Limits (percent): conduit 53 (one cable), 31 (two), 40 (more than two): NFPA 70 (US National Electrical Code) Chapter 9, Table 1, READ on 2026-11-25 in the
 * 2017 edition (public copy of the code as adopted into law, archive.org/details/gov.law.nfpa.nec.2017; later editions not read). Tray 40: a design allowance,
 * NOT the Code's rule: 392.22 of that edition limits tray fill by tables of area per tray width and by the sum of cable diameters, and gives 40 percent only
 * for a solid-bottom tray holding control or signal cables alone (392.22(A)(4)). The person can change every limit for each segment.
 *
 *   cleanRoutes(raw)                → { segments: [{ id, name, kind: 'tray' | 'conduit', lengthM, widthMm, depthMm, innerMm, fillPct (null = default) }], groupText, groupCite, limits }
 *   estimateOdMm(mm2, cores)        → mm   a round multicore cable: insulated cores packed in a circle, plus a sheath (the wall thicknesses are assumptions)
 *   packingFactor(n)                → D / d for n equal circles in the smallest enclosing circle (exact for n ≤ 7)
 *   parseGroupTable(text)           → { ok, rows: [{ count, factor }], errors }
 *   groupFactor(rows, n)            → the factor of the largest listed count that is ≤ n (1 below the first row)
 *   applyRoutes(project)            → report; MUTATES the (already cleaned) project's cable lengths and, where asked, kGroup
 */
export const FILL_LIMITS = {
  // i18n-ignore: citation, as written
  conduit1: { value: 53, unit: '%', cite: 'NFPA 70, Chapter 9, Table 1 (one cable); read in the 2017 edition', read: 'standard' },
  // i18n-ignore: citation, as written
  conduit2: { value: 31, unit: '%', cite: 'NFPA 70, Chapter 9, Table 1 (two cables); read in the 2017 edition', read: 'standard' },
  // i18n-ignore: citation, as written
  conduitN: { value: 40, unit: '%', cite: 'NFPA 70, Chapter 9, Table 1 (more than two cables); read in the 2017 edition', read: 'standard' },
  // i18n-ignore: citation, as written
  tray: { value: 40, unit: '%', cite: 'A design allowance, not the Code\'s rule: NFPA 70 392.22 (2017 edition) uses fill tables by tray width, and 40 percent only for a solid-bottom tray of control or signal cables', read: 'none' },
};
export const SEGMENT_KINDS = ['tray', 'conduit'];

const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const pos = (v, d) => (num(v, 0) > 0 ? Number(v) : d);
const str = (v, max = 120) => (v === null || v === undefined ? '' : String(v).slice(0, max));

export function cleanRoutes(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const lim = r.limits && typeof r.limits === 'object' ? r.limits : {};
  const limits = {};
  for (const [k, d] of Object.entries(FILL_LIMITS)) limits[k] = Math.min(100, pos(lim[k], d.value));
  const seen = new Set();
  const segments = (Array.isArray(r.segments) ? r.segments : []).map((s, i) => {
    const o = s && typeof s === 'object' ? s : {};
    let id = str(o.id, 40) || 'seg-' + (i + 1);
    while (seen.has(id)) id += '-b';
    seen.add(id);
    return { id, name: str(o.name, 80), kind: o.kind === 'conduit' ? 'conduit' : 'tray', lengthM: Math.max(0, num(o.lengthM, 0)), widthMm: pos(o.widthMm, null), depthMm: pos(o.depthMm, null), innerMm: pos(o.innerMm, null), fillPct: pos(o.fillPct, null) };
  }).slice(0, 200);
  return { segments, groupText: str(r.groupText, 2000), groupCite: str(r.groupCite, 300), limits };
}

/** D / d for n equal circles packed in the smallest circle that holds them: 1, 2, 1 + 2/√3, 1 + √2, 1 / sin(π/5) + 1, 3, 3 (n = 1 to 7, closed forms); n > 7: the 0.78 density of a loose bundle. */
export function packingFactor(n) {
  n = Math.max(1, Math.round(n));
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 1 + 2 / Math.sqrt(3);
  if (n === 4) return 1 + Math.SQRT2;
  if (n === 5) return 1 + 1 / Math.sin(Math.PI / 5);
  if (n === 6 || n === 7) return 3;
  return Math.sqrt(n / 0.78);
}
/**
 * An outside diameter in mm for a round cable of `cores` conductors of mm2 each. ASSUMPTIONS (the maker's figure always wins): conductor diameter
 * d = 2·√(S/π); insulation wall 0.7 + 0.04·d mm; sheath wall 1.0 + 0.02·(bundle diameter) mm. A single core has no sheath of its own beyond its insulation.
 */
export function estimateOdMm(mm2, cores = 3) {
  if (!(mm2 > 0)) return null;
  const d = 2 * Math.sqrt(mm2 / Math.PI), ins = 0.7 + 0.04 * d, dc = d + 2 * ins, n = Math.max(1, Math.round(cores || 1));
  if (n === 1) return dc + 2 * (1.0 + 0.02 * dc);
  const bundle = dc * packingFactor(n);
  return bundle + 2 * (1.0 + 0.02 * bundle);
}

export function parseGroupTable(text) {
  const rows = [], errors = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) return;
    const p = line.split(/[,;\t\s]+/).map(Number);
    if (p.length < 2 || !(p[0] >= 1) || !(p[1] > 0 && p[1] <= 1.5)) { if (rows.length === 0 && Number.isNaN(p[0])) return; errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    if (rows.some((r) => r.count === Math.round(p[0]))) { errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    rows.push({ count: Math.round(p[0]), factor: p[1] });
  });
  rows.sort((a, b) => a.count - b.count);
  return { ok: rows.length > 0 && errors.length === 0, rows, errors };
}
export function groupFactor(rows, n) {
  let f = 1;
  for (const r of rows || []) if (r.count <= n) f = r.factor;
  return f;
}

/** The default fill limit (percent) of a segment holding n cables. */
export const limitOf = (seg, n, limits) => seg.fillPct || (seg.kind === 'conduit' ? (n <= 1 ? limits.conduit1 : n === 2 ? limits.conduit2 : limits.conduitN) : limits.tray);

/**
 * Work out the routes of a cleaned project. → { segments: [{ id, name, kind, lengthM, cables: [circuit ids], n, areaMm2, capacityMm2, fillPct, limitPct, ok, layers, heightMm, widthUsedMm, why }],
 *   cables: [{ circuit, name, lengthM, routeM, extraM, segments: [ids], missing: [ids], odMm, estimated, kGroup, kFrom }], problems: [{ code, about, vars }], group }
 * and sets cable.lengthM (a route that has segments) and cable.kGroup (kFromRoute with a group table) on the project. No routes = nothing changes.
 */
export function applyRoutes(p) {
  const R = p.routes || cleanRoutes(null), segs = new Map(R.segments.map((s) => [s.id, s]));
  const out = { segments: [], cables: [], problems: [], group: parseGroupTable(R.groupText) };
  const used = new Map(R.segments.map((s) => [s.id, []]));
  for (const c of p.circuits) {
    const k = c.cable;
    if (!k.route || !k.route.length) continue;
    const have = k.route.filter((id) => segs.has(id)), missing = k.route.filter((id) => !segs.has(id));
    for (const id of missing) out.problems.push({ code: 'routemissing', about: c.id, vars: { name: c.name || c.number, id } });
    if (!have.length) continue;
    const cores = k.cores || (c.poles === 3 ? 5 : 3);
    const est = !(k.odMm > 0), od = est ? estimateOdMm(k.sizeMm2 || 0, cores) : k.odMm;
    const routeM = have.reduce((s, id) => s + segs.get(id).lengthM, 0);
    const rec = { circuit: c.id, name: c.name || c.number, routeM, extraM: k.extraM, lengthM: routeM + k.extraM, segments: have, missing, odMm: od, estimated: est && od !== null, parallel: k.parallel, kGroup: null, kFrom: null };
    out.cables.push(rec);
    k.lengthM = rec.lengthM;
    for (const id of have) used.get(id).push({ rec, c });
  }
  for (const s of R.segments) {
    const list = used.get(s.id), n = list.reduce((a, x) => a + x.rec.parallel, 0);
    const ods = list.map((x) => x.rec.odMm).filter((v) => v > 0);
    const areaMm2 = list.reduce((a, x) => a + (x.rec.odMm > 0 ? Math.PI / 4 * x.rec.odMm * x.rec.odMm * x.rec.parallel : 0), 0), maxOd = ods.length ? Math.max(...ods) : 0, sumOd = list.reduce((a, x) => a + (x.rec.odMm > 0 ? x.rec.odMm * x.rec.parallel : 0), 0);
    const row = { id: s.id, name: s.name, kind: s.kind, lengthM: s.lengthM, cables: list.map((x) => x.c.id), n, areaMm2, capacityMm2: null, fillPct: null, limitPct: limitOf(s, n, R.limits), ok: true, layers: null, heightMm: null, widthUsedMm: null, why: [], sized: false };
    if (s.kind === 'conduit') {
      if (s.innerMm) { row.sized = true; row.capacityMm2 = Math.PI / 4 * s.innerMm * s.innerMm; row.fillPct = n ? areaMm2 / row.capacityMm2 * 100 : 0; if (maxOd > s.innerMm) { row.ok = false; row.why.push('toolarge'); } }
    } else if (s.widthMm && s.depthMm) {
      row.sized = true; row.capacityMm2 = s.widthMm * s.depthMm; row.fillPct = n ? areaMm2 / row.capacityMm2 * 100 : 0; row.widthUsedMm = sumOd;
      row.layers = n ? Math.max(1, Math.ceil(sumOd / s.widthMm - 1e-9)) : 0; row.heightMm = row.layers * maxOd;
      if (row.heightMm > s.depthMm + 1e-9) { row.ok = false; row.why.push('height'); }
      if (maxOd > s.widthMm) { row.ok = false; row.why.push('toolarge'); }
    }
    if (row.sized && n && row.fillPct > row.limitPct + 1e-9) { row.ok = false; row.why.unshift('fill'); }
    if (list.length && !row.sized) row.why.push('nosize');
    out.segments.push(row);
    if (!row.ok) out.problems.push({ code: 'trayfill', about: s.id, vars: { name: s.name || s.id, pct: row.fillPct === null ? 0 : row.fillPct, limit: row.limitPct, why: row.why.join(', ') } });
  }
  if (out.group.ok) {
    const byId = new Map(out.segments.map((s) => [s.id, s]));
    for (const rec of out.cables) {
      const c = p.circuits.find((x) => x.id === rec.circuit);
      if (!c.cable.kFromRoute) continue;
      let low = 1, from = null;
      for (const id of rec.segments) { const f = groupFactor(out.group.rows, byId.get(id).n); if (f < low || from === null) { low = Math.min(low, f); from = id; } }
      rec.kGroup = low; rec.kFrom = from; c.cable.kGroup = low;
    }
  } else if (R.groupText && R.groupText.trim()) out.problems.push({ code: 'groupbad', about: 'routes', vars: { n: out.group.errors.length } });
  return out;
}
