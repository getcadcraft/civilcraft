// SPDX-License-Identifier: Apache-2.0
/**
 * lib/plantsteel/plantsteel.js: the plant steel generator (0.13 FX.745, lane plant-steel): pipe racks, platforms, guard rails and fixed ladders. Host-free:
 * no DOM, no imports. Millimetres, kilograms, z up. lib/plantsteel/ is canonical; each host carries a byte-identical copy in <app>/dev/plantsteel/
 * (node tools/plantsteel/sync.mjs [--check] [host]). Hosts: DetailCraft (plant-ui.js, model.js, build.js), BimCraft (plantsteel-bim.js).
 * Pattern: lib/steelstair/steelstair.js (a record is plain JSON in the host's file; nothing derived is stored; RULES say where each number came from).
 *
 * Starting values, not design. Nothing here checks a member, a rail or a rung for strength: strength comes from the host's frame analysis and design
 * checks. The rule sets limit the SHAPE of guards and ladders. Each rule number says where it came from (`checked`: 'primary' = read in the regulation's own
 * text, 'secondary' = read in a report that quotes it, 'unverified' = remembered, not read: shown to the person as such).
 *
 *   RULES, rule(id), DEFAULT_RULE      rule sets by id ('us-osha-1910', 'iso-14122')
 *   KINDS                              ['rack', 'platform', 'guard', 'ladder']
 *   defaults(kind, { code })           a record with the usual choices ('EN' sections and S355, or 'AISC' sections and A992)
 *   clean(rec)                         -> a checked record or null (untrusted: a saved model)
 *   build(rec, { profileOf, lookup })  -> { members, parts, welds, problems, stats, rec }
 *       members (rack, platform): real members in the host's shape { key, type: beam|column|brace, profile, material, start, end, rotation, position, role, group }
 *                                 keys are stable and come from the role and the grid ("C-2-A", "B-T1-3", "S-T1-A-2", "BR-2-A-1", "PC-1-1", "PM-1-2", "PJ-2-1")
 *       parts (guard, ladder, deck): generated parts in the stair shape { key, type, group, role, profileName, material, start, end, rotation, position, attachTo, holes, markAs }
 *                                 markAs: the mark family ('hr' guard rails, 'ld' ladders, 'p' deck plates)
 *       lookup(id) -> { kind, rec } of another plant record (a guard or ladder names its platform); lookup.all() -> every { id, kind, rec }
 *   cutList(layout, { profileOf }), cutListCsv(list)
 *   platformEdges(rec)                 -> the four edges [{ a, b, n, len }] of a platform's deck (a to b along the edge, n the outward normal), z = walking surface
 *   countMembers(rec)                  -> how many members a rack or platform makes (a check the browser tests use)
 */

const R = Math.PI / 180;
const INCH = 25.4, FOOT = 304.8;
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, lo, hi, d) => { const n = Number(v ?? d); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const str = (v, dv, n = 40) => String(v ?? dv).replace(/[\u0000-\u001f]/g, '').trim().slice(0, n) || dv;
const list = (v, lo, hi, maxN, d) => { const a = Array.isArray(v) ? v : d; if (!a.length || a.length > maxN) return null; const o = a.map((x) => num(x, lo, hi, NaN)); return o.some((x) => x === null) ? null : o; };
const pt = (v, d) => { const a = Array.isArray(v) && v.length === 3 ? v : d; const o = a.map((x) => num(x, -1e7, 1e7, NaN)); return o.some((x) => x === null) ? null : o; };

export const KINDS = Object.freeze(['rack', 'platform', 'guard', 'ladder']);

/** Rule sets for guards and ladders. Every number is mm (inches converted exactly: 1 in = 25.4 mm). */
export const RULES = Object.freeze({
  'us-osha-1910': Object.freeze({
    id: 'us-osha-1910', region: 'US', name: 'OSHA 29 CFR 1910.23, 1910.28 and 1910.29 (guardrails, toeboards, fixed ladders)',
    guard: { top: 42 * INCH, topTol: 3 * INCH, opening: 19 * INCH, toeMin: 3.5 * INCH, toeGap: 0.25 * INCH, postSpacingMax: null },
    ladder: { pitch: { min: 10 * INCH, max: 14 * INCH }, clearWidth: 16 * INCH, extension: 42 * INCH, behind: 7 * INCH, stepAcross: { min: 7 * INCH, max: 12 * INCH }, fallProtectionOver: 24 * FOOT, cageAlone: false, cageDefault: 'off' },
    cite: [
      // i18n-ignore: citation, as written
      { ref: '29 CFR 1910.29(b)(1)', says: 'guardrail top rail 42 in plus or minus 3 in above the walking-working surface', checked: 'primary', note: 'read at osha.gov 2026-12-02 (page fetch of the regulation text)' },
      // i18n-ignore: citation, as written
      { ref: '29 CFR 1910.29(b)(2)', says: 'intermediate vertical members no more than 19 in apart; other equivalent members leave openings not more than 19 in wide', checked: 'primary', note: 'same page' },
      // i18n-ignore: citation, as written
      { ref: '29 CFR 1910.29(k)(1)(ii) to (iv)', says: 'toeboard 3.5 in high at least, not more than 0.25 in clear of the surface, no opening over 1 in', checked: 'primary', note: 'same page; this generator draws a solid toe plate, so the 1 in opening limit is met by it' },
      { ref: '29 CFR 1910.23(b)(2) and (b)(4)', says: 'fixed ladder rungs 10 to 14 in apart center to center; 16 in minimum clear width of the rungs', checked: 'primary', note: 'read at osha.gov 2026-12-02' },
      // i18n-ignore: citation, as written
      { ref: '29 CFR 1910.23(d)(2), (d)(4) and (d)(12)(i)', says: 'clearance behind the rungs 7 in minimum; side rails 42 in above the access level; step-across distance 7 to 12 in for a through ladder', checked: 'primary', note: 'same page' },
      // i18n-ignore: citation, as written
      { ref: '29 CFR 1910.28(b)(9)(i) and (iii)', says: 'a fixed ladder of more than 24 ft needs a personal fall arrest or ladder safety system (a cage or well alone is not enough on a ladder installed on or after 19 Nov 2018); caged sections have landings at most 50 ft apart', checked: 'primary', note: 'read at osha.gov 2026-12-02; the systems themselves are not modeled here' },
    ],
  }),
  'iso-14122': Object.freeze({
    // i18n-ignore: citation, as written
    id: 'iso-14122', region: 'EU', name: 'EN ISO 14122-3 (guard rails) and -4 (fixed ladders)',
    guard: { top: 1100, topTol: 0, topMin: 1100, opening: 500, toeMin: 100, toeGap: 10, postSpacingMax: 1500 },
    ladder: { pitch: { min: 225, max: 300 }, clearWidth: 400, extension: 1100, behind: 200, stepAcross: { min: 150, max: 300 }, fallProtectionOver: 3000, cageAlone: true, cageDefault: 'on' },
    cite: [
      // i18n-ignore: citation, as written
      { ref: 'EN ISO 14122-3 guard rails (height, openings, toe plate, post spacing)', says: 'guard 1100 mm minimum; clear openings up to 500 mm; toe plate 100 mm; posts up to 1500 mm apart', checked: 'unverified', note: 'remembered, not read: the standard is sold and the repo does not hold it. Confirm before relying on it' },
      // i18n-ignore: citation, as written
      { ref: 'EN ISO 14122-4 fixed ladders (rungs, width, cage, rests)', says: 'rungs 225 to 300 mm apart; 400 mm minimum clear width; cage when the ladder is over 3 m; 200 mm behind the rungs', checked: 'unverified', note: 'remembered, not read: same as above' },
    ],
  }),
});
export const DEFAULT_RULE = 'us-osha-1910';
export const rule = (id) => RULES[id] || RULES[DEFAULT_RULE];

const SECTIONS = {
  EN: { column: 'HEA200', beam: 'IPE300', longit: 'IPE200', brace: 'SHS80x80x5.0', main: 'IPE240', sec: 'IPE160', material: 'S355' },
  AISC: { column: 'W10x33', beam: 'W12x26', longit: 'W8x18', brace: 'HSS4X4X1/4', main: 'W10x22', sec: 'W6x15', material: 'A992' },
};

export function defaults(kind = 'rack', { code = 'EN' } = {}) {
  const s = SECTIONS[code] || SECTIONS.EN;
  if (kind === 'platform') return {
    kind, origin: [0, 0, 0], angle: 0, spansX: [3000, 3000], spansY: [3000], z: 3000, baseZ: 0, mainSection: s.main, secSection: s.sec, joist: 'y', columns: 'corners', columnSection: s.column,
    material: s.material, deck: { kind: 'grating', t: 6, barDepth: 30, barT: 3, barPitch: 30 }, openings: [], rule: DEFAULT_RULE,
  };
  if (kind === 'guard') return {
    kind, host: { plant: '', edges: [0, 1, 2, 3] }, path: [], rule: DEFAULT_RULE, top: 0, postSection: 'SHS40x40x4.0', railSection: 'CHS42.4x3.2', kneeRail: true, toePlate: 'PL5x100', postSpacingMax: 1500, gaps: [], material: s.material,
  };
  if (kind === 'ladder') return {
    kind, host: { plant: '', edge: 0, at: 1500 }, top: { p: [0, 0, 3000], n: [0, -1] }, bottomZ: 0, rule: DEFAULT_RULE, stileSection: 'PL10x65', rungSection: 'PL20x20', rungPitch: 300, clearWidth: 450,
    stepAcross: 230, cage: 'auto', material: s.material,
  };
  return {
    kind: 'rack', origin: [0, 0, 0], angle: 0, bays: [6000, 6000, 6000, 6000], width: 3000, baseZ: 0,
    tiers: [{ z: 4000, beamSection: s.beam, load: 0 }, { z: 6000, beamSection: s.beam, load: 0 }], columnSection: s.column,
    longit: { section: s.longit, tiers: 'all' }, braced: [1], brace: { section: s.brace, pattern: 'X' }, braceSides: 'both', portal: 'braced', cantilever: null, base: 'pinned', material: s.material,
  };
}

/** A stored or pasted record: every field checked, missing ones from the defaults; null when a number is out of range. */
export function clean(rec) {
  if (!rec || typeof rec !== 'object' || !KINDS.includes(rec.kind)) return null;
  const kind = rec.kind, d = defaults(kind);
  const ruleId = typeof rec.rule === 'string' && RULES[rec.rule] ? rec.rule : DEFAULT_RULE;
  let out;
  if (kind === 'rack') {
    const bays = list(rec.bays, 1000, 20000, 40, d.bays), width = num(rec.width, 1000, 12000, d.width);
    const ts = Array.isArray(rec.tiers) && rec.tiers.length && rec.tiers.length <= 8 ? rec.tiers.map((t) => ({ z: num(t?.z, 500, 40000, NaN), beamSection: str(t?.beamSection, d.tiers[0].beamSection), load: num(t?.load, 0, 1000, 0) })) : null;
    if (!bays || width === null || !ts || ts.some((t) => t.z === null || t.load === null)) return null;
    ts.sort((a, b) => a.z - b.z);
    const lg = rec.longit && typeof rec.longit === 'object' ? rec.longit : d.longit;
    const lt = lg.tiers === 'all' || lg.tiers === undefined ? 'all' : Array.isArray(lg.tiers) ? [...new Set(lg.tiers.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < ts.length))].sort((a, b) => a - b) : 'all';
    const braced = Array.isArray(rec.braced) ? [...new Set(rec.braced.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < bays.length))].sort((a, b) => a - b) : d.braced.filter((i) => i < bays.length);
    const br = rec.brace && typeof rec.brace === 'object' ? rec.brace : d.brace;
    let cant = null;
    if (rec.cantilever && typeof rec.cantilever === 'object') {
      const len = num(rec.cantilever.length, 300, 6000, 0);
      if (len === null) return null;
      if (len > 0) cant = { side: rec.cantilever.side === 'B' ? 'B' : 'A', length: len, tiers: rec.cantilever.tiers === 'all' || !Array.isArray(rec.cantilever.tiers) ? 'all' : [...new Set(rec.cantilever.tiers.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < ts.length))].sort((a, b) => a - b) };
    }
    out = {
      kind, origin: pt(rec.origin, d.origin), angle: num(rec.angle, -3600, 3600, 0), bays, width, baseZ: num(rec.baseZ, -1e6, 1e6, 0), tiers: ts, columnSection: str(rec.columnSection, d.columnSection),
      longit: { section: str(lg.section, d.longit.section), tiers: lt }, braced, brace: { section: str(br.section, d.brace.section), pattern: ['X', 'K', 'diag'].includes(br.pattern) ? br.pattern : 'X' },
      braceSides: ['both', 'A', 'B'].includes(rec.braceSides) ? rec.braceSides : 'both', portal: rec.portal === 'moment' ? 'moment' : 'braced', cantilever: cant, base: rec.base === 'fixed' ? 'fixed' : 'pinned', material: str(rec.material, d.material, 30),
    };
    if (!out.origin || Object.entries(out).some(([k, v]) => v === null && k !== 'cantilever')) return null;
    if (ts[0].z <= out.baseZ + 300) return null;
  } else if (kind === 'platform') {
    const dk = rec.deck && typeof rec.deck === 'object' ? rec.deck : d.deck;
    const ops = (Array.isArray(rec.openings) ? rec.openings : []).slice(0, 50).map((o) => ({ x: num(o?.x, -1e7, 1e7, NaN), y: num(o?.y, -1e7, 1e7, NaN), w: num(o?.w, 50, 1e5, NaN), h: num(o?.h, 50, 1e5, NaN) }));
    out = {
      kind, origin: pt(rec.origin, d.origin), angle: num(rec.angle, -3600, 3600, 0), spansX: list(rec.spansX, 500, 20000, 40, d.spansX), spansY: list(rec.spansY, 500, 20000, 40, d.spansY), z: num(rec.z, 300, 40000, d.z), baseZ: num(rec.baseZ, -1e6, 1e6, 0),
      mainSection: str(rec.mainSection, d.mainSection), secSection: str(rec.secSection, d.secSection), joist: rec.joist === 'x' ? 'x' : 'y', columns: ['corners', 'grid', 'none'].includes(rec.columns) ? rec.columns : d.columns,
      columnSection: str(rec.columnSection, d.columnSection), material: str(rec.material, d.material, 30),
      deck: { kind: dk.kind === 'chequer' ? 'chequer' : 'grating', t: num(dk.t, 2, 25, d.deck.t), barDepth: num(dk.barDepth, 15, 80, d.deck.barDepth), barT: num(dk.barT, 2, 12, d.deck.barT), barPitch: num(dk.barPitch, 15, 80, d.deck.barPitch) },
      openings: ops, rule: ruleId,
    };
    if (ops.some((o) => Object.values(o).some((v) => v === null))) return null;
    if (!out.origin || Object.values(out).some((v) => v === null) || Object.values(out.deck).some((v) => v === null)) return null;
  } else if (kind === 'guard') {
    const h = rec.host && typeof rec.host === 'object' ? rec.host : d.host;
    const path = Array.isArray(rec.path) ? rec.path.slice(0, 200).map((p) => pt(p, [NaN, 0, 0])) : [];
    const gaps = (Array.isArray(rec.gaps) ? rec.gaps : []).slice(0, 40).map((g) => ({ edge: num(g?.edge, 0, 3, 0), at: num(g?.at, 0, 1e5, NaN), width: num(g?.width, 100, 5000, NaN) }));
    out = {
      kind, host: { plant: String(h.plant || '').slice(0, 20), edges: Array.isArray(h.edges) ? [...new Set(h.edges.map(Number).filter((i) => i >= 0 && i <= 3 && Number.isInteger(i)))].sort() : [0, 1, 2, 3] }, path, rule: ruleId,
      top: num(rec.top, 0, 2000, 0), postSection: str(rec.postSection, d.postSection), railSection: str(rec.railSection, d.railSection), kneeRail: rec.kneeRail === undefined ? true : !!rec.kneeRail,
      toePlate: str(rec.toePlate, d.toePlate), postSpacingMax: num(rec.postSpacingMax, 400, 4000, d.postSpacingMax), gaps, material: str(rec.material, d.material, 30),
    };
    if (path.some((p) => p === null) || gaps.some((g) => Object.values(g).some((v) => v === null))) return null;
    if (Object.values(out).some((v) => v === null)) return null;
  } else {
    const tp = rec.top && typeof rec.top === 'object' ? rec.top : d.top, h = rec.host && typeof rec.host === 'object' ? rec.host : d.host;
    const n = Array.isArray(tp.n) && tp.n.length >= 2 ? [num(tp.n[0], -1, 1, NaN), num(tp.n[1], -1, 1, NaN)] : null;
    out = {
      kind, host: { plant: String(h.plant || '').slice(0, 20), edge: num(h.edge, 0, 3, 0), at: num(h.at, 0, 1e5, d.host.at) }, top: { p: pt(tp.p, d.top.p), n }, bottomZ: num(rec.bottomZ, -1e6, 1e6, 0), rule: ruleId,
      stileSection: str(rec.stileSection, d.stileSection), rungSection: str(rec.rungSection, d.rungSection), rungPitch: num(rec.rungPitch, 150, 500, d.rungPitch), clearWidth: num(rec.clearWidth, 300, 1000, d.clearWidth),
      stepAcross: num(rec.stepAcross, 50, 600, d.stepAcross), cage: ['auto', 'on', 'off'].includes(rec.cage) ? rec.cage : 'auto', material: str(rec.material, d.material, 30),
    };
    if (!out.top.p || !out.top.n || out.top.n.some((v) => v === null) || Math.hypot(...out.top.n) < 0.5) return null;
    if (Object.values(out).some((v) => v === null)) return null;
  }
  if (kind !== 'platform' && kind !== 'guard' && kind !== 'ladder') out.rule = ruleId;
  return out;
}

// ---- geometry helpers ----------------------------------------------------------------------------------------------------------
const frameOf = (rec) => { const a = (rec.angle || 0) * R; return { c: Math.cos(a), s: Math.sin(a) }; };
const place = (rec) => { const { c, s } = frameOf(rec), o = rec.origin; return (a, t, z) => [r3(o[0] + c * a - s * t), r3(o[1] + s * a + c * t), r3(z)]; };
const cum = (spans) => { const o = [0]; for (const v of spans) o.push(o[o.length - 1] + v); return o; };
const lenOf = (p) => p.length ?? Math.hypot(p.end[0] - p.start[0], p.end[1] - p.start[1], p.end[2] - p.start[2]);
const depthOf = (profileOf, name, d0) => { const p = profileOf && profileOf(name); return p ? (p.depth || p.width || d0) : d0; };

function secProblems(names, profileOf, out) {
  for (const n of new Set(names)) if (profileOf && !profileOf(n)) out.push({ code: 'section', fills: { name: n } });
}

// ---- rack ---------------------------------------------------------------------------------------------------------------------------
function buildRack(rec, ctx) {
  const P = place(rec), xs = cum(rec.bays), F = xs.length, z0 = rec.baseZ, tz = rec.tiers.map((t) => z0 + t.z), top = tz[tz.length - 1];
  const members = [], problems = [];
  const colRot = ((rec.angle || 0) + 90) % 360;   // the column's v lies across the rack: the tier beams land on its flange face (the face an end plate needs)
  const add = (m) => members.push({ position: 'top', rotation: 0, material: rec.material, ...m });
  secProblems([rec.columnSection, ...rec.tiers.map((t) => t.beamSection), rec.longit.section, rec.brace.section], ctx.profileOf, problems);
  for (let i = 0; i < F; i++) for (const [side, t] of [['A', 0], ['B', rec.width]]) {
    add({ key: `C-${i + 1}-${side}`, type: 'column', group: 'frame' + (i + 1), role: 'Column', profile: rec.columnSection, start: P(xs[i], t, z0), end: P(xs[i], t, top), rotation: colRot, position: 'middle' });
  }
  rec.tiers.forEach((tr, k) => {
    // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
    for (let i = 0; i < F; i++) add({ key: `B-T${k + 1}-${i + 1}`, type: 'beam', group: 'frame' + (i + 1), role: 'Tier beam', profile: tr.beamSection, start: P(xs[i], 0, tz[k]), end: P(xs[i], rec.width, tz[k]) });
    if (rec.longit.tiers === 'all' || rec.longit.tiers.includes(k)) {
      for (const [side, t] of [['A', 0], ['B', rec.width]]) for (let b = 0; b < rec.bays.length; b++) {
        // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
        add({ key: `S-T${k + 1}-${side}-${b + 1}`, type: 'beam', group: 'long' + side, role: 'Longitudinal strut', profile: rec.longit.section, start: P(xs[b], t, tz[k]), end: P(xs[b + 1], t, tz[k]) });
      }
    }
    if (rec.cantilever && (rec.cantilever.tiers === 'all' || rec.cantilever.tiers.includes(k))) {
      const A = rec.cantilever.side === 'A';
      // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
      for (let i = 0; i < F; i++) add({ key: `K-T${k + 1}-${i + 1}-${rec.cantilever.side}`, type: 'beam', group: 'frame' + (i + 1), role: 'Cantilever beam', profile: tr.beamSection, start: P(xs[i], A ? 0 : rec.width, tz[k]), end: P(xs[i], A ? -rec.cantilever.length : rec.width + rec.cantilever.length, tz[k]) });
    }
  });
  const levels = [z0, ...tz];
  const sides = rec.braceSides === 'both' ? [['A', 0], ['B', rec.width]] : rec.braceSides === 'A' ? [['A', 0]] : [['B', rec.width]];
  for (const b of rec.braced) for (const [side, t] of sides) for (let L = 0; L < levels.length - 1; L++) {
    const za = levels[L], zb = levels[L + 1], mid = (za + zb) / 2, pat = rec.brace.pattern;
    // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
    const mk = (n, a0, zz0, a1, zz1) => add({ key: `BR-${b + 1}-${side}${L ? '-L' + (L + 1) : ''}-${n}`, type: 'brace', group: 'bracing' + (b + 1) + side, role: 'Brace', profile: rec.brace.section, start: P(xs[a0], t, zz0), end: P(xs[a1], t, zz1), position: 'middle' });
    if (pat === 'X') { mk(1, b, za, b + 1, zb); mk(2, b, zb, b + 1, za); }
    else if (pat === 'diag') mk(1, b, za, b + 1, zb);
    else { mk(1, b, za, b + 1, mid); mk(2, b, zb, b + 1, mid); }   // K: both braces meet the far column at mid height
  }
  if (rec.portal === 'moment' && rec.tiers.length) problems.push({ code: 'moment', fills: {} });
  if (rec.base === 'fixed') problems.push({ code: 'fixed-base', fills: {} });
  return { members, parts: [], problems };
}

// ---- platform -----------------------------------------------------------------------------------------------------------------------
/** The platform's deck-level edges. 0 = along the first span direction at the low side, then round anticlockwise. */
export function platformEdges(rec) {
  const P = place(rec), Lx = rec.spansX.reduce((a, b) => a + b, 0), Ly = rec.spansY.reduce((a, b) => a + b, 0), zt = rec.baseZ * 0 + rec.z + (rec.deck?.t || 0);
  const mk = (a, b, n) => ({ a: P(...a, zt), b: P(...b, zt), n: [r3(n[0] * Math.cos((rec.angle || 0) * R) - n[1] * Math.sin((rec.angle || 0) * R)), r3(n[0] * Math.sin((rec.angle || 0) * R) + n[1] * Math.cos((rec.angle || 0) * R))], len: n[0] ? Ly : Lx });
  return [mk([0, 0], [Lx, 0], [0, -1]), mk([Lx, 0], [Lx, Ly], [1, 0]), mk([Lx, Ly], [0, Ly], [0, 1]), mk([0, Ly], [0, 0], [-1, 0])];
}
const tEquiv = (dk) => (dk.kind === 'grating' ? Math.round((dk.barDepth * dk.barT / dk.barPitch) * 100) / 100 : dk.t);

function buildPlatform(rec, ctx) {
  const swap = rec.joist === 'x';
  const sp = swap ? rec.spansY : rec.spansX, sq = swap ? rec.spansX : rec.spansY;   // p: along the main beams; q: across them
  const ps = cum(sp), qs = cum(sq), z = rec.z, members = [], parts = [], problems = [];
  const P0 = place(rec), P = (p, q, zz) => (swap ? P0(q, p, zz) : P0(p, q, zz));
  const add = (m) => members.push({ position: 'top', rotation: 0, material: rec.material, ...m });
  secProblems([rec.mainSection, rec.secSection, rec.columnSection], ctx.profileOf, problems);
  const at = (n, k) => (n === 'p' ? ps : qs)[k];
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  for (let j = 0; j < qs.length; j++) for (let i = 0; i < sp.length; i++) add({ key: `PM-${j + 1}-${i + 1}`, type: 'beam', group: 'platform', role: 'Main beam', profile: rec.mainSection, start: P(ps[i], qs[j], z), end: P(ps[i + 1], qs[j], z) });
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  for (let i = 0; i < ps.length; i++) for (let j = 0; j < sq.length; j++) add({ key: `PJ-${i + 1}-${j + 1}`, type: 'beam', group: 'platform', role: 'Joist', profile: rec.secSection, start: P(ps[i], qs[j], z), end: P(ps[i], qs[j + 1], z) });
  if (rec.columns !== 'none') {
    const pts = [];
    if (rec.columns === 'grid') { for (let i = 0; i < ps.length; i++) for (let j = 0; j < qs.length; j++) pts.push([i, j]); }
    else for (const i of [0, ps.length - 1]) for (const j of [0, qs.length - 1]) pts.push([i, j]);
    // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
    for (const [i, j] of pts) add({ key: `PC-${i + 1}-${j + 1}`, type: 'column', group: 'platform', role: 'Column', profile: rec.columnSection, start: P(ps[i], qs[j], rec.baseZ), end: P(ps[i], qs[j], z), rotation: ((rec.angle || 0) + (swap ? 0 : 90)) % 360, position: 'middle' });
  } else problems.push({ code: 'no-columns', fills: {} });
  // deck: one plate per cell; grating is the plate of equal weight (bar depth x thickness / pitch), said in the cut list
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  const dk = rec.deck, te = tEquiv(dk), role = dk.kind === 'grating' ? 'Grating panel' : 'Chequer plate';
  const inOp = (x0, y0, x1, y1) => { // cell in plan coordinates (x, y of the platform before the angle)
    for (const o of rec.openings) {
      const ox0 = o.x, oy0 = o.y, ox1 = o.x + o.w, oy1 = o.y + o.h;
      if (x0 >= ox0 - 1 && x1 <= ox1 + 1 && y0 >= oy0 - 1 && y1 <= oy1 + 1) return 'full';
      if (x0 < ox1 && x1 > ox0 && y0 < oy1 && y1 > oy0) return 'part';
    }
    return null;
  };
  let partial = 0, cut = 0;
  for (let i = 0; i < sp.length; i++) for (let j = 0; j < sq.length; j++) {
    const [x0, x1, y0, y1] = swap ? [qs[j], qs[j + 1], ps[i], ps[i + 1]] : [ps[i], ps[i + 1], qs[j], qs[j + 1]];
    const o = inOp(x0, y0, x1, y1);
    if (o === 'full') { cut++; continue; }
    if (o === 'part') partial++;
    const w = sq[j] - 20, len = sp[i] - 20;   // 10 mm gap round each panel; width across the joists, length along the main beams
    const pm = (ps[i] + ps[i + 1]) / 2, qm = (qs[j] + qs[j + 1]) / 2;
    parts.push({ key: `D-${i + 1}-${j + 1}`, type: 'plate', group: 'deck', role, profileName: 'PL' + te + 'x' + r1(w), material: rec.material,
      start: P(pm - len / 2, qm, z + dk.t / 2), end: P(pm + len / 2, qm, z + dk.t / 2), rotation: 0, position: 'middle', attachTo: null, holes: [], markAs: 'p', _L: len });
  }
  if (partial) problems.push({ code: 'opening-partial', fills: { n: partial } });
  if (cut) problems.push({ code: 'opening-cut', fills: { n: cut }, note: true });
  return { members, parts, problems };
}

// ---- guard --------------------------------------------------------------------------------------------------------------------------
/** Gaps in a guard's edges from the ladders that stand on its platform (a ladder opening: the clear width plus 100 mm each side), plus the guard's own gaps. */
function gapsOf(rec, lookup) {
  const gaps = rec.gaps.map((g) => ({ ...g }));
  if (lookup && lookup.all && rec.host.plant) for (const o of lookup.all()) {
    if (o.kind !== 'ladder' || !o.rec.host || o.rec.host.plant !== rec.host.plant) continue;
    const w = o.rec.clearWidth + 200;
    gaps.push({ edge: o.rec.host.edge, at: Math.max(0, o.rec.host.at - w / 2), width: w });
  }
  return gaps;
}
function buildGuard(rec, ctx) {
  const problems = [], parts = [], ru = rule(rec.rule), G = ru.guard;
  let edges = [];
  if (rec.host.plant && ctx.lookup) {
    const h = ctx.lookup(rec.host.plant);
    if (!h || h.kind !== 'platform') { problems.push({ code: 'host-gone', fills: { id: rec.host.plant } }); return { members: [], parts, problems }; }
    const all = platformEdges(h.rec);
    edges = rec.host.edges.map((e) => ({ edge: e, ...all[e] }));
  } else if (rec.path.length >= 2) {
    for (let i = 0; i + 1 < rec.path.length; i++) edges.push({ edge: i, a: rec.path[i], b: rec.path[i + 1], len: Math.hypot(rec.path[i + 1][0] - rec.path[i][0], rec.path[i + 1][1] - rec.path[i][1]) });
  } else { problems.push({ code: 'no-path', fills: {} }); return { members: [], parts, problems }; }
  secProblems([rec.postSection, rec.railSection, rec.toePlate], ctx.profileOf, problems);
  const gaps = gapsOf(rec, ctx.lookup);
  const dRail = depthOf(ctx.profileOf, rec.railSection, 42.4), dPost = depthOf(ctx.profileOf, rec.postSection, 40);
  const railTop = rec.top || r1(G.top), toeP = ctx.profileOf && ctx.profileOf(rec.toePlate), toeH = toeP ? toeP.width : 100, toeT = toeP ? toeP.depth : 5;
  const lo = G.topMin ?? G.top - G.topTol, hi = G.top + G.topTol;
  if (railTop < lo - 1e-6 || railTop > hi + 1e-6) problems.push({ code: 'rail-height', fills: { v: r1(railTop), min: r1(lo), max: r1(hi) } });
  if (toeH < G.toeMin - 1e-6) problems.push({ code: 'toe-height', fills: { v: r1(toeH), min: r1(G.toeMin) } });
  const nInter = rec.kneeRail ? 2 : 1, zToe = toeH, zUnder = railTop - dRail;
  const opening = (zUnder - zToe - nInter * dRail) / (nInter + 1);
  if (opening > G.opening + 1e-6) problems.push({ code: 'opening', fills: { v: r1(opening), max: r1(G.opening) } });
  const spMax = Math.min(rec.postSpacingMax, G.postSpacingMax ?? Infinity);
  const seen = new Set();
  for (const e of edges) {
    const L = e.len, dx = (e.b[0] - e.a[0]) / L, dy = (e.b[1] - e.a[1]) / L, dz = (e.b[2] - e.a[2]) / L;
    const Q = (s, up) => [r3(e.a[0] + dx * s), r3(e.a[1] + dy * s), r3(e.a[2] + dz * s + up)];
    const cuts = gaps.filter((g) => g.edge === e.edge || (!rec.host.plant && g.edge === e.edge)).map((g) => [g.at, Math.min(L, g.at + g.width)]).sort((a, b) => a[0] - b[0]);
    const segs = []; let cur = 0;
    for (const [a, b] of cuts) { if (a > cur + 100) segs.push([cur, a]); cur = Math.max(cur, b); }
    if (L > cur + 100) segs.push([cur, L]);
    segs.forEach(([s0, s1], si) => {
      const gk = `g${e.edge + 1}s${si + 1}`, n = Math.max(1, Math.ceil((s1 - s0) / spMax - 1e-9));
      const rk = gk + 'rail';
      const zc = railTop - dRail / 2;
      const base = { group: gk, material: rec.material, markAs: 'hr', holes: [] };
      // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
      parts.push({ ...base, key: rk, type: 'stringer', role: 'Top rail', profileName: rec.railSection, start: Q(s0, zc), end: Q(s1, zc), rotation: 0, position: 'middle', attachTo: null });
      for (let i = 0; i <= n; i++) {
        const s = s0 + (s1 - s0) * (i / n), pk = Q(s, 0).map((v) => Math.round(v)).join(',');
        if (seen.has(pk)) continue;
        seen.add(pk);
        // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
        parts.push({ ...base, key: gk + 'post' + (i + 1), type: 'column', role: 'Rail post', profileName: rec.postSection, start: Q(s, 0), end: Q(s, zc - dRail / 2), rotation: 0, position: 'middle', attachTo: rk });
      }
      for (let m = 1; m <= nInter; m++) {
        const zz = zToe + (zUnder - zToe) * (m / (nInter + 1));
        // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
        parts.push({ ...base, key: gk + 'mid' + m, type: 'stringer', role: m === 1 && nInter === 2 ? 'Knee rail' : 'Midrail', profileName: rec.railSection, start: Q(s0, zz), end: Q(s1, zz), rotation: 0, position: 'middle', attachTo: rk });
      }
      // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
      parts.push({ ...base, key: gk + 'toe', type: 'plate', role: 'Toe plate', profileName: rec.toePlate, start: Q(s0, toeH / 2), end: Q(s1, toeH / 2), rotation: 90, position: 'middle', attachTo: rk });
    });
  }
  return { members: [], parts, problems, _meta: { dPost, toeT, opening: r1(opening) } };
}

// ---- ladder -------------------------------------------------------------------------------------------------------------------------
function buildLadder(rec, ctx) {
  const problems = [], parts = [], ru = rule(rec.rule), Lr = ru.ladder;
  let top = rec.top;
  if (rec.host.plant && ctx.lookup) {
    const h = ctx.lookup(rec.host.plant);
    if (!h || h.kind !== 'platform') { problems.push({ code: 'host-gone', fills: { id: rec.host.plant } }); return { members: [], parts, problems }; }
    const e = platformEdges(h.rec)[rec.host.edge], s = Math.min(e.len, Math.max(0, rec.host.at)), k = s / e.len;
    top = { p: [r3(e.a[0] + (e.b[0] - e.a[0]) * k), r3(e.a[1] + (e.b[1] - e.a[1]) * k), e.a[2]], n: e.n };
  }
  secProblems([rec.stileSection, rec.rungSection], ctx.profileOf, problems);
  const nl = Math.hypot(top.n[0], top.n[1]), nx = top.n[0] / nl, ny = top.n[1] / nl, lx = -ny, ly = nx;   // n points out from the edge; l runs across the ladder
  const H = top.p[2] - rec.bottomZ;
  if (H < 500) { problems.push({ code: 'short', fills: { v: r1(H) } }); return { members: [], parts, problems }; }
  const stile = ctx.profileOf && ctx.profileOf(rec.stileSection), sw = stile ? stile.depth : 10;
  const half = rec.clearWidth / 2 + sw / 2, off = rec.stepAcross;   // the rung line stands `stepAcross` out from the edge of the platform
  const Q = (l, up, out = off) => [r3(top.p[0] + nx * out + lx * l), r3(top.p[1] + ny * out + ly * l), r3(top.p[2] + up)];
  const zTopStile = top.p[2] + Lr.extension, z0 = rec.bottomZ;
  const nr = Math.max(1, Math.ceil(H / Math.min(rec.rungPitch * 1.02, Lr.pitch.max) - 1e-9)), pitch = H / nr;   // the target may be missed by 2 % (a deck 6 mm thick does not add a rung); never over the rule's largest pitch
  if (pitch < Lr.pitch.min - 1e-6 || pitch > Lr.pitch.max + 1e-6) problems.push({ code: 'pitch', fills: { v: r1(pitch), min: r1(Lr.pitch.min), max: r1(Lr.pitch.max) } });
  if (rec.clearWidth < Lr.clearWidth - 1e-6) problems.push({ code: 'clear-width', fills: { v: r1(rec.clearWidth), min: r1(Lr.clearWidth) } });
  if (off < Lr.stepAcross.min - 1e-6 || off > Lr.stepAcross.max + 1e-6) problems.push({ code: 'step-across', fills: { v: r1(off), min: r1(Lr.stepAcross.min), max: r1(Lr.stepAcross.max) } });
  const high = H > Lr.fallProtectionOver;
  const cage = rec.cage === 'auto' ? Lr.cageDefault === 'on' : rec.cage === 'on';
  if (high && !(cage && Lr.cageAlone)) problems.push({ code: 'fall-protection', fills: { v: Math.round(H / FOOT * 10) / 10, limit: Math.round(Lr.fallProtectionOver / FOOT) }, note: true });
  if (cage && !Lr.cageAlone && high) problems.push({ code: 'cage-alone', fills: {}, note: true });
  const base = { group: 'ladder', material: rec.material, markAs: 'ld', holes: [] };
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  parts.push({ ...base, key: 'stileL', type: 'stringer', role: 'Ladder stile', profileName: rec.stileSection, start: Q(half, z0 - top.p[2]), end: Q(half, zTopStile - top.p[2]), rotation: 90, position: 'middle', attachTo: null });
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  parts.push({ ...base, key: 'stileR', type: 'stringer', role: 'Ladder stile', profileName: rec.stileSection, start: Q(-half, z0 - top.p[2]), end: Q(-half, zTopStile - top.p[2]), rotation: 90, position: 'middle', attachTo: 'stileL' });
  // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
  for (let k = 1; k <= nr; k++) parts.push({ ...base, key: 'rung' + k, type: 'stringer', role: 'Ladder rung', profileName: rec.rungSection, start: Q(rec.clearWidth / 2, z0 + pitch * k - top.p[2]), end: Q(-rec.clearWidth / 2, z0 + pitch * k - top.p[2]), rotation: 0, position: 'middle', attachTo: 'stileL' });
  // a cage: flat-bar hoops of six sides in a half ring behind the climber (open on the platform side), from 2.2 m above the foot up to the top landing + 1.1 m, joined by vertical bars
  if (cage) {
    const rad = 380, cen = off + Lr.behind / 2 + 100;
    const C = (a, z) => Q(Math.cos(a) * rad, z - top.p[2], cen + Math.sin(a) * rad);
    const zs = []; for (let z = z0 + 2200; z < top.p[2] + 1; z += 1200) zs.push(z);
    // i18n-ignore: mark pattern, an identifier written into marks
    zs.forEach((z, hi) => { for (let s = 0; s < 6; s++) parts.push({ ...base, key: `hoop${hi + 1}-${s + 1}`, type: 'stringer', role: 'Cage hoop', profileName: 'PL6x50', start: C(Math.PI * s / 6, z), end: C(Math.PI * (s + 1) / 6, z), rotation: 0, position: 'middle', attachTo: 'stileL' }); });
    // i18n-ignore: part role and weld note: written into marks, cut list, NC, IFC and matched by name
    if (zs.length) for (let s = 0; s <= 6; s += 1.5) { const k = Math.round(s * 2) / 2; parts.push({ ...base, key: 'cagebar' + (parts.length + 1), type: 'stringer', role: 'Cage bar', profileName: 'PL6x30', start: C(Math.PI * k / 6, zs[0]), end: C(Math.PI * k / 6, zTopStile), rotation: 0, position: 'middle', attachTo: 'stileL' }); }
  }
  return { members: [], parts, problems, _meta: { rungs: nr, pitch: r1(pitch), height: r1(H), cage } };
}

// ---- build, counts, cut list --------------------------------------------------------------------------------------------------------
export function build(rec0, ctx0 = {}) {
  const rec = clean(rec0) || null;
  if (!rec) return { members: [], parts: [], welds: [], problems: [{ code: 'record', fills: {} }], stats: { members: 0, parts: 0, kg: 0 }, rec: null };
  const ctx = { profileOf: ctx0.profileOf || (() => ({ depth: 100, width: 100 })), lookup: ctx0.lookup || null };
  const r = rec.kind === 'rack' ? buildRack(rec, ctx) : rec.kind === 'platform' ? buildPlatform(rec, ctx) : rec.kind === 'guard' ? buildGuard(rec, ctx) : buildLadder(rec, ctx);
  for (const p of r.parts) { p.length = p._L ?? Math.hypot(p.end[0] - p.start[0], p.end[1] - p.start[1], p.end[2] - p.start[2]); delete p._L; }
  const problems = r.problems.map((q) => ({ ...q }));
  const massOf = (name, L) => { const pr = ctx0.profileOf && ctx0.profileOf(name); return pr && pr.mass ? pr.mass * L / 1000 : 0; };
  const kg = r.members.reduce((a, m) => a + massOf(m.profile, Math.hypot(m.end[0] - m.start[0], m.end[1] - m.start[1], m.end[2] - m.start[2])), 0) + r.parts.reduce((a, p) => a + massOf(p.profileName, p.length), 0);
  return { members: r.members, parts: r.parts, welds: [], problems, stats: { members: r.members.length, parts: r.parts.length, kg: Math.round(kg * 10) / 10, ...(r._meta || {}) }, rec };
}

/** How many members a rack or platform makes, from the record alone (the browser tests compare the analysis and the model to this). */
export function countMembers(rec0) {
  const rec = clean(rec0);
  if (!rec) return 0;
  return build(rec, {}).members.length;
}

/** The cut list: one row per section and length with the quantity and the mass of one and of all. Grating's mass is the equivalent plate (noted). */
export function cutList(layout, { profileOf = () => null } = {}) {
  const rows = new Map();
  const put = (group, role, section, length, note) => {
    const L = Math.round(length * 10) / 10, key = section + '|' + L + '|' + group + '|' + role;
    if (!rows.has(key)) { const pr = profileOf(section); rows.set(key, { item: 0, group, role, section, length: L, qty: 0, unitKg: pr && pr.mass ? Math.round(pr.mass * L / 1000 * 100) / 100 : 0, totalKg: 0, note: note || '' }); }
    rows.get(key).qty++;
  };
  for (const m of layout.members) put(m.group.replace(/\d+$/, ''), m.role, m.profile, Math.hypot(m.end[0] - m.start[0], m.end[1] - m.start[1], m.end[2] - m.start[2]));
  // i18n-ignore: cut-list note written into the cut list file
  for (const p of layout.parts) put(p.group.replace(/^g\d+s\d+$/, 'guard'), p.role, p.profileName, p.length, /^Grating/.test(p.role) ? 'equivalent solid plate of the bars (bearing bar depth x thickness / pitch); cross bars and banding not counted' : '');
  const out = [...rows.values()].sort((a, b) => a.group.localeCompare(b.group) || a.role.localeCompare(b.role) || b.length - a.length);
  out.forEach((r, i) => { r.item = i + 1; r.totalKg = Math.round(r.unitKg * r.qty * 100) / 100; });
  return { rows: out, totalKg: Math.round(out.reduce((a, r) => a + r.totalKg, 0) * 10) / 10, count: out.reduce((a, r) => a + r.qty, 0) };
}
const csvCell = (v) => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe; };
export function cutListCsv(list) {
  // i18n-ignore: cut-list CSV header, file text
  const head = ['Item', 'Assembly', 'Part', 'Section', 'Length mm', 'Qty', 'Each kg', 'Total kg', 'Note'];
  return [head, ...list.rows.map((r) => [r.item, r.group, r.role, r.section, r.length, r.qty, r.unitKg, r.totalKg, r.note]), ['', '', '', '', '', '', 'Total', list.totalKg, '']].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
