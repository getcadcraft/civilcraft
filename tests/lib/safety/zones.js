/* SPDX-License-Identifier: Apache-2.0 */
/**
 * zones.js — zones and conduits for industrial security (0.12 EC.22.2). DOM-free.
 *
 * The idea (public in the open descriptions of the IEC 62443 series, e.g. ISA's own overview pages; we do not hold the standard): split an
 * industrial system into ZONES, groups of assets that share the same security needs, and CONDUITS, the only paths between zones; give each zone
 * a TARGET level per foundational requirement, say what the zone ACHIEVES today, and give each conduit a CAPABILITY. Everything below is
 * our reading of that idea in our words, and marked "not checked against the standard".
 *
 * The seven foundational requirements (names as the series states them) and the five levels 0 to 4 (0 no specific requirement, 4 protection
 * against an attacker with extended means, high skill and high motivation, in the usual wording) are data here, never judged:
 * FR1 identification and authentication control, FR2 use control, FR3 system integrity, FR4 data confidentiality, FR5 restricted data flow,
 * FR6 timely response to events, FR7 resource availability.
 *
 *   zone    { id, name, note, target: { FR1…FR7: 0–4 | null }, achieved: { …same } }
 *   asset   { id, name, zone, kind, critical }      kind: plc hmi engws server network safety field other
 *   conduit { id, name, from, to, capability: { FR1…FR7 }, protocols, note }
 *
 * The checks (zoneAnalysis) are plain rules, each stated in its message:
 *   - every asset sits in one known zone; every zone holds an asset; every conduit joins two different known zones;
 *   - a zone with no target at all is unfinished; an achieved level below the target is a GAP (the list a security plan works from);
 *   - a conduit weaker, on some requirement, than the stricter of the two zones it joins is flagged (our rule of thumb: the weakest link
 *     sets what an attacker gets; the standard has its own way to set a conduit's target);
 *   - a zone holding a safety asset that is joined to a zone with a lower target on any requirement is flagged for a second look.
 */
export const FRS = ['FR1', 'FR2', 'FR3', 'FR4', 'FR5', 'FR6', 'FR7'];
export const SL_MAX = 4;
export const ASSET_KINDS = ['plc', 'hmi', 'engws', 'server', 'network', 'safety', 'field', 'other'];
export const LIMITS_Z = { zones: 200, assets: 5000, conduits: 1000, text: 600 };
export const ZONES_NOTE = 'Our words, from the public idea of zones and conduits. The standard is not held: not checked against the standard.';
const ID = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
const BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g;
const txt = (v, n = LIMITS_Z.text) => String(v ?? '').replace(BAD, '').slice(0, n);
const idOf = (v) => { const s = txt(v, 64).trim().replace(/\s+/g, '-'); return ID.test(s) ? s : ''; };
const lvl = (v) => { if (v === '' || v === null || v === undefined) return null; const x = Number(v); return Number.isInteger(x) && x >= 0 && x <= SL_MAX ? x : null; };
const levels = (o) => Object.fromEntries(FRS.map((f) => [f, lvl(o && typeof o === 'object' ? o[f] : null)]));
const list = (a, n) => (Array.isArray(a) ? a.slice(0, n).filter((x) => x && typeof x === 'object') : []);

export const emptyZones = () => ({ zones: [], assets: [], conduits: [] });
export function cleanZones(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const zones = [], seen = new Set();
  for (const z of list(raw.zones, LIMITS_Z.zones)) { const id = idOf(z.id); if (!id || seen.has(id)) continue; seen.add(id); zones.push({ id, name: txt(z.name, 200), note: txt(z.note), target: levels(z.target), achieved: levels(z.achieved) }); }
  const assets = list(raw.assets, LIMITS_Z.assets).map((a) => ({ id: idOf(a.id), name: txt(a.name, 200), zone: idOf(a.zone), kind: ASSET_KINDS.includes(a.kind) ? a.kind : 'other', critical: a.critical === true || a.critical === 'true' || a.critical === 1 })).filter((a) => a.id);
  const cs = new Set(), conduits = [];
  for (const c of list(raw.conduits, LIMITS_Z.conduits)) { const id = idOf(c.id); if (!id || cs.has(id)) continue; cs.add(id); conduits.push({ id, name: txt(c.name, 200), from: idOf(c.from), to: idOf(c.to), capability: levels(c.capability), protocols: txt(c.protocols, 200), note: txt(c.note) }); }
  const aSeen = new Set(); return { zones, assets: assets.filter((a) => (aSeen.has(a.id) ? false : aSeen.add(a.id))), conduits };
}

import { msg } from './messages.js';
const P = (code, severity, text, id) => ({ id: 'zones:' + code + ':' + id, code: 'zones.' + code, severity, text, about: [{ id }] });
/**
 * Check the zones and conduits. → { problems, zones: [{ id, name, assets, kinds, conduits (ids), target (max over FRs), gaps: [{ fr, target, achieved }], unrated: [fr], neighbours }],
 *   conduits: [{ id, from, to, weaker: [{ fr, capability, needed }], unrated: [fr] }], gapCount, weakCount, matrix: { zone: { zone: [conduit ids] } } }
 */
export function zoneAnalysis(z) {
  const problems = [], byZone = new Map(z.zones.map((x) => [x.id, x]));
  const inZone = new Map(z.zones.map((x) => [x.id, []]));
  for (const a of z.assets) { if (!a.zone) problems.push(P('asset-unzoned', 'error', msg('safety.zonep.unzoned', { id: a.id }), a.id)); else if (!byZone.has(a.zone)) problems.push(P('asset-badzone', 'error', msg('safety.zonep.badzone', { id: a.id, zone: a.zone }), a.id)); else inZone.get(a.zone).push(a); }
  const out = { zones: [], conduits: [], gapCount: 0, weakCount: 0, matrix: {} };
  const joins = new Map(z.zones.map((x) => [x.id, []]));
  for (const c of z.conduits) {
    const ok = byZone.has(c.from) && byZone.has(c.to);
    if (!ok) problems.push(P('conduit-end', 'error', msg('safety.zonep.conduitend', { id: c.id, from: c.from || msg('safety.zonep.nothing'), to: c.to || msg('safety.zonep.nothing') }), c.id));
    else if (c.from === c.to) problems.push(P('conduit-same', 'warning', msg('safety.zonep.conduitsame', { id: c.id, zone: c.from }), c.id));
    else { joins.get(c.from).push(c); joins.get(c.to).push(c); (out.matrix[c.from] = out.matrix[c.from] || {})[c.to] = [...(out.matrix[c.from][c.to] || []), c.id]; }
  }
  for (const x of z.zones) {
    const as = inZone.get(x.id), gaps = [], unrated = [], any = FRS.some((f) => x.target[f] !== null);
    if (!as.length) problems.push(P('zone-empty', 'warning', msg('safety.zonep.empty', { id: x.id }), x.id));
    if (!any) problems.push(P('zone-notarget', 'warning', msg('safety.zonep.notarget', { id: x.id }), x.id));
    for (const f of FRS) {
      const t = x.target[f], a = x.achieved[f];
      if (t === null) continue;
      if (a === null) unrated.push(f); else if (a < t) gaps.push({ fr: f, target: t, achieved: a });
    }
    for (const g of gaps) problems.push(P('zone-gap', 'warning', msg('safety.zonep.gap', { id: x.id, fr: g.fr, achieved: g.achieved, target: g.target }), x.id + ':' + g.fr));
    if (unrated.length) problems.push(P('zone-unrated', 'info', msg('safety.zonep.unrated', { id: x.id, frs: unrated.join(', ') }), x.id));
    out.gapCount += gaps.length;
    const mine = joins.get(x.id), nb = [...new Set(mine.map((c) => (c.from === x.id ? c.to : c.from)))];
    if (z.zones.length > 1 && !mine.length) problems.push(P('zone-isolated', 'info', msg('safety.zonep.isolated', { id: x.id }), x.id));
    if (as.some((a) => a.kind === 'safety')) for (const n of nb) { const o = byZone.get(n), low = FRS.filter((f) => o.target[f] !== null && x.target[f] !== null && o.target[f] < x.target[f]); if (low.length) problems.push(P('safety-neighbour', 'warning', msg('safety.zonep.neighbour', { id: x.id, other: n, frs: low.join(', ') }), x.id + ':' + n)); }
    out.zones.push({ id: x.id, name: x.name, assets: as.length, kinds: [...new Set(as.map((a) => a.kind))], conduits: mine.map((c) => c.id), target: Math.max(-1, ...FRS.map((f) => (x.target[f] === null ? -1 : x.target[f]))), gaps, unrated, neighbours: nb });
  }
  for (const c of z.conduits) {
    const A = byZone.get(c.from), B = byZone.get(c.to), weaker = [], unrated = [];
    if (A && B && A !== B) for (const f of FRS) {
      const need = Math.max(A.target[f] ?? -1, B.target[f] ?? -1); if (need < 0) continue;
      if (c.capability[f] === null) unrated.push(f); else if (c.capability[f] < need) weaker.push({ fr: f, capability: c.capability[f], needed: need });
    }
    for (const w of weaker) problems.push(P('conduit-weak', 'warning', msg('safety.zonep.weak', { id: c.id, fr: w.fr, capability: w.capability, needed: w.needed }), c.id + ':' + w.fr));
    if (unrated.length) problems.push(P('conduit-unrated', 'info', msg('safety.zonep.nocap', { id: c.id, frs: unrated.join(', ') }), c.id));
    out.weakCount += weaker.length; out.conduits.push({ id: c.id, from: c.from, to: c.to, weaker, unrated });
  }
  return { ...out, problems };
}

/** The zones and conduits as a layout for a picture: zones on a ring, conduits as lines. → { w, h, nodes: [{ id, x, y, r }], edges: [{ id, a, b }] } (no DOM) */
export function zoneLayout(z) {
  const n = z.zones.length, W = 520, H = 340, cx = W / 2, cy = H / 2, R = n <= 1 ? 0 : Math.min(W, H) / 2 - 55;
  const nodes = z.zones.map((q, i) => { const a = (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2; return { id: q.id, x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), r: 34 }; });
  const at = new Map(nodes.map((q) => [q.id, q]));
  return { w: W, h: H, nodes, edges: z.conduits.filter((c) => at.has(c.from) && at.has(c.to) && c.from !== c.to).map((c) => ({ id: c.id, a: at.get(c.from), b: at.get(c.to) })) };
}
export function zonesCsv(z) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [[msg('safety.csv.kind'), msg('safety.csv.id'), msg('safety.csv.name'), msg('safety.csv.fromzone'), msg('safety.csv.to'), ...FRS.map((f) => msg('safety.csv.frtarget', { fr: f })), ...FRS.map((f) => msg('safety.csv.frachieved', { fr: f }))].join(',')];
  const v = (x) => (x === null ? '' : x);
  for (const q of z.zones) lines.push(['zone', q.id, q.name, '', '', ...FRS.map((f) => v(q.target[f])), ...FRS.map((f) => v(q.achieved[f]))].map(cell).join(','));
  for (const c of z.conduits) lines.push(['conduit', c.id, c.name, c.from, c.to, ...FRS.map((f) => v(c.capability[f])), ...FRS.map(() => '')].map(cell).join(','));
  for (const a of z.assets) lines.push(['asset', a.id, a.name, a.zone, a.critical ? msg('safety.csv.critical', { kind: a.kind }) : a.kind, ...FRS.map(() => ''), ...FRS.map(() => '')].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
