/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browse.js — the tree of a board for the Board design browser (0.13 MW.89, lane 1). DOM-free. Our own design.
 *
 *   browseTree(board, { circuit, problems, groups, connect }) → { sheets, parts, nets, groups, layers, problems, counts }
 *     parts   { id: 'part:R17', ref, value, package, side, at: [x, y], nets: [names], sheet }
 *     nets    { id: 'net:CLK', name, pads, routed: { n, of } | null, length (mm of copper, vias and tracks), parts: [refs] }
 *     layers  { id: 'layer:PCB-TOP', name, count }   (the drawing layers the board is drawn on, with how many objects each holds)
 *     groups  { id: 'group:Memory', name, nets: [names] }  (net groups of length matching, when given)
 *     sheets  { id: 'sheet:Name', name, parts: [ids] }  (only when `circuit` = { name, refs?: { ref: sheetName } } is given)
 *     problems { id, text key, severity, parts: [ids], nets: [ids], at }  (from a drc result's problems)
 *   Ids are built from names, so a selection survives a rebuild.
 *   routed: copper joined pads of the net out of pads-1 joins needed; null when the board is too big to test (connect:true forces it).
 *   filterTree(tree, text) → the same shape with only the matching rows (reference, value, package, net name; case-blind) and counts per group.
 *   extentOf(board, id) → [x0, y0, x1, y1] in mm of a part, net, layer or problem, or null.
 *   entitiesOf(ents, id) / idOfEntity(ents, i) → which drawn objects (boardEnts list, index) belong to an id, and back (a pad or a track gives its net first
 *     unless asked for the part: idOfEntity(ents, i, 'part')).
 *   tagEnts(board, ents) → the same list, each object carrying { ref } or { net } where it belongs to a part or a net (what a host stores with the shape).
 */
import { connectivity } from './drc.js';
import { netLength } from './lengthmatch.js';
import { boardEnts } from './boarddraw.js';

const nm = (s) => String(s || '');
const box = (pts, r = 0) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p[0] - r); y0 = Math.min(y0, p[1] - r); x1 = Math.max(x1, p[0] + r); y1 = Math.max(y1, p[1] + r); } return Number.isFinite(x0) ? [x0, y0, x1, y1] : null; };
const merge = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
export const partId = (ref) => 'part:' + ref, netId = (n) => 'net:' + n;
const packageOf = (p) => p.footprint || '';

export function browseTree(board, { circuit = null, problems = [], groups = [], connect = null } = {}) {
  const padCount = new Map(), netParts = new Map();
  const parts = board.parts.map((p) => {
    const nets = [];
    for (const pad of p.pads) { const n = p.padNets[pad.num]; if (!n) continue; padCount.set(n, (padCount.get(n) || 0) + 1); if (!nets.includes(n)) nets.push(n); if (!netParts.has(n)) netParts.set(n, new Set()); netParts.get(n).add(p.ref); }
    return { id: partId(p.ref), ref: p.ref, value: nm(p.value), package: packageOf(p), side: p.side, at: [p.x, p.y], nets, sheet: circuit && circuit.refs ? nm(circuit.refs[p.ref]) : '' };
  });
  const nPads = [...padCount.values()].reduce((s, x) => s + x, 0), doConnect = connect === null ? nPads <= 4000 : !!connect;
  let island = null;
  if (doConnect) { const c = connectivity(board); island = new Map(c.unconnected.map((u) => [u.net, u.islands])); }
  const routedNets = new Set(board.tracks.map((t) => t.net));   // a net with no track has no copper length: skip the scan of every part netLength makes
  const nets = [...board.nets].sort().map((name) => {
    const pads = padCount.get(name) || 0, of = Math.max(0, pads - 1);
    const routed = !doConnect ? null : { n: of === 0 ? 0 : of - (island.has(name) ? island.get(name) - 1 : 0), of };
    return { id: netId(name), name, pads, routed, length: routedNets.has(name) ? netLength(board, name).total : 0, parts: [...(netParts.get(name) || [])] };
  });
  const ents = boardEnts(board, { rats: false }), lc = new Map(); for (const e of ents) lc.set(e.layer, (lc.get(e.layer) || 0) + 1);
  const layers = [...lc].map(([name, count]) => ({ id: 'layer:' + name, name, count }));
  const sheets = []; if (circuit) { const by = new Map(); for (const p of parts) { const s = p.sheet || nm(circuit.name); if (!by.has(s)) by.set(s, []); by.get(s).push(p.id); } for (const [name, ps] of by) sheets.push({ id: 'sheet:' + name, name, parts: ps }); }
  const names = new Set(board.nets), gl = (groups || []).filter((g) => g && g.name).map((g) => ({ id: 'group:' + g.name, name: String(g.name), nets: (g.nets || []).filter((n) => names.has(n)) }));
  const probs = (problems || []).map((p, i) => {
    const objs = (p.objects || []).map(String), refs = new Set(objs.map((o) => o.split('.')[0]).filter((r) => board.part(r))); if (p.ref && board.part(p.ref)) refs.add(p.ref);
    const ns = new Set(); if (p.net && board.nets.has(p.net)) ns.add(p.net);
    return { id: 'problem:' + i, key: String(p.id || ''), severity: p.severity || 'error', message: p.message || '', parts: [...refs].map(partId), nets: [...ns].map(netId), at: Array.isArray(p.at) ? p.at.slice(0, 2) : null };
  });
  return { sheets, parts, nets, groups: gl, layers, problems: probs, counts: { sheets: sheets.length, parts: parts.length, nets: nets.length, groups: gl.length, layers: layers.length, problems: probs.length } };
}

/** Only the rows whose reference, value, package or net name hold the text (case-blind); empty text gives the whole tree. A sheet or group stays when any of its rows does. */
export function filterTree(tree, text) {
  const q = nm(text).trim().toLowerCase(); if (!q) return tree;
  const has = (...v) => v.some((s) => nm(s).toLowerCase().includes(q));
  const parts = tree.parts.filter((p) => has(p.ref, p.value, p.package) || p.nets.some((n) => has(n))), nets = tree.nets.filter((n) => has(n.name));
  const pset = new Set(parts.map((p) => p.id)), nset = new Set(nets.map((n) => n.id));
  const sheets = tree.sheets.map((s) => ({ ...s, parts: s.parts.filter((i) => pset.has(i)) })).filter((s) => s.parts.length || has(s.name));
  const groups = tree.groups.map((g) => ({ ...g, nets: g.nets.filter((n) => nset.has(netId(n))) })).filter((g) => g.nets.length || has(g.name));
  const problems = tree.problems.filter((p) => has(p.key, p.message) || p.parts.some((i) => pset.has(i)) || p.nets.some((i) => nset.has(i)));
  return { sheets, parts, nets, groups, layers: tree.layers.filter((l) => has(l.name)), problems, counts: { sheets: sheets.length, parts: parts.length, nets: nets.length, groups: groups.length, layers: tree.layers.filter((l) => has(l.name)).length, problems: problems.length } };
}

/** The box (mm) to zoom to for an id: a part's pads and courtyard, every pad, track and via of a net, a layer's objects, a problem's place or its parts and nets. */
export function extentOf(board, id) {
  const [kind, ...rest] = String(id).split(':'), name = rest.join(':');
  if (kind === 'part') { const p = board.part(name); return p ? box(board.courtyardWorld(p).concat(p.pads.map((q) => { const w = board.padWorld(p, q); return [w.x, w.y]; }))) : null; }
  if (kind === 'net') {
    let b = null;
    for (const p of board.parts) for (const q of p.pads) if (p.padNets[q.num] === name) { const w = board.padWorld(p, q); b = merge(b, box([[w.x, w.y]], Math.max(w.w, w.h) / 2)); }
    for (const t of board.tracks) if (t.net === name) b = merge(b, box(t.pts, t.width / 2));
    for (const v of board.vias) if (v.net === name) b = merge(b, box([[v.x, v.y]], v.dia / 2));
    for (const z of board.zones) if (z.net === name) b = merge(b, box(z.poly));
    return b;
  }
  if (kind === 'layer') { const e = boardEnts(board, { rats: false }).filter((x) => x.layer === name); return entBox(e); }
  return null;
}
function entBox(ents) {
  let b = null; for (const e of ents) b = merge(b, e.type === 'poly' ? box(e.pts) : e.type === 'circle' ? box([e.c], e.r) : e.type === 'line' ? box([e.a, e.b], (e.w || 0) / 2) : e.type === 'text' ? box([e.at]) : null); return b;
}
/** A problem's place: its `at` point with a little room, else the box of the parts and nets it names. */
export function extentOfProblem(board, tree, id) {
  const p = tree.problems.find((x) => x.id === id); if (!p) return null;
  if (p.at && Number.isFinite(p.at[0]) && Number.isFinite(p.at[1])) return [p.at[0] - 1, p.at[1] - 1, p.at[0] + 1, p.at[1] + 1];
  let b = null; for (const i of [...p.parts, ...p.nets]) b = merge(b, extentOf(board, i)); return b;
}

/** Every drawn object (boardEnts list) with the part or net it belongs to: { ref } for a reference text, courtyard and pad (pad also { net }); { net } for a track. */
export function tagEnts(board, ents = boardEnts(board)) {
  const out = ents.map((e) => ({ ...e })); let i;
  // boardEnts writes: outline, keepouts, zones, tracks, via pad+hole pairs, then per part its pads (and drill holes), courtyard, reference; then holes, rats.
  const nz = board.zones.length, nk = (board.keepouts || []).length; i = 1 + nk;
  for (let z = 0; z < nz; z++, i++) out[i].net = board.zones[z].net;
  for (const t of board.tracks) for (let s = 1; s < t.pts.length; s++, i++) out[i].net = t.net;
  for (const v of board.vias) { out[i].net = v.net; out[i + 1].net = v.net; i += 2; }
  for (const p of board.parts) {
    for (const pad of p.pads) { out[i].ref = p.ref; out[i].net = p.padNets[pad.num] || ''; out[i].pad = pad.num; i++; if (pad.drill > 0) { out[i].ref = p.ref; out[i].net = p.padNets[pad.num] || ''; out[i].pad = pad.num; i++; } }
    out[i].ref = p.ref; i++;                     // courtyard
    out[i].ref = p.ref; i++;                     // reference text
  }
  return out;
}
export function entitiesOf(tagged, id) {
  const [kind, ...r] = String(id).split(':'), name = r.join(':'), out = [];
  tagged.forEach((e, i) => { if (kind === 'part' ? e.ref === name : kind === 'net' ? e.net === name && e.net !== '' : kind === 'layer' ? e.layer === name : false) out.push(i); });
  return out;
}
/** The id a drawn object stands for: its net (a pad or track), or with by = 'part' its part; a text, courtyard or unnamed object gives its part, else null. */
export function idOfEntity(tagged, i, by = 'net') {
  const e = tagged[i]; if (!e) return null;
  if (by === 'part' && e.ref) return partId(e.ref);
  if (e.net) return netId(e.net);
  return e.ref ? partId(e.ref) : null;
}
