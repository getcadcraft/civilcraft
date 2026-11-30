/* SPDX-License-Identifier: Apache-2.0 */
/**
 * boardbuild.js (0.12 CL.4) — "Build the board" in one step from a netlist: footprints (already named in the netlist), an outline sized to the parts, placement, routing, rule check.
 * DOM-free. It uses the engine as it is: buildBoard() places by simulated annealing (place.js) and route() is a grid router (route.js: a maze search, nets in turn, a few
 * rip-up passes). A grid router does not always finish: a net it cannot reach is LEFT unrouted and named, never faked. Try more room or more layers when that happens.
 *
 * Steps: place on a roomy first outline → shrink the outline round the courtyards (+ margin, to the 0.5 mm) → route → check. When nets are left, it tries again on a
 * larger board and other seeds (at most `tries`, default 3) and keeps the attempt with the fewest nets left.
 *
 * buildCircuitBoard(netlist, { margin = 3, tries = 3, seed = 1, copper = 2, rules, iterations }) →
 *   { board, report: { parts, routable, routed, unrouted: [net names], attempts: [{ seed, scale, unrouted }], size: [w, h], drc: [problems], errors, warnings, ms, problems }, complete }
 */
import { buildBoard } from './netlist.js';
import { Board } from './board.js';
import { standardLibrary } from './footlib.js';
import { bbox } from './geom.js';
import { place } from './place.js';
import { route } from './route.js';
import { drc } from './drc.js';

const snap = (v, up) => (up ? Math.ceil(v * 2 - 1e-9) / 2 : Math.floor(v * 2 + 1e-9) / 2);

export function buildCircuitBoard(netlist, opts = {}) {
  const t0 = Date.now(), lib = opts.lib || standardLibrary(), margin = opts.margin ?? 3, tries = Math.max(1, opts.tries | 0 || 3);
  let best = null; const attempts = [];
  for (let k = 0; k < tries; k++) {
    const seed = (opts.seed || 1) + k, scale = 1 + 0.35 * k;
    const first = buildBoard(netlist, { lib, seed, copper: opts.copper || 2, rules: opts.rules, route: false, iterations: opts.iterations || 20000, width: opts.width, height: opts.height });
    const b = first.board;
    if (!opts.outline && !(opts.width > 0 || opts.height > 0)) fit(b, margin * scale);
    else if (opts.outline) b.outline = opts.outline;
    const rr = b.parts.length ? route(b, opts.routeOpts || {}) : { routed: 0, failed: [], problems: [] };
    const failed = rr.failed || [];
    attempts.push({ seed, scale, unrouted: failed.length });
    if (!best || failed.length < best.failed.length) best = { board: b, first, rr, failed, seed };
    if (!failed.length) break;
  }
  const b = best.board, rep = best.first.report, d = b.parts.length ? drc(b) : { problems: [] }, ext = b.extent();
  const nets = new Map(); for (const p of b.parts) for (const pad of p.pads) { const n = p.padNets[pad.num]; if (n) nets.set(n, (nets.get(n) || 0) + 1); }
  const routable = [...nets.values()].filter((c) => c > 1).length, unrouted = best.failed.slice();
  const dp = d.problems || [];
  return { board: b, complete: unrouted.length === 0, report: { parts: b.parts.length, routable, routed: routable - unrouted.length, unrouted, attempts, size: [ext[2] - ext[0], ext[3] - ext[1]], drc: dp, errors: dp.filter((p) => p.severity === 'error').length, warnings: dp.filter((p) => p.severity === 'warning').length, ms: Date.now() - t0, problems: rep.problems, overlaps: rep.overlaps || 0, outside: rep.outside || 0 } };
}

/** Shrink the outline round the courtyards plus a margin, to the 0.5 mm, and move everything so the lower left corner is the origin. */
function fit(b, margin) {
  if (!b.parts.length) return;
  let box = null; for (const p of b.parts) { const c = bbox(b.courtyardWorld(p)); box = box ? [Math.min(box[0], c[0]), Math.min(box[1], c[1]), Math.max(box[2], c[2]), Math.max(box[3], c[3])] : c; }
  let x0 = snap(box[0] - margin, false), y0 = snap(box[1] - margin, false), x1 = snap(box[2] + margin, true), y1 = snap(box[3] + margin, true);
  if (x1 - x0 < 12) { const m = (x0 + x1) / 2; x0 = snap(m - 6, false); x1 = x0 + 12; } if (y1 - y0 < 10) { const m = (y0 + y1) / 2; y0 = snap(m - 5, false); y1 = y0 + 10; }
  for (const p of b.parts) { p.x = Math.round((p.x - x0) * 1000) / 1000; p.y = Math.round((p.y - y0) * 1000) / 1000; }
  b.outline = [[0, 0], [x1 - x0, 0], [x1 - x0, y1 - y0], [0, y1 - y0]];
}
export { Board };
