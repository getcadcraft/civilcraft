/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panelize.js — a panel of boards (0.12 EC.1): the same board repeated in rows and columns on one production panel, with rails, tooling holes,
 * fiducial marks and the way the boards come apart (score lines, or routed slots with break-off tabs). DOM-free.
 *
 * panelize(board, opts) → { panel (a Board: every copy's copper, holes and parts, references as R1@2 and nets as 2/GND so the copies stay separate),
 *   instances: [{ n, col, row, dx, dy }], size: [w, h], boardSize: [w, h], count, used (share of the panel area that is board, 0-1),
 *   scores: [[a, b]] (score lines across the panel), routes: [[p0, p1, …]] (slot centre lines, broken at the tabs), tabs: [{ at, along }], problems }
 * panelFiles(result, opts) → the panel's fabrication files (gerber.js) plus one drawing layer with the score lines or the slot paths.
 *
 * Sizes, rail widths, tooling holes and tab patterns are the board house's: the defaults are round example numbers, not anyone's rules.
 * Honest limits: the board is repeated as it is (no rotated or mirrored copies, one design per panel); score lines need a rectangular board with no
 * gap between copies; tabs are placed at even spacing along straight edges of the bounding box and are not checked against parts near the edge.
 */
import { Board, problem } from './board.js';
import { bbox, polyArea } from './geom.js';
import { writeGerber } from './gerber.js';
import { msg as say } from './messages.js';

export const PANEL_DEFAULTS = { cols: 2, rows: 2, gap: 2, rail: 5, rails: 'tb', method: 'tabs', tabWidth: 3, tabsPerEdge: 2, biteDrill: 0.5, bitePitch: 0.8, slot: 2, toolingDrill: 3, fiducial: 1, maxW: 0, maxH: 0 };
export const PANEL_METHODS = ['tabs', 'score'], PANEL_RAILS = ['none', 'tb', 'lr', 'all'];
/** Untrusted options over the defaults. → { opts, problems: [{ code, key }] } */
export function cleanPanel(raw = {}) {
  const o = { ...PANEL_DEFAULTS }, problems = [], lim = { cols: [1, 50], rows: [1, 50], gap: [0, 50], rail: [0, 50], tabWidth: [0.5, 20], tabsPerEdge: [1, 8], biteDrill: [0, 3], bitePitch: [0.2, 5], slot: [0.5, 6], toolingDrill: [0, 10], fiducial: [0, 5], maxW: [0, 2000], maxH: [0, 2000] };
  for (const [k, [a, b]] of Object.entries(lim)) { if (raw[k] === undefined || raw[k] === '' || raw[k] === null) continue; const v = Number(raw[k]); if (Number.isFinite(v) && v >= a && v <= b) o[k] = k === 'cols' || k === 'rows' || k === 'tabsPerEdge' ? Math.round(v) : v; else problems.push({ code: 'panel.value', key: k }); }
  if (PANEL_METHODS.includes(raw.method)) o.method = raw.method; if (PANEL_RAILS.includes(raw.rails)) o.rails = raw.rails;
  return { opts: o, problems };
}

export function panelize(board, raw = {}) {
  const { opts: o, problems: bad } = cleanPanel(raw), problems = bad.map((p) => problem('panel.value', say('boardlink.m.panelize.the_panel_value_is_out', { key: p.key }), { severity: 'warning', key: p.key }));
  const [x0, y0, x1, y1] = bbox(board.outline), bw = x1 - x0, bh = y1 - y0;
  const rect = board.outline.length === 4 && board.outline.every((p) => (Math.abs(p[0] - x0) < 1e-9 || Math.abs(p[0] - x1) < 1e-9) && (Math.abs(p[1] - y0) < 1e-9 || Math.abs(p[1] - y1) < 1e-9));
  let gap = o.gap; const score = o.method === 'score';
  if (score && !rect) problems.push(problem('panel.score-shape', say('boardlink.m.panelize.score_lines_need_a_rectangular'), {}));
  if (score && gap > 0) { gap = 0; problems.push(problem('panel.score-gap', say('boardlink.m.panelize.score_lines_cut_between_boards'), { severity: 'info' })); }
  if (!score && gap < o.slot) { gap = o.slot; problems.push(problem('panel.slot-gap', say('boardlink.m.panelize.the_gap_between_boards_cannot', { slot: o.slot }), { severity: 'info' })); }
  const rl = o.rails === 'lr' || o.rails === 'all' ? o.rail : 0, rb = o.rails === 'tb' || o.rails === 'all' ? o.rail : 0;
  // between a rail and the first board there is a gap too when the boards are routed out (the slot)
  const eg = score ? 0 : gap, W = 2 * rl + (rl ? 2 * eg : 0) + o.cols * bw + (o.cols - 1) * gap, H = 2 * rb + (rb ? 2 * eg : 0) + o.rows * bh + (o.rows - 1) * gap;
  const panel = new Board({ name: board.name + '-panel', outline: [[0, 0], [W, 0], [W, H], [0, H]], copper: board.copper, rules: board.rules, thickness: board.thickness });
  const instances = []; let n = 0;
  for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols; c++) {
    n++; const dx = rl + (rl ? eg : 0) + c * (bw + gap) - x0, dy = rb + (rb ? eg : 0) + r * (bh + gap) - y0, net = (s) => (s ? n + '/' + s : '');
    instances.push({ n, col: c, row: r, dx, dy, outline: board.outline.map((p) => [p[0] + dx, p[1] + dy]) });
    for (const p of board.parts) { const q = { ...p, ref: p.ref + '@' + n, x: p.x + dx, y: p.y + dy, pads: p.pads.map((a) => ({ ...a })), courtyard: p.courtyard.slice(), silk: p.silk.map((l) => l.map((a) => a.slice())), padNets: Object.fromEntries(Object.entries(p.padNets).map(([k, v]) => [k, net(v)])) }; panel.parts.push(q); for (const v of Object.values(q.padNets)) if (v) panel.nets.add(v); }
    for (const t of board.tracks) panel.addTrack(net(t.net), t.layer, t.width, t.pts.map((p) => [p[0] + dx, p[1] + dy]));
    for (const v of board.vias) panel.addVia(net(v.net), v.x + dx, v.y + dy, v.drill, v.dia);
    for (const z of board.zones) panel.addZone(net(z.net), z.layer, z.poly.map((p) => [p[0] + dx, p[1] + dy]), z.clearance);
    for (const h of board.holes) panel.addHole(h.x + dx, h.y + dy, h.drill, h.plated);
  }
  // tooling holes and fiducial marks on the rails (three of each: an asymmetric set, so the panel cannot go in turned round)
  const rw = Math.max(rl, rb), tooling = [], fids = [];
  if (rw > 0) {
    const m = rw / 2, corners = rb ? [[m + Math.max(rl, 2), m], [W - m - Math.max(rl, 2), m], [m + Math.max(rl, 2), H - m]] : [[m, m + 2], [W - m, m + 2], [m, H - m - 2]];
    if (o.toolingDrill > 0 && o.toolingDrill < rw) for (const c of corners) { panel.addHole(c[0], c[1], o.toolingDrill, false); tooling.push(c); } else if (o.toolingDrill >= rw) problems.push(problem('panel.tooling', say('boardlink.m.panelize.the_tooling_hole_mm_does', { toolingDrill: o.toolingDrill, rw }), { severity: 'warning' }));
    if (o.fiducial > 0 && o.fiducial < rw) corners.forEach((c, i) => { const off = rb ? [o.toolingDrill + 3, 0] : [0, o.toolingDrill + 3], at = [c[0] + (c[0] < W / 2 ? off[0] : -off[0]), c[1] + (c[1] < H / 2 ? off[1] : -off[1])]; panel.addPart('FID' + (i + 1), { name: 'FIDUCIAL', pads: [{ num: '1', shape: 'circle', x: 0, y: 0, w: o.fiducial, h: o.fiducial, drill: 0, plated: true, rot: 0 }], courtyard: [-o.fiducial, -o.fiducial, o.fiducial, o.fiducial], silk: [] }, { x: at[0], y: at[1] }); fids.push(at); });
  } else problems.push(problem('panel.norails', say('boardlink.m.panelize.the_panel_has_no_rails'), { severity: 'info' }));
  // how the boards come apart
  const scores = [], routes = [], tabs = [];
  if (score) {
    const xs = new Set(), ys = new Set(); for (const i of instances) { const b = bbox(i.outline); xs.add(+b[0].toFixed(6)); xs.add(+b[2].toFixed(6)); ys.add(+b[1].toFixed(6)); ys.add(+b[3].toFixed(6)); }
    for (const x of [...xs].sort((a, b) => a - b)) if (x > 1e-9 && x < W - 1e-9) scores.push([[x, 0], [x, H]]);
    for (const y of [...ys].sort((a, b) => a - b)) if (y > 1e-9 && y < H - 1e-9) scores.push([[0, y], [W, y]]);
  } else {
    const half = o.slot / 2;
    for (const i of instances) {
      const b = bbox(i.outline), edges = [[[b[0], b[1] - half], [b[2], b[1] - half]], [[b[2] + half, b[1]], [b[2] + half, b[3]]], [[b[2], b[3] + half], [b[0], b[3] + half]], [[b[0] - half, b[3]], [b[0] - half, b[1]]]];
      for (const [a, c] of edges) {
        // an outer edge with no rail beyond it needs no slot: the panel edge is the board edge
        const outside = (a[0] < 1e-9 && c[0] < 1e-9) || (a[1] < 1e-9 && c[1] < 1e-9) || (a[0] > W - 1e-9 && c[0] > W - 1e-9) || (a[1] > H - 1e-9 && c[1] > H - 1e-9); if (outside) continue;
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], k = Math.max(1, Math.min(o.tabsPerEdge, Math.floor(L / (o.tabWidth * 2.5)) || 1));
        let s = 0; for (let t = 1; t <= k; t++) { const mid = L * t / (k + 1), t0 = mid - o.tabWidth / 2, t1 = mid + o.tabWidth / 2; if (t0 > s + 1e-9) routes.push([[a[0] + u[0] * s, a[1] + u[1] * s], [a[0] + u[0] * t0, a[1] + u[1] * t0]]); s = t1; tabs.push({ at: [a[0] + u[0] * mid, a[1] + u[1] * mid], along: u, board: i.n });
          // perforation: a row of small holes across the tab, on the board side of the slot, so it snaps clean
          if (o.biteDrill > 0) { const nb = Math.max(2, Math.floor(o.tabWidth / o.bitePitch) + 1), nrm = [-u[1], u[0]]; for (let q = 0; q < nb; q++) { const d = t0 + (o.tabWidth * q) / (nb - 1); panel.addHole(a[0] + u[0] * d - nrm[0] * (half - o.biteDrill / 4) * -1, a[1] + u[1] * d - nrm[1] * (half - o.biteDrill / 4) * -1, o.biteDrill, false); } }
        }
        if (s < L - 1e-9) routes.push([[a[0] + u[0] * s, a[1] + u[1] * s], c]);
      }
    }
  }
  if (o.maxW > 0 && W > o.maxW + 1e-9) problems.push(problem('panel.too-wide', say('boardlink.m.panelize.the_panel_is_mm_wide', { W: W.toFixed(1), maxW: o.maxW }), { found: +W.toFixed(3), req: o.maxW }));
  if (o.maxH > 0 && H > o.maxH + 1e-9) problems.push(problem('panel.too-high', say('boardlink.m.panelize.the_panel_is_mm_high', { H: H.toFixed(1), maxH: o.maxH }), { found: +H.toFixed(3), req: o.maxH }));
  const count = instances.length, used = count * Math.abs(polyArea(board.outline)) / (W * H);
  return { panel, instances, size: [W, H], boardSize: [bw, bh], count, used, scores, routes, tabs, tooling, fiducials: fids, method: o.method, opts: { ...o, gap }, problems };
}

/** The best count on a panel of a given size: tries both the board as it is across the panel's width and height counts. → { cols, rows, count } */
export function fitPanel(board, maxW, maxH, raw = {}) {
  const { opts: o } = cleanPanel(raw), [x0, y0, x1, y1] = bbox(board.outline), bw = x1 - x0, bh = y1 - y0, gap = o.method === 'score' ? 0 : Math.max(o.gap, o.slot), eg = o.method === 'score' ? 0 : gap;
  const rl = o.rails === 'lr' || o.rails === 'all' ? o.rail + eg : 0, rb = o.rails === 'tb' || o.rails === 'all' ? o.rail + eg : 0;
  const cols = Math.max(0, Math.floor((maxW - 2 * rl + gap) / (bw + gap) + 1e-9)), rows = Math.max(0, Math.floor((maxH - 2 * rb + gap) / (bh + gap) + 1e-9));
  return { cols, rows, count: cols * rows };
}

/** Fabrication files of the panel: gerber.js for the copper, mask, paste, legend, profile and drills, and one more layer with how the boards come apart. */
export function panelFiles(result, opts = {}) {
  const g = writeGerber(result.panel, opts), base = result.panel.name.replace(/[^A-Za-z0-9_.-]/g, '_'), um = (v) => Math.round(v * 1e6), xy = (p) => 'X' + um(p[0]) + 'Y' + um(p[1]);
  const score = result.method === 'score', lines = score ? result.scores : result.routes, width = score ? 0.1 : result.opts.slot;
  // the Gerber file function is written as a mechanical drawing ("Other"): which function name a board house wants for score lines or rout paths
  // was not checked against the Gerber specification, so the neutral one is used and the file name says what it is
  const out = ['G04 ' + result.panel.name + ', ' + (score ? 'score lines' : 'rout paths, slot ' + width + ' mm') + ', generated by CadCraft lib-pcb*', '%TF.FileFunction,Other,' + (score ? 'Score' : 'Rout') + '*%', '%TF.FilePolarity,Positive*%', '%FSLAX46Y46*%', '%MOMM*%', '%ADD10C,' + width + '*%', 'G01*', '%LPD*%', 'D10*']; // i18n-ignore: text written into a file other programs read
  for (const l of lines) { out.push(xy(l[0]) + 'D02*'); for (const p of l.slice(1)) out.push(xy(p) + 'D01*'); }
  out.push('M02*', '');
  return { files: { ...g.files, [base + (score ? '-Score.gbr' : '-Rout.gbr')]: out.join('\n') }, job: g.job, problems: g.problems };
}
