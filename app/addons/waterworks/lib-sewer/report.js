/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — what comes out of a run (WaterWorks sewer, WN.18). DOM-free, no imports.
 *
 *   findPath(model, fromId, toId) → [link ids]                    the pipes from one structure down to another (follows flow direction)
 *   profile(model, results, linkIds, when) → { stations[], rows[{ node, station, invert, crown, rim, hgl, depth, flooded }], units }
 *       when: 'peak' (each node at its own peak), 'max' same, or seconds (the nearest report time). hgl = head at the node; crown = highest crown of the pipes meeting there.
 *   surchargeTable(results) → [{ kind 'node'|'link', id, ...}]    nodes that surcharged or flooded, conduits that ran full, worst first
 *   nodesCsv(results) · linksCsv(results) · seriesCsv(results, 'nodes'|'links', key) · EXPORT_NOTE
 */
export const EXPORT_NOTE = 'A calculation aid: an engineer checks every result.';
const f = (v, d = 4) => (Number.isFinite(v) ? +v.toFixed(d) : '');
const q = (s) => { let v = String(s); if (/^'*[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };

export function findPath(model, fromId, toId) {
  const out = new Map(); for (const l of model.links) { if (!out.has(l.from)) out.set(l.from, []); out.get(l.from).push(l); }
  const seen = new Set([fromId]); const queue = [[fromId, []]];
  while (queue.length) {
    const [n, path] = queue.shift(); if (n === toId) return path;
    for (const l of out.get(n) || []) if (!seen.has(l.to)) { seen.add(l.to); queue.push([l.to, [...path, l.id]]); }
  }
  return null;
}

export function profile(model, res, linkIds, when = 'peak') {
  const lm = new Map(model.links.map((l) => [l.id, l])), nm = new Map(model.nodes.map((n) => [n.id, n]));
  const idx = typeof when === 'number' ? res.times.reduce((b, t, i) => (Math.abs(t - when) < Math.abs(res.times[b] - when) ? i : b), 0) : -1;
  const rows = []; let st = 0;
  const nodeRow = (id, station) => {
    const n = nm.get(id), s = res.summary.nodes.find((x) => x.id === id), r = res.nodes[id];
    const depth = idx >= 0 ? r.depth[idx] : s.maxDepth, hgl = n.invert + depth;
    const crown = Math.max(n.invert, ...model.links.filter((l) => l.type === 'conduit' && (l.from === id || l.to === id)).map((l) => n.invert + (l.from === id ? l.offUp : l.offDn) + l.g[0] * (l.shape === 'CIRCULAR' ? 1 : 1)));
    rows.push({ node: id, station, invert: n.invert, crown, rim: n.invert + (n.maxDepth < 1e5 ? n.maxDepth : depth), hgl, depth, flooded: (idx >= 0 ? r.flooding[idx] : s.maxFlooding) > 1e-9 });
  };
  if (!linkIds.length) return { rows, units: model.units };
  nodeRow(lm.get(linkIds[0]).from, 0);
  for (const id of linkIds) { const l = lm.get(id); st += l.length; nodeRow(l.to, st); }
  return { rows, units: model.units, links: linkIds };
}

export function surchargeTable(res) {
  const rows = [];
  for (const n of res.summary.nodes) if (n.hoursFlooded > 0 || n.hoursSurcharged > 0) rows.push({ kind: 'node', id: n.id, hoursFlooded: n.hoursFlooded, floodVolume: n.floodVolume, maxFlooding: n.maxFlooding, hoursSurcharged: n.hoursSurcharged, maxDepth: n.maxDepth, rim: n.rim });
  for (const l of res.summary.links) if (l.type === 'conduit' && (l.hoursFull > 0 || l.hoursSurcharged > 0 || l.capacityRatio >= 1)) rows.push({ kind: 'link', id: l.id, hoursFull: l.hoursFull, hoursSurcharged: l.hoursSurcharged, capacityRatio: l.capacityRatio, maxFlow: l.maxFlow });
  rows.sort((a, b) => (b.floodVolume || 0) - (a.floodVolume || 0) || (b.hoursSurcharged || 0) - (a.hoursSurcharged || 0));
  return rows;
}
export function nodesCsv(res) {
  const u = res.units === 'm' ? { l: 'm', q: 'm3/s', v: 'm3' } : { l: 'ft', q: 'cfs', v: 'ft3' };
  // i18n-ignore: column headers of a CSV export that other programs read
  return ['# ' + EXPORT_NOTE, ['node', 'type', `max depth (${u.l})`, `max head (${u.l})`, `rim (${u.l})`, 'hours flooded', `flood volume (${u.v})`, `max flooding (${u.q})`, 'hours surcharged', `max inflow (${u.q})`].join(','),
    ...res.summary.nodes.map((n) => [q(n.id), n.type, f(n.maxDepth), f(n.maxHead), f(n.rim), f(n.hoursFlooded, 3), f(n.floodVolume, 1), f(n.maxFlooding), f(n.hoursSurcharged, 3), f(n.maxInflow)].join(','))].join('\r\n') + '\r\n';
}
export function linksCsv(res) {
  const u = res.units === 'm' ? { q: 'm3/s', v: 'm/s' } : { q: 'cfs', v: 'ft/s' };
  // i18n-ignore: column headers of a CSV export that other programs read
  return ['# ' + EXPORT_NOTE, ['link', 'type', `max flow (${u.q})`, 'time of max (h)', `max velocity (${u.v})`, 'max fill (y/D)', 'flow / full flow', 'hours full', 'hours surcharged', `full flow (${u.q})`].join(','),
    ...res.summary.links.map((l) => [q(l.id), l.type, f(l.maxFlow), f(l.tMax / 3600, 3), f(l.maxVelocity), f(l.maxFill, 3), f(l.capacityRatio, 3), f(l.hoursFull, 3), f(l.hoursSurcharged, 3), f(l.fullFlow)].join(','))].join('\r\n') + '\r\n';
}
export function seriesCsv(res, kind, key) {
  const ids = Object.keys(res[kind]);
  return ['# ' + EXPORT_NOTE, ['time (h)', ...ids.map(q)].join(','), ...res.times.map((t, i) => [f(t / 3600, 4), ...ids.map((id) => f(res[kind][id][key][i], 4))].join(','))].join('\r\n') + '\r\n';
}
