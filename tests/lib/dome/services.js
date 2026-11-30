/* SPDX-License-Identifier: Apache-2.0 */
/**
 * services.js — what passes through the shell, and places kept for later (0.12.1 DOME.13, lane pitfalls; problems 4 and 6 of the design checks). Host-free; millimetres;
 * the dome's own axes.
 *
 * PENETRATIONS: a list the person fills, `services: [{ kind (vent | exhaust | supply | return | conduit | flue), dia, where ('shell' | 'stem' | 'floor'), az, z, offset }]`.
 * Each is a small round hole with a sleeve: drawn as a sleeve element (a hollow tube, a closed mesh, group `services`) and counted. The concrete a sleeve takes out (its outer circle through the
 * concrete's thickness there) comes OFF the shell, stem or slab concrete rows in the quantities (0.12.1 DOME.35) and the report says so; the drawn shell is not cut. Each is checked, by a typed margin (starting figure 150 mm:
 * ours, not from a standard), for being clear of every opening (and its frame band), of every floor's edge, and of every other penetration; and, when the person ticks "keep
 * the crown whole", for staying out of the crown zone (a share of the span from the axis, starting 0.25: ours). A shell or stem position needs a ROUND plan (the lines of
 * pitgeom.js); on another plan the list is kept and counted and the checks that need a position say so.
 * SERVICE ZONES: `serviceZones: [{ kind ('chase' | 'trench'), az, width, depth, length, offset }]`: a vertical chase on the inside face (length = its height) or a floor trench
 * (length along az from `offset` out from the axis; depth below the floor), each a marked volume (an `ext` prism, group `services`) for runs that stay reachable.
 * PLACES FOR LATER: an opening marked `later: true` is left OUT of the cut (design() removes it from the list the builder gets, so the shell stays whole there); its
 * frame concrete and trim bars come from a second build of just those openings (`laterBuild`): the honest answer to "you cannot saw a new opening into a finished shell".
 */
import { el, COLORS } from './build.js';
import { buildFree } from './freebuild.js';
import { meshCheck } from './surface.js';
import { profile } from './openings.js';
import { rebar } from './rebar.js';
import { shellLines, facePoint, roundPlan, freeFacePoint } from './pitgeom.js';

export const SERVICE_KINDS = ['vent', 'exhaust', 'supply', 'return', 'conduit', 'flue'];
export const SERVICE_WHERE = ['shell', 'stem', 'floor'];
export const ZONE_KINDS = ['chase', 'trench'];
export const MAX_SERVICES = 40, MAX_ZONES = 12;
/** Starting figures (NOT FROM ANY STANDARD): the clear margin, the sleeve's wall, a pipe's diameter and the crown zone's share of the span. */
export const SERVICE_START = { margin: 150, sleeveWall: 6, dia: 100, crownZone: 0.25, zoneWidth: 600, zoneDepth: 150, zoneHeight: 2400 };
const SLEEVE_COLOR = '#c0504d', ZONE_COLOR = '#7a9ec9';
const DEG = Math.PI / 180;

const num = (v, lo, hi, dflt) => { if (v === undefined || v === null || v === '') return { v: dflt, bad: false, miss: true }; const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? { v: n, bad: false, miss: false } : { v: dflt, bad: true, lo, hi }; };

/** The typed services, zones and limits, cleaned. Never throws. → { list: [{ n, kind, where, dia, az, z, offset }], zones: [{ n, kind, az, width, depth, length, offset }], keepCrown, margin, marginFrom, crownZone, problems }. */
export function cleanServiceInput(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, problems = [], list = [], zones = [];
  (Array.isArray(src.services) ? src.services : []).slice(0, MAX_SERVICES).forEach((s, i) => {
    if (!s || typeof s !== 'object') { problems.push({ field: 'services', why: 'row', n: i + 1 }); return; }
    const kind = SERVICE_KINDS.includes(s.kind) ? s.kind : 'vent', where = SERVICE_WHERE.includes(s.where) ? s.where : 'shell', out = { n: i + 1, i, kind, where };
    for (const [k, lo, hi, dflt] of [['dia', 10, 1000, SERVICE_START.dia], ['az', 0, 360, 0], ['z', 0, 100000, 1500], ['offset', 0, 50000, 0]]) {
      const r = num(s[k], lo, hi, dflt);
      if (r.bad) problems.push({ field: 'services', why: 'range', n: i + 1, part: k, lo, hi });
      out[k] = r.v;
    }
    out.az = out.az % 360;
    list.push(out);
  });
  (Array.isArray(src.serviceZones) ? src.serviceZones : []).slice(0, MAX_ZONES).forEach((s, i) => {
    if (!s || typeof s !== 'object') return;
    const kind = ZONE_KINDS.includes(s.kind) ? s.kind : 'chase', out = { n: i + 1, i, kind };
    for (const [k, lo, hi, dflt] of [['az', 0, 360, 0], ['width', 100, 3000, SERVICE_START.zoneWidth], ['depth', 50, 1500, SERVICE_START.zoneDepth], ['length', 100, 30000, kind === 'chase' ? SERVICE_START.zoneHeight : 2000], ['offset', 0, 50000, 0]]) {
      const r = num(s[k], lo, hi, dflt);
      if (r.bad) problems.push({ field: 'serviceZones', why: 'range', n: i + 1, part: k, lo, hi });
      out[k] = r.v;
    }
    out.az = out.az % 360;
    zones.push(out);
  });
  const m = num(src.serviceMargin, 0, 1000, SERVICE_START.margin), cz = num(src.crownZone, 0.05, 0.6, SERVICE_START.crownZone);
  if (m.bad) problems.push({ field: 'serviceMargin', why: 'range', lo: 0, hi: 1000 });
  return { list, zones, keepCrown: src.keepCrown === true || src.keepCrown === 'true' || src.keepCrown === 1, margin: m.v, marginFrom: m.miss || m.bad ? 'start' : 'yours', crownZone: cz.v, problems };
}

/** A closed, outward-wound triangle mesh of a hollow tube: centre c, unit axis u, inner and outer radius, length. seg = sides. */
export function tubeMesh(c, u, rIn, rOut, len, seg = 24) {
  const ref = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e1 = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]];
  const l1 = Math.hypot(...e1); e1 = e1.map((x) => x / l1);
  const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];   // u x e1, so that e1 x e2 = u
  const P = [], I = [];
  const ring = (r, h) => { const s = P.length / 3; for (let k = 0; k < seg; k++) { const a = (2 * Math.PI * k) / seg, ca = Math.cos(a), sa = Math.sin(a); for (let j = 0; j < 3; j++) P.push(c[j] + u[j] * h + r * (ca * e1[j] + sa * e2[j])); } return s; };
  const ob = ring(rOut, -len / 2), ot = ring(rOut, len / 2), ib = ring(rIn, -len / 2), it = ring(rIn, len / 2);
  for (let k = 0; k < seg; k++) {
    const k1 = (k + 1) % seg;
    I.push(ob + k, ob + k1, ot + k1, ob + k, ot + k1, ot + k);            // outer wall, outward
    I.push(ib + k, it + k1, ib + k1, ib + k, it + k, it + k1);            // inner wall, towards the axis
    I.push(it + k, ot + k, ot + k1, it + k, ot + k1, it + k1);            // the top ring
    I.push(ib + k, ob + k1, ob + k, ib + k, ib + k1, ob + k1);            // the bottom ring
  }
  return { positions: P, indices: I };
}

const clearToOpening = (o, d, pt, az, z, rad, frameOn) => {
  const dAz = ((((az - o.az) % 360) + 540) % 360 - 180) * DEG;
  if (Math.abs(dAz) > Math.PI / 2) return Infinity;
  const pr = profile({ ...o, head: o.sill + o.height, headKind: o.head && o.head !== 'flat' ? o.head : 'flat' }), t = pt.r * Math.sin(dAz);
  return pr.dist(t, z) - rad - (frameOn ? d.frameWidth : 0);
};

/**
 * The penetrations and zones placed and checked. → { items: [{ …item, placed, point, rad, issues: [{ code, … }] }], zones, elements, rows, margin, keepCrown } (plain data
 * plus the elements). `openings` = every opening of the design, those left for later included (a place for a door is a place to keep clear).
 */
export function servicesBuild(d, built, inp, openings) {
  const lines = shellLines(d), out = { items: [], zones: [], elements: [], rows: [], margin: inp.margin, marginFrom: inp.marginFrom, keepCrown: inp.keepCrown, round: !!lines, input: inp };
  if (!inp.list.length && !inp.zones.length) return out;
  const frameOn = d.frameWidth > 0 && d.frameExtra > 0, a = d.diameter / 2, hs = d.stem || 0, floors = d.floors || [];
  const tb = d.shell + d.thicken, wall = SERVICE_START.sleeveWall;
  for (const s of inp.list) {
    const rad = s.dia / 2 + wall, it = { ...s, rad, issues: [], placed: false, point: null };
    if (s.where === 'floor') {
      const t = s.az * DEG; it.point = { x: s.offset * Math.cos(t), y: s.offset * Math.sin(t), z: 0, nx: 0, ny: 0, nz: 1, r: s.offset }; it.placed = true;
      if (lines && s.offset > lines.floorR - rad - inp.margin) it.issues.push({ code: 'edge', clear: Math.max(0, lines.floorR - rad - s.offset), margin: inp.margin });
    } else if (!lines && !(d.shape === 'torus') && freeFacePoint(d, built, s.az, Math.min(s.z, 1))) {   // 0.12.1 DOME.35: an oval or long plan, from the real plan outline
      const z = s.where === 'stem' ? Math.min(s.z, Math.max(hs, 0)) : s.z;
      if (s.where === 'stem' && hs <= 0) it.issues.push({ code: 'nostem' });
      else if (s.where === 'stem' && s.z > hs) it.issues.push({ code: 'stemhigh', stem: hs, z: s.z });
      else {
        const p = freeFacePoint(d, built, s.az, z);
        if (!p) it.issues.push({ code: 'toohigh', top: 0, z: s.z });
        else {
          it.point = p; it.placed = true;
          for (const [i, o] of openings.entries()) { const clear = clearToOpening(o, d, p, s.az, p.z, rad, frameOn); if (clear < inp.margin) it.issues.push({ code: 'opening', opening: i + 1, clear: Math.max(0, clear), margin: inp.margin }); }
          for (const f of floors) { const lo = f.level - f.thickness - inp.margin, hi = f.level + inp.margin; if (p.z + rad > lo && p.z - rad < hi) it.issues.push({ code: 'floor', floor: f.n, level: f.level, clear: Math.max(0, Math.min(Math.abs(p.z - f.level), Math.abs(p.z - (f.level - f.thickness))) - rad), margin: inp.margin }); }
        }
      }
    } else if (lines) {
      const z = s.where === 'stem' ? Math.min(s.z, Math.max(hs, 0)) : s.z;
      if (s.where === 'stem' && hs <= 0) it.issues.push({ code: 'nostem' });
      else if (s.where === 'stem' && s.z > hs) it.issues.push({ code: 'stemhigh', stem: hs, z: s.z });
      else if (s.where === 'shell' && s.z >= lines.top - rad) it.issues.push({ code: 'toohigh', top: lines.top, z: s.z });
      else {
        it.point = facePoint(lines, s.az, z); it.placed = true;
        const p = it.point;
        for (const [i, o] of openings.entries()) {
          const clear = clearToOpening(o, d, p, s.az, p.z, rad, frameOn);
          if (clear < inp.margin) it.issues.push({ code: 'opening', opening: i + 1, clear: Math.max(0, clear), margin: inp.margin });
        }
        for (const f of floors) {
          const lo = f.level - f.thickness - inp.margin, hi = f.level + inp.margin;
          if (p.z + rad > lo && p.z - rad < hi) it.issues.push({ code: 'floor', floor: f.n, level: f.level, clear: Math.max(0, Math.min(Math.abs(p.z - (f.level)), Math.abs(p.z - (f.level - f.thickness))) - rad), margin: inp.margin });
        }
        if (inp.keepCrown && p.r < inp.crownZone * a) it.issues.push({ code: 'crown', r: p.r, limit: inp.crownZone * a });
      }
    }
    out.items.push(it);
  }
  // each against each other (centre to centre on the face, less both radii)
  for (let i = 0; i < out.items.length; i++) for (let j = i + 1; j < out.items.length; j++) {
    const p = out.items[i], q = out.items[j];
    if (!p.point || !q.point) continue;
    if ((p.where === 'floor') !== (q.where === 'floor')) continue;
    const gap = Math.hypot(p.point.x - q.point.x, p.point.y - q.point.y, p.point.z - q.point.z) - p.rad - q.rad;
    if (gap < inp.margin) { p.issues.push({ code: 'near', other: q.n, clear: Math.max(0, gap), margin: inp.margin }); }
  }
  // the sleeves as elements: a tube from the form's face inward across the foam and the concrete (a floor sleeve: down through the slab)
  for (const it of out.items) {
    if (!it.placed || !it.point) continue;
    const p = it.point, len = it.where === 'floor' ? (d.slab > 0 ? d.slab : 100) : d.foam + tb;
    const u = it.where === 'floor' ? [0, 0, 1] : [p.nx, p.ny, p.nz], c = it.where === 'floor' ? [p.x, p.y, -len / 2] : [p.x - u[0] * len / 2, p.y - u[1] * len / 2, p.z - u[2] * len / 2];
    const m = tubeMesh(c, u, it.dia / 2, it.rad, len), v = meshCheck(m).volume;
    const e = el('service' + it.n, 'services', 'IFCBUILDINGELEMENTPROXY', 'Sleeve ' + it.n + ' (' + it.kind + ')', 'sleeve', SLEEVE_COLOR, { predefined: 'USERDEFINED', props: { Kind: it.kind, DiameterMm: it.dia, Where: it.where, AzimuthDeg: it.az, HeightMm: it.where === 'floor' ? 0 : it.z } });
    e.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); e.qty.volume = v; e.objectType = 'Sleeve';
    out.elements.push(e); it.volume = v;
    // 0.12.1 DOME.35: the hole the sleeve leaves in the concrete (the whole sleeve's outer circle through the concrete's thickness there) comes OFF the concrete rows
    const tconc = it.where === 'floor' ? len : d.shell + d.thicken * (1 - Math.min(1, Math.max(0, (p.z - hs) / d.height)));
    it.concrete = Math.PI * it.rad * it.rad * Math.max(0, tconc); it.concreteRow = it.where === 'floor' ? 'concrete.slab' : it.where === 'stem' ? 'concrete.stem' : 'concrete.shell';
  }
  // the zones: a chase on the inside face, a trench in the floor
  const floorR = lines ? lines.floorR : a - d.foam - tb;
  for (const z of inp.zones) {
    const t = z.az * DEG, c = Math.cos(t), s = Math.sin(t), W = z.width / 2, issues = [];
    let outline, z0, z1, vol;
    if (z.kind === 'chase') {
      const r0 = floorR - z.depth, r1 = floorR;
      outline = [[r0, -W], [r1, -W], [r1, W], [r0, W]].map(([r, w]) => [r * c - w * s, r * s + w * c]);
      z0 = 0; z1 = z.length; vol = z.width * z.depth * z.length;
      const half = Math.asin(Math.min(1, (z.width / 2) / Math.max(1, a)));
      for (const [i, o] of openings.entries()) {
        const dAz = Math.abs(((((z.az - o.az) % 360) + 540) % 360 - 180)) * DEG;
        if (dAz < half + Math.asin(Math.min(1, o.width / 2 / a)) && o.sill < z1 && o.sill + o.height > z0) issues.push({ code: 'zoneopening', opening: i + 1 });
      }
    } else {
      const r0 = z.offset, r1 = z.offset + z.length;
      outline = [[r0, -W], [r1, -W], [r1, W], [r0, W]].map(([r, w]) => [r * c - w * s, r * s + w * c]);
      z0 = -z.depth; z1 = 0; vol = z.width * z.length * z.depth;
      if (lines && r1 > floorR) issues.push({ code: 'trenchlong', max: floorR - r0 });
    }
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const e = el('zone' + z.n, 'services', 'IFCBUILDINGELEMENTPROXY', (z.kind === 'chase' ? 'Service chase ' : 'Floor trench ') + z.n, 'zone', ZONE_COLOR, { predefined: 'USERDEFINED', props: { Kind: z.kind, WidthMm: z.width, DepthMm: z.depth, LengthMm: z.length } });
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    e.pieces.push({ ext: true, outline, holes: [], z0, z1 }); e.qty.volume = vol; e.objectType = z.kind === 'chase' ? 'Service chase' : 'Floor trench'; e.alpha = 0.5;
    out.elements.push(e); out.zones.push({ ...z, volume: vol, issues });
  }
  const chase = out.zones.filter((z) => z.kind === 'chase').reduce((t, z) => t + z.volume, 0) / 1e9, trench = out.zones.filter((z) => z.kind === 'trench').reduce((t, z) => t + z.volume, 0) / 1e9;
  const taken = {}; for (const it of out.items) if (it.concrete > 0) taken[it.concreteRow] = (taken[it.concreteRow] || 0) + it.concrete / 1e9;
  out.concreteTaken = taken;
  out.rows = [{ id: 'services.count', group: 'inside', value: out.items.length, unit: '', note: 'sleeves' }, { id: 'zones.chase', group: 'inside', value: chase, unit: 'm3', note: 'marked' }, { id: 'zones.trench', group: 'inside', value: trench, unit: 'm3', note: 'marked' }].filter((r) => r.value > 0);
  return out;
}

/** The marks for openings left for later and their frames: the second build. → { items, elements, frameVolume, trim: [{ mark, face, size, shape, number, length, total, mass, zone }], trimLength (m), trimMass (kg), problems } or null. */
export function laterBuild(d, barIn, spec, opt = {}) {
  const list = d.laterOpenings;
  if (!list || !list.length || d.shape === 'torus') return null;
  const dL = { ...d, openings: list.map((o) => { const x = { ...o }; delete x.later; return x; }), floors: [], laterOpenings: undefined };
  const bL = buildFree(dL, { grid: opt.grid });
  const frame = bL.metrics.frameVolume || 0, elements = [];
  if (frame > 0) {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const e = el('laterframe', 'later', 'IFCBUILDINGELEMENTPROXY', 'Frames for openings kept for later', 'concrete', COLORS.concrete, { predefined: 'USERDEFINED', props: { Openings: list.length, FrameWidthMm: d.frameWidth, FrameExtraMm: d.frameExtra } });
    for (const key of ['shell', 'stem']) {
      const s = bL.elements.find((x) => x.key === key);
      if (s && s.qty.frame > 0) { const pc = s.pieces[s.pieces.length - 1]; if (pc && pc.mesh) e.pieces.push({ mesh: true, positions: pc.positions, indices: pc.indices }); }
    }
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    e.qty.volume = frame; e.objectType = 'Frame for a later opening'; elements.push(e);
  }
  let trim = [];
  if (d.barDia > 0 && d.barSpacing > 0) {
    try {
      const rb = rebar(dL, bL, barIn, spec, { coarse: true });
      if (rb.applicable) trim = rb.rows.filter((r) => r.set === 'trim').map((r) => { const x = { ...r }; delete x.group; return x; });
    } catch { trim = []; }
  }
  const items = list.map((o, i) => ({ n: o.n || i + 1, az: o.az, width: o.width, height: o.height, sill: o.sill, head: o.head || 'flat', kind: o.kind }));
  return { items, elements, frameVolume: frame, trim, trimLength: trim.reduce((t, r) => t + r.total, 0), trimMass: trim.reduce((t, r) => t + r.mass, 0), problems: bL.problems };
}

/** The dashed marks of openings kept for later in the plan (layer DOME-LATER): the arc at the outside and at the inside of the shell, the two jambs and a word. words: { later }. Round plans. */
export function laterPlanEnts(result, words = {}) {
  const d = result.design, L = result.later, out = [];
  if (!L || !L.items.length || !roundPlan(d)) return out;
  const a = d.diameter / 2, rIn = a - d.foam - d.shell - d.thicken;
  for (const o of L.items) {
    const half = Math.asin(Math.min(1, o.width / 2 / a)), c = o.az * DEG;
    out.push({ type: 'arc', layer: 'DOME-LATER', c: [0, 0], r: a, a0: c - half, a1: c + half }, { type: 'arc', layer: 'DOME-LATER', c: [0, 0], r: rIn, a0: c - half, a1: c + half });
    for (const sg of [-1, 1]) out.push({ type: 'line', layer: 'DOME-LATER', a: [rIn * Math.cos(c + sg * half), rIn * Math.sin(c + sg * half)], b: [a * Math.cos(c + sg * half), a * Math.sin(c + sg * half)] });
    out.push({ type: 'text', layer: 'DOME-LATER', at: [(a + 350) * Math.cos(c), (a + 350) * Math.sin(c)], h: 130, s: (words.later || 'later') + ' ' + o.n, ha: 'center' });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------- findings
const fig = (id, value, unit) => ({ id, value, unit });
const mkF = (kind, problem, level, vars, figures, fix, n) => ({ id: n === undefined || n === null ? kind : kind + '.' + n, kind, problem, level, title: 'dome.pit.' + kind + '.title', why: 'dome.pit.' + kind + '.why', vars: { ...vars, ...(n === undefined || n === null ? {} : { n }) }, figures, fix });
const fixOf = (kind, patch, vars = {}) => ({ label: 'dome.pit.' + kind + '.fix', vars, patch });
const sub = (f, k) => { f.id += '-' + k; return f; };   // two findings of one kind on one penetration (two openings, two floors) keep their own ids

/** Findings for problem 4 (services) from result.services. ctx is for the caller's counts. */
export function serviceFindings(result, raw, ctx = {}) {
  const S = result.services, out = [];
  const inp = (S && S.input) || cleanServiceInput(raw), d = result.design;
  if (!S || (!S.items.length && !S.zones.length)) {
    // 0.12 DOME.25: pipes and vents are the same in every building, so the building steps do not ask for them; the design says when none is marked (and no later opening is marked
    // either: that is the same wish for a hole, seen from the other side). A dome in which nothing is marked is "look at" with a button that opens the section.
    out.push(mkF('noservices', 4, ctx.laterN ? 'ok' : 'look', {}, [], ctx.laterN ? null : { label: 'dome.pit.noservices.fix', vars: {}, patch: { open: 'services' } }));
  } else {
    const list = inp.list;
    const swap = (i, set) => ({ services: list.map((x, k) => (k === i ? { ...x, ...set } : { ...x })) });
    for (const it of S.items) {
      if (!it.placed && !it.issues.length && it.where !== 'floor') { out.push(mkF('svcunplaced', 4, 'ok', { kind: it.kind }, [], null, it.n)); continue; }
      for (const is of it.issues) {
        if (is.code === 'opening') {
          // the smallest turn round the dome that clears every opening (up to a quarter turn either way)
          let best = null;
          for (let k = 1; k <= 180 && best === null; k++) for (const sg of [1, -1]) {
            const az = (((it.az + sg * k * 0.5) % 360) + 360) % 360, p = facePoint(shellLines(d), az, it.point.z);
            const ok = (result.dome.openings || []).every((o) => clearToOpening(o, d, p, az, p.z, it.rad, d.frameWidth > 0 && d.frameExtra > 0) >= inp.margin) && !S.items.some((q) => q !== it && q.point && q.where !== 'floor' && Math.hypot(p.x - q.point.x, p.y - q.point.y, p.z - q.point.z) - it.rad - q.rad < inp.margin);
            if (ok) { best = az; break; }
          }
          out.push(sub(mkF('svcopening', 4, 'act', { opening: is.opening, kind: it.kind }, [fig('clear', is.clear, 'mm'), fig('margin', is.margin, 'mm'), fig('dia', it.dia, 'mm')], best === null ? null : fixOf('svcopening', swap(it.i, { az: Math.round(best * 100) / 100 }), { az: Math.round(best * 100) / 100 }), it.n), is.opening));
        } else if (is.code === 'floor') {
          const z = Math.ceil(is.level + inp.margin + it.rad + 1);
          out.push(sub(mkF('svcfloor', 4, 'act', { floor: is.floor, kind: it.kind }, [fig('clear', is.clear, 'mm'), fig('margin', is.margin, 'mm')], fixOf('svcfloor', swap(it.i, { z }), { z }), it.n), is.floor));
        } else if (is.code === 'near') out.push(sub(mkF('svcnear', 4, 'act', { other: is.other, kind: it.kind }, [fig('clear', is.clear, 'mm'), fig('margin', is.margin, 'mm')], null, it.n), is.other));
        else if (is.code === 'crown') out.push(mkF('svccrown', 4, 'act', { kind: it.kind }, [fig('radius', is.r, 'mm'), fig('limit', is.limit, 'mm')], null, it.n));
        else if (is.code === 'stemhigh' || is.code === 'nostem') out.push(mkF('svcstem', 4, 'act', { kind: it.kind, none: is.code === 'nostem' }, [fig('stem', is.stem || 0, 'mm'), fig('height', is.z || it.z, 'mm')], fixOf('svcstem', swap(it.i, { where: 'shell' })), it.n));
        else if (is.code === 'toohigh') out.push(mkF('svchigh', 4, 'act', { kind: it.kind }, [fig('height', is.z, 'mm'), fig('top', is.top, 'mm')], null, it.n));
        else if (is.code === 'edge') out.push(mkF('svcedge', 4, 'act', { kind: it.kind }, [fig('clear', is.clear, 'mm'), fig('margin', is.margin, 'mm')], null, it.n));
      }
    }
    for (const z of S.zones) for (const is of z.issues) {
      if (is.code === 'zoneopening') out.push(mkF('zoneopening', 4, 'act', { opening: is.opening }, [], null, z.n));
      else if (is.code === 'trenchlong') out.push(mkF('zonelong', 4, 'act', {}, [fig('max', is.max, 'mm')], null, z.n));
    }
    const by = {}; for (const it of S.items) by[it.kind] = (by[it.kind] || 0) + 1;
    out.push(mkF('services', 4, 'ok', { count: S.items.length, zones: S.zones.length }, [...Object.keys(by).map((k) => fig('kind.' + k, by[k], '')), fig('margin', inp.margin, 'mm')]));
  }
  out.push(mkF('warmair', 4, 'ok', {}, []));
  out.push(mkF('access', 4, 'ok', { zones: S ? S.zones.length : 0 }, []));
  return out;
}
