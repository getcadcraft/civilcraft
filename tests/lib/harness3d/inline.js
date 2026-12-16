/* SPDX-License-Identifier: Apache-2.0 */
/**
 * inline.js — splices and inline devices on a routed bundle. DOM-free, mm. Nothing here routes: an item changes no path, only how its wires are cut.
 *
 * item = { id, kind: 'splice' | 'device', name, bundle: 'from|to', distance (mm along the routed path from `from`), wires: [wire ids], length (mm, device only) }
 * A wire of length T (routed × (1 + slack) + both allowances + loop) is cut at allowance + distance × (1 + slack) from the `from` end; the service loop stays
 * with the `to` end. A splice adds and takes nothing. A device is centred on its place and takes its own length out, so the pieces add up to T − its length.
 */
const pairKey = (bundle) => String(bundle).split('|').sort().join('|');
const lenOf = (it) => (it.kind === 'device' ? Math.max(0, Math.round(Number(it.length) || 0)) : 0);

/** The point `d` mm along a path, with the direction of the segment it is on. */
export function pointAt(points, d) {
  let left = Math.max(0, d);
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i], q = points[i + 1], v = q.map((x, k) => x - p[k]), L = Math.hypot(...v);
    if (L < 1e-9) continue;
    if (left <= L || i + 2 === points.length) { const f = Math.min(1, left / L); return { point: p.map((x, k) => x + v[k] * f), dir: v.map((x) => x / L) }; }
    left -= L;
  }
  return { point: points[points.length - 1].slice(), dir: [1, 0, 0] };
}

/**
 * applyInline(result, items, wires) → the result with each cut wire carrying `full` (its length before), `mm` (less the devices) and `pieces` [{ from, to, mm }]
 * in the wire's own direction, plus `markers` for the picture and `inlineProblems`. `wires` = [{ id, from, to }]. With no items the result itself comes back.
 */
export function applyInline(result, items = [], wires = []) {
  if (!result || !items.length) return result;
  const groups = new Map(result.groups.map((g) => [g.key, g])), ends = new Map(wires.map((w) => [w.id, w]));
  const o = result.options, k = 1 + o.slack / 100;
  const problems = [], markers = [], cuts = new Map(); // wire id → [{ it, at, start, end }] measured from the bundle's `from`
  for (const it of items) {
    const g = groups.get(pairKey(it.bundle)), [from, to] = String(it.bundle).split('|');
    const mine = result.wires.filter((w) => g && w.group === g.key && it.wires.includes(w.id));
    if (!mine.length) { problems.push({ code: 'gone', name: it.name }); continue; }
    if (!g.ok) continue;   // the route's own finding says why
    const d = Math.min(Math.max(0, Number(it.distance) || 0), g.length), along = from === g.from ? d : g.length - d, l = lenOf(it);
    const at = o.allow + d * k, start = Math.round(at - l / 2), end = start + l;
    let placed = 0;
    for (const w of mine) {
      const list = cuts.get(w.id) || cuts.set(w.id, []).get(w.id);
      if (start < 0 || end > Math.round(w.mm)) { problems.push({ code: 'nofit', name: it.name, wire: w.id }); continue; }
      if (list.some((c) => start < c.end && end > c.start)) { problems.push({ code: 'overlap', name: it.name, wire: w.id }); continue; }
      list.push({ it, from, to, start, end }); placed++;
    }
    if (placed) markers.push({ id: it.id, kind: it.kind, name: it.name, bundle: g.key, length: l, ...pointAt(g.points, along) });
  }
  const out = result.wires.map((w) => {
    const list = (cuts.get(w.id) || []).slice().sort((a, b) => a.start - b.start || a.end - b.end);
    if (!list.length) return w;
    const { from, to } = list[0], total = Math.round(w.mm), taken = list.reduce((s, c) => s + c.end - c.start, 0);
    let pieces = [], last = 0, label = from;
    for (const c of list) { pieces.push({ from: label, to: c.it.name, mm: c.start - last }); last = c.end; label = c.it.name; }
    pieces.push({ from: label, to, mm: total - last });
    if ((ends.get(w.id) || {}).from === to) pieces = pieces.reverse().map((p) => ({ from: p.to, to: p.from, mm: p.mm }));
    return { ...w, full: w.mm, mm: w.mm - taken, pieces };
  });
  return { ...result, wires: out, markers, inlineProblems: problems };
}

/** A place for a new item on the chosen wires: the middle of the longest stretch of the bundle that has none of their items. */
export function freePlace(length, items, bundle, ids) {
  const [from] = String(bundle).split('|');
  const used = items.filter((it) => pairKey(it.bundle) === pairKey(bundle) && it.wires.some((w) => ids.includes(w)))
    .map((it) => (String(it.bundle).split('|')[0] === from ? Number(it.distance) || 0 : length - (Number(it.distance) || 0)));
  const marks = [0, ...used.filter((d) => d > 0 && d < length).sort((a, b) => a - b), length];
  let best = 0;
  for (let i = 1; i + 1 < marks.length; i++) if (marks[i + 1] - marks[i] > marks[best + 1] - marks[best]) best = i;
  return Math.round((marks[best] + marks[best + 1]) / 2);
}

/** Splices and devices counted by kind and name, for the parts list; an item with no wire of its bundle left is not a part. */
export function inlineCounts(items = [], wires = []) {
  const have = new Map(wires.map((w) => [w.id, pairKey(w.from + '|' + w.to)])), m = new Map();
  for (const it of items) {
    if (!it.wires.some((w) => have.get(w) === pairKey(it.bundle))) continue;
    const key = it.kind + '\n' + it.name, row = m.get(key) || { kind: it.kind, name: it.name, count: 0 };
    row.count++; m.set(key, row);
  }
  return [...m.values()].sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name));
}
