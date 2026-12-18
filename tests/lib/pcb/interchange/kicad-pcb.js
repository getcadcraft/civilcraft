/* SPDX-License-Identifier: Apache-2.0 */
/**
 * kicad-pcb.js — .kicad_pcb board files in and out of the board model. Written from the published "S-Expression Format" and "Board File Format"
 * developer documentation; our own reader and writer. DOM-free.
 *
 *   readKicadPcb(text, { name, project }) → { board, problems: [{ code, n }], counts, origin, netForm }
 *   writeKicadPcb(board, { source })      → { text, kept, changed: { removed, rewritten, added }, stale }
 *
 * The file's y axis points down, the model's up: y is negated, angles are the same (counter-clockwise as seen on screen). Every object read from a
 * file carries `k`, the number of its node among the top-level nodes. Writing with that file as `source` leaves every node that did not change exactly
 * as it was (so everything the model has no place for stays), rewrites only what changed, takes out what was deleted and adds what is new before the
 * end. Without a source (a board made here) a whole file is written.
 */
import { parse, q, kids, kid, num } from '../../schematic/interchange/sexpr.js';
import { Board, copperNames, copperKey, textKey } from '../board.js';
import { bbox, arcPoints, pathEdges, outlinePathOf, polyArea, rotPt } from '../geom.js';

const OWN = 'cadcraft', OWN_ORIGIN = [50, 100], MAX_TEXT = 80e6;
const n6 = (v) => { const s = (+v).toFixed(6).replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
const r6 = (v) => Math.round(v * 1e6) / 1e6 || 0;
const has = (l, atom) => Array.isArray(l) && l.some((x) => x === atom);
const layerOf = (l) => String(kid(l, 'layer')?.[1] || '');
const angle = (a) => { const v = r6(((a % 360) + 360) % 360); return v === 360 ? 0 : v; };

// ------------------------------------------------------------------ reading

/** One drawn item (gr_* or fp_*) as segments { a, b, mid? } in file coordinates, `map` placing footprint-local points. */
function graphic(node, map = (p) => p) {
  const kind = String(node[0]).replace(/^(gr|fp)_/, ''), P = (name) => { const c = kid(node, name); return c ? [num(c[1]), num(c[2])] : null; };
  const seg = (a, b, mid) => (mid ? { a: map(a), b: map(b), mid: map(mid) } : { a: map(a), b: map(b) });
  if (kind === 'line') { const a = P('start'), b = P('end'); return a && b ? [seg(a, b)] : []; }
  if (kind === 'rect') { const a = P('start'), b = P('end'); if (!a || !b) return []; const c = [a, [b[0], a[1]], b, [a[0], b[1]]]; return c.map((p, i) => seg(p, c[(i + 1) % 4])); }
  if (kind === 'circle') { const c = P('center'), e = P('end'); if (!c || !e) return []; const R = Math.hypot(e[0] - c[0], e[1] - c[1]); if (!(R > 0)) return []; const w = [c[0] - R, c[1]], x = [c[0] + R, c[1]]; return [seg(w, x, [c[0], c[1] + R]), seg(x, w, [c[0], c[1] - R])]; }
  if (kind === 'arc') {
    const a = P('start'), m = P('mid'), b = P('end'), an = kid(node, 'angle');
    if (a && m && b) return [seg(a, b, m)];
    if (a && b && an) {   // the older form: start = centre, end = first point of the arc, angle clockwise on screen
      const c = a, s = b, t = num(an[1]), at = (d) => { const p = rotPt([s[0] - c[0], s[1] - c[1]], d); return [c[0] + p[0], c[1] + p[1]]; };
      if (Math.abs(t) >= 359.999) return [seg(s, at(180), at(90)), seg(at(180), s, at(270))];
      return [seg(s, at(t), at(t / 2))];
    }
    return [];
  }
  const pts = kids(kid(node, 'pts'), 'xy').map((p) => [num(p[1]), num(p[2])]);
  if (kind === 'poly' && pts.length > 1) return pts.map((p, i) => seg(p, pts[(i + 1) % pts.length]));
  if (kind === 'curve' && pts.length === 4) {
    const at = (t) => [0, 1].map((j) => (1 - t) ** 3 * pts[0][j] + 3 * (1 - t) ** 2 * t * pts[1][j] + 3 * (1 - t) * t ** 2 * pts[2][j] + t ** 3 * pts[3][j]);
    return Array.from({ length: 16 }, (_, i) => seg(at(i / 16), at((i + 1) / 16)));
  }
  return [];
}

/** The bulge (tan of a quarter of the angle, positive counter-clockwise) of the arc a → b through its middle m, in model coordinates. */
const bulgeOf = (a, b, m) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; return l2 ? -2 * (dx * (m[1] - a[1]) - dy * (m[0] - a[0])) / l2 : 0; };

/** Edge segments (model coordinates) chained into closed loops of [x, y, bulge]. → { loops, open } */
function chain(segs, tol = 0.01) {
  const cell = (p) => [Math.round(p[0] / (tol * 2)), Math.round(p[1] / (tol * 2))], ends = new Map(), used = new Set(), loops = []; let open = 0;
  segs.forEach((s, i) => { for (const e of [0, 1]) { const c = cell(e ? s.b : s.a), k = c[0] + ',' + c[1]; if (!ends.has(k)) ends.set(k, []); ends.get(k).push([i, e]); } });
  const near = (p) => {
    const c = cell(p); let best = null, bd = tol;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const [i, e] of ends.get((c[0] + x) + ',' + (c[1] + y)) || []) { if (used.has(i)) continue; const r = e ? segs[i].b : segs[i].a, d = Math.hypot(r[0] - p[0], r[1] - p[1]); if (d <= bd) { bd = d; best = [i, e]; } }
    return best;
  };
  for (let first = 0; first < segs.length; first++) {
    if (used.has(first)) continue; used.add(first);
    const start = segs[first].a, path = [[start[0], start[1], segs[first].bulge]]; let at = segs[first].b;
    while (Math.hypot(at[0] - start[0], at[1] - start[1]) > tol) {
      const hit = near(at); if (!hit) break; const [i, e] = hit; used.add(i); const s = segs[i];
      path.push([at[0], at[1], e ? -s.bulge || 0 : s.bulge]); at = e ? s.a : s.b;
    }
    if (Math.hypot(at[0] - start[0], at[1] - start[1]) <= tol && (path.length > 2 || path.some((v) => v[2]))) loops.push(path); else open += path.length;
  }
  return { loops, open };
}
const flat = (path) => pathEdges(path).flatMap((e) => (e.c ? arcPoints(e.a, e.b, e.c, e.cw).slice(0, -1) : [e.a]));

/** The ring round a set of points (monotone chain), counter-clockwise. */
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const q2 of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q2) <= 0) h.pop(); h.push(q2); } return h.slice(0, -1); };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}

/** Rules from the project file that sits beside a board (JSON), when the person gives it too. */
function projectRules(text) {
  let d; try { d = JSON.parse(text); } catch { return {}; }
  const c = d?.net_settings?.classes?.find((x) => x?.name === 'Default') || d?.net_settings?.classes?.[0] || {}, r = d?.board?.design_settings?.rules || {}, out = {};
  const set = (k, v) => { if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v; };
  set('clearance', r.min_clearance); set('clearance', c.clearance); set('trackWidth', c.track_width); set('viaDia', c.via_diameter); set('viaDrill', c.via_drill);
  set('minTrackWidth', r.min_track_width); set('minDrill', r.min_through_hole_diameter); set('minAnnular', r.min_via_annular_width); set('edgeClearance', r.min_copper_edge_clearance); set('holeToHole', r.min_hole_to_hole);
  return out;
}

export function readKicadPcb(input, { name = 'board', project = '' } = {}) {
  const text = String(input), problems = [], count = {}, note = (code, n = 1) => { count[code] = (count[code] || 0) + n; };
  const fail = (code) => ({ board: null, problems: [{ code, n: 1 }], counts: null });
  if (text.length > MAX_TEXT) return fail('big');
  let root; try { root = parse(text); } catch { return fail('syntax'); }
  if (!root || root[0] !== 'kicad_pcb') return fail('notboard');
  const nodes = root.slice(1), setup = kid(root, 'setup') || [];
  const own = kid(root, 'generator')?.[1] === OWN, aux = kid(setup, 'aux_axis_origin'), origin = own && aux ? [num(aux[1]), num(aux[2])] : [0, 0];
  const M = (p) => [r6(p[0] - origin[0]), r6(origin[1] - p[1])];   // file → model

  // layers, nets, rules
  // older files may rename copper layers: those are told by their type and take the name that belongs to their place in the stack
  const listed = (kid(root, 'layers') || []).slice(1).filter((l) => Array.isArray(l) && (/\.Cu$/.test(String(l[1])) || ['signal', 'power', 'mixed', 'jumper'].includes(l[2]))).sort((x, y) => +x[0] - +y[0]);
  const coppers = listed.length || 2;
  const copper = [1, 2, 4, 6, 8, 10, 12].includes(coppers) ? coppers : Math.min(12, coppers + (coppers % 2)); if (copper !== coppers) note('layers', coppers);
  const layerNames = copperNames(copper), netNames = new Map(); let netForm = 'numbered';
  const canon = new Map(), fileNames = {};
  listed.forEach((l, i) => { const n = String(l[1]); if (/^(F|B|In\d+)\.Cu$/.test(n)) return; const as = i === 0 ? 'F.Cu' : i === listed.length - 1 ? 'B.Cu' : 'In' + i + '.Cu'; canon.set(n, as); fileNames[as] = n; });
  const cu = (n) => canon.get(n) || n, layerCu = (node) => cu(layerOf(node));
  for (const n of kids(root, 'net')) if (n.length > 2) netNames.set(String(n[1]), String(n[2]));
  const netOf = (node) => { const n = kid(node, 'net'); if (!n) return ''; if (n.length > 2) return String(n[2]); const v = String(n[1] ?? ''); if (netNames.has(v)) return netNames.get(v); if (!netNames.size) { netForm = 'named'; return v; } return ''; };

  const rules = {}, mm = kid(setup, 'pad_to_mask_clearance'); if (mm) rules.maskMargin = num(mm[1]);
  const cls = kids(root, 'net_class').find((c) => c[1] === 'Default');   // older files keep the default class in the board itself
  if (cls) for (const [from, to] of [['clearance', 'clearance'], ['trace_width', 'trackWidth'], ['via_dia', 'viaDia'], ['via_drill', 'viaDrill']]) { const c = kid(cls, from); if (c && num(c[1]) > 0) rules[to] = num(c[1]); }
  const tmin = kid(setup, 'trace_min'); if (tmin && num(tmin[1]) > 0) rules.minTrackWidth = num(tmin[1]);
  const fromProject = project ? projectRules(project) : {}; Object.assign(rules, fromProject);
  const rulesFrom = Object.keys(fromProject).length ? 'project' : cls ? 'board' : 'examples';

  const board = new Board({ name: String(name).replace(/\.kicad_pcb$/i, '').slice(0, 120) || 'board', outline: [[0, 0], [1, 0], [1, 1]], copper, rules, thickness: num(kid(kid(root, 'general'), 'thickness')?.[1], 1.6) || 1.6 });
  board.texts = [];
  const edges = [], refs = new Set(), counts = { footprints: 0, tracks: 0, vias: 0, zones: 0 };
  const edgeIn = (g, map) => { for (const s of graphic(g, map)) { const a = M(s.a), b = M(s.b); edges.push({ a, b, bulge: s.mid ? bulgeOf(a, b, M(s.mid)) : 0 }); } };

  nodes.forEach((node, k) => {
    if (!Array.isArray(node)) return;
    const head = node[0];
    if (head === 'footprint' || head === 'module') { counts.footprints++; readFootprint(node, k); return; }
    if (head === 'segment' || head === 'arc') {
      const layer = layerCu(node), s = kid(node, 'start'), e = kid(node, 'end'), w = num(kid(node, 'width')?.[1]);
      if (!layerNames.includes(layer) || !s || !e || !(w > 0)) { note('track'); return; }
      const a = M([num(s[1]), num(s[2])]), b = M([num(e[1]), num(e[2])]); let pts = [a, b];
      const m = head === 'arc' ? kid(node, 'mid') : null;
      if (m) { const ed = pathEdges([[a[0], a[1], bulgeOf(a, b, M([num(m[1]), num(m[2])]))], [b[0], b[1], 0]])[0]; if (ed.c) pts = arcPoints(ed.a, ed.b, ed.c, ed.cw); }
      counts.tracks++; board.addTrack(netOf(node), layer, w, pts); board.tracks[board.tracks.length - 1].k = k; return;
    }
    if (head === 'via') {
      const at = kid(node, 'at'), dia = num(kid(node, 'size')?.[1]), drill = num(kid(node, 'drill')?.[1]) || board.rules.viaDrill;
      if (!at || !(dia > drill)) { note('via'); return; }
      if (has(node, 'blind') || has(node, 'micro')) note('blindvia');
      const p = M([num(at[1]), num(at[2])]); counts.vias++; board.addVia(netOf(node), p[0], p[1], drill, dia); board.vias[board.vias.length - 1].k = k; return;
    }
    if (head === 'zone') { readZone(node, k); return; }
    if (/^gr_/.test(head)) {
      const layer = layerOf(node);
      if (layer === 'Edge.Cuts') edgeIn(node);
      else if (head === 'gr_text') {
        const at = kid(node, 'at'); if (!at) return; const p = M([num(at[1]), num(at[2])]), fx = kid(node, 'effects');
        board.texts.push({ s: String(node[1]).slice(0, 400), x: p[0], y: p[1], rot: num(at[3]), h: num(kid(kid(fx, 'font'), 'size')?.[1], 1), mirror: has(kid(fx, 'justify'), 'mirror'), layer, k });
      }
    }
  });

  function readZone(node, k) {
    const listed = [...(kid(node, 'layer') || []).slice(1), ...(kid(node, 'layers') || []).slice(1)].map((n) => cu(String(n)));
    const layers = layerNames.filter((l) => listed.includes(l) || listed.includes('*.Cu') || (listed.includes('F&B.Cu') && (l === 'F.Cu' || l === 'B.Cu')));
    const poly = kids(kid(kid(node, 'polygon'), 'pts'), 'xy').map((p) => M([num(p[1]), num(p[2])]));
    counts.zones++;
    if (poly.length < 3) { note('zone'); return; }
    const keep = kid(node, 'keepout');
    if (keep) {
      const no = (w) => kid(keep, w)?.[1] === 'not_allowed', side = layers.length > 1 ? 'both' : layers[0] === 'B.Cu' ? 'bottom' : 'top';
      for (const kind of [no('tracks') || no('copperpour') ? 'route' : null, no('vias') ? 'via' : null, no('footprints') ? 'place' : null]) if (kind) board.addKeepout(kind, poly, { side }).k = k;
      return;
    }
    if (!layers.length) return;   // a filled drawing on a layer that is not copper: kept in the file, not copper here
    const net = netOf(node) || String(kid(node, 'net_name')?.[1] || ''), cl = kid(kid(node, 'connect_pads'), 'clearance'), fills = kids(node, 'filled_polygon');
    for (const layer of layers) {
      board.addZone(net, layer, poly, cl ? num(cl[1]) : board.rules.clearance); const z = board.zones[board.zones.length - 1]; z.k = k;
      const fill = fills.filter((f) => (layerCu(f) || layers[0]) === layer).map((f) => kids(kid(f, 'pts'), 'xy').map((p) => M([num(p[1]), num(p[2])]))).filter((p) => p.length > 2);
      if (fill.length) z.fill = fill;
    }
  }

  function readFootprint(node, k) {
    const at = kid(node, 'at'), x = num(at?.[1]), y = num(at?.[2]), rot = num(at?.[3]), side = layerCu(node) === 'B.Cu' ? 'bottom' : 'top', flip = side === 'bottom' ? -1 : 1;
    const world = (p) => { const r = rotPt([p[0], -p[1]], rot); return [x + r[0], y - r[1]]; };   // footprint-local file point → file point
    const local = (p) => [r6(flip * p[0]), r6(-p[1])];   // footprint-local file point → the model's pad frame
    const text2 = (what) => { const prop = kids(node, 'property').find((p) => String(p[1]).toLowerCase() === what); if (prop) return String(prop[2] ?? ''); const t = kids(node, 'fp_text').find((p) => p[1] === what); return t ? String(t[2] ?? '') : ''; };
    const prop = (n) => String(kids(node, 'property').find((p) => p[1] === n)?.[2] ?? '');
    if (String(node[1]) === 'cc:Hole') { const d = num(kid(kid(node, 'pad'), 'drill')?.[1]); if (d > 0) { const p = M([x, y]); board.addHole(p[0], p[1], d, has(kid(node, 'pad'), 'thru_hole'), prop('cc_id')).k = k; return; } }
    let ref = text2('reference') || 'REF**'; if (refs.has(ref)) { let i = 2; while (refs.has(ref + '#' + i)) i++; ref = ref + '#' + i; } refs.add(ref);
    const pads = [], padNets = {}, crt = [], silk = []; let unnamed = 0;
    const ties = kid(node, 'net_tie_pad_groups')?.slice(1).map((s) => String(s).split(',').map((v) => v.trim())) || [];
    for (const c of node.slice(2)) {
      if (!Array.isArray(c)) continue;
      if (c[0] === 'pad') {
        const type = c[2], shape = String(c[3]), pat = kid(c, 'at'), size = kid(c, 'size'); if (!pat || !size) { note('pad'); continue; }
        const layers = (kid(c, 'layers') || []).slice(1).map((n) => cu(String(n))), onCu = layers.filter((l) => /\.Cu$/.test(l)), thru = type === 'thru_hole' || type === 'np_thru_hole';
        if (!thru && !onCu.length) continue;   // a paste or mask opening only: stays in the file
        const d = kid(c, 'drill'); let drill = 0;
        if (d) { if (d[1] === 'oval') { drill = Math.min(num(d[2]), num(d[3]) || num(d[2])); note('slot'); } else drill = num(d[1]); if (kid(d, 'offset')) note('offset'); }
        let outline = null, w = num(size[1]), h = num(size[2]), px = num(pat[1]), py = num(pat[2]), kind = ['rect', 'circle', 'oval', 'roundrect'].includes(shape) ? shape : 'rect';
        if (shape === 'custom') {   // the box round the anchor and its drawn parts
          note('custom');
          const pts = [[-w / 2, -h / 2], [w / 2, h / 2]];
          for (const prim of (kid(c, 'primitives') || []).slice(1)) if (Array.isArray(prim)) for (const s of graphic(prim)) pts.push(s.a, s.b, ...(s.mid ? [s.mid] : []));
          // one drawn polygon is taken as it is; several parts together are taken as the ring round all of them
          const polys = (kid(c, 'primitives') || []).slice(1).filter((p) => Array.isArray(p)), ring = polys.length === 1 && polys[0][0] === 'gr_poly' ? kids(kid(polys[0], 'pts'), 'xy').map((p) => [num(p[1]), num(p[2])]) : hull(pts);
          const [x0, y0, x1, y1] = bbox(pts), o = rotPt([(x0 + x1) / 2, -(y0 + y1) / 2], num(pat[3]) - rot); w = x1 - x0; h = y1 - y0; px += o[0]; py -= o[1];
          if (ring.length > 2) outline = ring.map((p) => [r6(flip * (p[0] - (x0 + x1) / 2)), r6(-(p[1] - (y0 + y1) / 2))]);
        } else if (shape === 'trapezoid') note('custom');
        if (!(w > 0 && h > 0)) { note('pad'); continue; }
        let n = String(c[1]); if (n === '') n = '~' + (++unnamed);
        const p = local([px, py]), pad = { num: n, shape: kind, x: p[0], y: p[1], w: r6(w), h: r6(h), drill: thru ? r6(drill) : 0, plated: type !== 'np_thru_hole', rot: angle(flip * (num(pat[3]) - rot)) };
        const own2 = side === 'bottom' ? 'B.Cu' : 'F.Cu', other = side === 'bottom' ? 'F.Cu' : 'B.Cu';
        if (!pad.drill && !onCu.includes(own2) && !onCu.includes('*.Cu') && !onCu.includes('F&B.Cu') && onCu.includes(other)) pad.back = true;
        if (outline) pad.pts = outline;
        if (kind === 'roundrect') { const rr = num(kid(c, 'roundrect_rratio')?.[1], 0.25); if (rr > 0) pad.rr = rr; }
        const tie = ties.findIndex((g) => g.includes(n)); if (tie >= 0) pad.tie = tie + 1;
        pads.push(pad); const net = netOf(c); if (net) padNets[n] = net;
      } else if (/^fp_/.test(c[0])) {
        const layer = layerOf(c);
        if (layer === 'Edge.Cuts') edgeIn(c, world);
        else if (/CrtYd$/.test(layer)) for (const s of graphic(c)) crt.push(local(s.a), local(s.b), ...(s.mid ? [local(s.mid)] : []));
        else if (layer === (side === 'bottom' ? 'B' : 'F') + '.SilkS' && c[0] !== 'fp_text') for (const s of graphic(c)) { const pts = s.mid ? [local(s.a), local(s.mid), local(s.b)] : [local(s.a), local(s.b)]; silk.push(pts); }
      }
    }
    const around = crt.length ? crt : pads.flatMap((p) => { const r = Math.abs(p.rot % 180 - 90) < 45; return [[p.x - (r ? p.h : p.w) / 2 - 0.25, p.y - (r ? p.w : p.h) / 2 - 0.25], [p.x + (r ? p.h : p.w) / 2 + 0.25, p.y + (r ? p.w : p.h) / 2 + 0.25]]; });
    const courtyard = around.length ? bbox(around).map(r6) : [0, 0, 0, 0];
    const at2 = M([x, y]), lib = String(node[1]);
    const part = board.addPart(ref, { name: own ? lib.replace(/^cc:/, '') : lib, pads, courtyard, silk }, { x: at2[0], y: at2[1], rot: angle(rot), side, value: text2('value'), padNets, locked: has(node, 'locked'), part: prop('cc_part'), kind: prop('cc_kind'), height: num(prop('cc_height')) });
    part.k = k;
  }

  // outline
  const { loops, open } = chain(edges);
  if (open) note('openedge', open);
  if (loops.length) {
    const sized = loops.map((path) => ({ path, poly: flat(path) })).sort((a, b) => Math.abs(polyArea(b.poly)) - Math.abs(polyArea(a.poly)));
    board.setOutlinePath(sized[0].path); board.cutouts = sized.slice(1).map((l) => l.poly);
  } else {
    note('nooutline');
    const pts = [...board.items().flatMap((i) => (i.prim.k === 'cap' ? [i.prim.a, i.prim.b] : i.prim.pts))];
    const [x0, y0, x1, y1] = pts.length ? bbox(pts) : [0, 0, 10, 10]; board.outline = [[x0 - 1, y0 - 1], [x1 + 1, y0 - 1], [x1 + 1, y1 + 1], [x0 - 1, y1 + 1]];
  }
  board.nets.delete('');
  if (board.zones.some((z) => z.fill)) board.fillKey = copperKey(board);
  board.srcKey = textKey(text);
  for (const [code, n] of Object.entries(count)) problems.push({ code, n });
  return { board, problems, counts, origin, netForm, rulesFrom, fileNames };
}

// ------------------------------------------------------------------ writing

const same = (a, b) => (typeof a === 'number' ? Math.abs(a - b) < 2e-6 : Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i])) : a && typeof a === 'object' ? !!b && Object.keys({ ...a, ...b }).every((k) => same(a[k], b[k])) : a === b);

/** The writer of new nodes: model coordinates in, file text out. */
function emitter(board, origin, netId, form, names = {}) {
  const lq = (l) => q(names[l] || l);
  const X = (x) => n6(x + origin[0]), Y = (y) => n6(origin[1] - y), XY = (p) => X(p[0]) + ' ' + Y(p[1]);
  const netRef = (name, withName) => { if (form === 'named') return name ? ' (net ' + q(name) + ')' : ''; const id = netId(name); return ' (net ' + id + (withName ? ' ' + q(name) : '') + ')'; };
  const top = board.layers[0], bot = board.layers[board.layers.length - 1];
  const via = (v) => '(via (at ' + XY([v.x, v.y]) + ') (size ' + n6(v.dia) + ') (drill ' + n6(v.drill) + ') (layers ' + lq(top) + ' ' + lq(bot) + ')' + netRef(v.net) + ')';
  const track = (t) => {
    const out = [];
    for (let i = 1; i < t.pts.length; i++) out.push('(segment (start ' + XY(t.pts[i - 1]) + ') (end ' + XY(t.pts[i]) + ') (width ' + n6(t.width) + ') (layer ' + lq(t.layer) + ')' + netRef(t.net) + ')');
    return out.join('\n  ');
  };
  const poly = (pts) => '(polygon (pts ' + pts.map((p) => '(xy ' + XY(p) + ')').join(' ') + '))';
  const zone = (z) => '(zone' + netRef(z.net) + ' (net_name ' + q(z.net) + ') (layer ' + lq(z.layer) + ') (hatch edge 0.508)\n    (connect_pads (clearance ' + n6(z.clearance) + '))\n    (min_thickness 0.2)\n    (fill yes (thermal_gap 0.3) (thermal_bridge_width 0.3))\n    ' + poly(z.poly) + '\n  )';
  const keepout = (k) => { const no = (yes) => (yes ? 'not_allowed' : 'allowed'); return '(zone (net 0) (net_name "") (layers ' + (k.side === 'top' ? '"F.Cu"' : k.side === 'bottom' ? '"B.Cu"' : board.layers.map(q).join(' ')) + ') (hatch edge 0.508)\n    (connect_pads (clearance 0))\n    (min_thickness 0.2)\n    (keepout (tracks ' + no(k.kind === 'route') + ') (vias ' + no(k.kind === 'via') + ') (pads allowed) (copperpour ' + no(k.kind === 'route') + ') (footprints ' + no(k.kind === 'place') + '))\n    ' + poly(k.poly) + '\n  )'; };
  const text = (s, at, layer, extra = '') => '(effects (font (size 1 1) (thickness 0.15))' + extra + ')';
  const footprint = (p) => {
    const flip = p.side === 'bottom' ? -1 : 1, F = p.side === 'bottom' ? 'B' : 'F', L = (pt) => n6(flip * pt[0]) + ' ' + n6(-pt[1]);
    const out = ['(footprint ' + q('cc:' + (p.footprint || 'part')) + ' (layer "' + F + '.Cu")', '(at ' + XY([p.x, p.y]) + (p.rot ? ' ' + n6(angle(p.rot)) : '') + ')'];
    if (p.locked) out[0] += ' locked';
    out.push('(attr ' + (p.pads.some((d) => d.drill > 0) ? 'through_hole' : 'smd') + ')');
    for (const [name, v] of [['cc_part', p.part], ['cc_kind', p.kind], ['cc_height', p.height || '']]) if (v) out.push('(property "' + name + '" ' + q(v) + ')');
    const above = n6(p.courtyard[1] < 0 || p.courtyard[3] > 0 ? Math.max(Math.abs(p.courtyard[1]), Math.abs(p.courtyard[3])) + 0.8 : 1.5);
    out.push('(fp_text reference ' + q(p.ref) + ' (at 0 -' + above + (p.rot ? ' ' + n6(angle(p.rot)) : '') + ') (layer "' + F + '.SilkS") ' + text('', '', '') + ')');
    out.push('(fp_text value ' + q(p.value || '') + ' (at 0 ' + above + (p.rot ? ' ' + n6(angle(p.rot)) : '') + ') (layer "' + F + '.Fab") ' + text('', '', '') + ')');
    const c = p.courtyard, cc = [[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]];
    if (c[2] > c[0]) cc.forEach((a, i) => out.push('(fp_line (start ' + L(a) + ') (end ' + L(cc[(i + 1) % 4]) + ') (stroke (width 0.05) (type solid)) (layer "' + F + '.CrtYd"))'));
    for (const l of p.silk || []) for (let i = 1; i < l.length; i++) out.push('(fp_line (start ' + L(l[i - 1]) + ') (end ' + L(l[i]) + ') (stroke (width 0.12) (type solid)) (layer "' + F + '.SilkS"))');
    for (const d of p.pads) out.push(pad(p, d));
    return out.join('\n    ') + '\n  )';
  };
  const padRot = (p, d) => angle(p.rot + (p.side === 'bottom' ? -(d.rot || 0) : (d.rot || 0)));
  const pad = (p, d) => {
    const flip = p.side === 'bottom' ? -1 : 1, F = (p.side === 'bottom') !== !!d.back ? 'B' : 'F', thru = d.drill > 0, type = !thru ? 'smd' : d.plated === false ? 'np_thru_hole' : 'thru_hole', a = padRot(p, d), net = p.padNets[d.num] || '';
    return '(pad ' + q(d.num.startsWith('~') ? '' : d.num) + ' ' + type + ' ' + (d.pts ? 'custom' : d.shape) + ' (at ' + n6(flip * d.x) + ' ' + n6(-d.y) + (a ? ' ' + n6(a) : '') + ') (size ' + n6(d.w) + ' ' + n6(d.h) + ')' + (thru ? ' (drill ' + n6(d.drill) + ')' : '')
      + ' (layers ' + (thru ? '"*.Cu" "*.Mask"' : '"' + F + '.Cu" "' + F + '.Paste" "' + F + '.Mask"') + ')' + (d.shape === 'roundrect' ? ' (roundrect_rratio ' + n6(d.rr || 0.25) + ')' : '') + (d.pts ? ' (options (clearance outline) (anchor rect)) (primitives (gr_poly (pts ' + d.pts.map((r) => '(xy ' + n6(flip * r[0]) + ' ' + n6(-r[1]) + ')').join(' ') + ') (width 0) (fill yes)))' : '') + (net ? netRef(net, true) : '') + ')';
  };
  const hole = (h) => '(footprint "cc:Hole" (layer "F.Cu")\n    (at ' + XY([h.x, h.y]) + ')\n    ' + (h.id ? '(property "cc_id" ' + q(h.id) + ')\n    ' : '') + '(pad "" ' + (h.plated ? 'thru_hole' : 'np_thru_hole') + ' circle (at 0 0) (size ' + n6(h.drill) + ' ' + n6(h.drill) + ') (drill ' + n6(h.drill) + ') (layers "*.Cu" "*.Mask"))\n  )';
  const edges = () => {
    const out = [], line = (a, b) => out.push('(gr_line (start ' + XY(a) + ') (end ' + XY(b) + ') (stroke (width 0.1) (type default)) (layer "Edge.Cuts"))');
    const path = outlinePathOf(board) || board.outline.map((p) => [p[0], p[1], 0]);
    for (const e of pathEdges(path)) {
      if (!e.c) { line(e.a, e.b); continue; }
      const R = Math.hypot(e.a[0] - e.c[0], e.a[1] - e.c[1]), a0 = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]);
      let sweep = Math.atan2(e.b[1] - e.c[1], e.b[0] - e.c[0]) - a0; if (e.cw) { while (sweep >= -1e-12) sweep -= 2 * Math.PI; } else while (sweep <= 1e-12) sweep += 2 * Math.PI;
      const mid = [e.c[0] + R * Math.cos(a0 + sweep / 2), e.c[1] + R * Math.sin(a0 + sweep / 2)];
      out.push('(gr_arc (start ' + XY(e.a) + ') (mid ' + XY(mid) + ') (end ' + XY(e.b) + ') (stroke (width 0.1) (type default)) (layer "Edge.Cuts"))');
    }
    for (const c of board.cutouts || []) c.forEach((p, i) => line(p, c[(i + 1) % c.length]));
    return out.join('\n  ');
  };
  const gtext = (t) => '(gr_text ' + q(t.s) + ' (at ' + XY([t.x, t.y]) + (t.rot ? ' ' + n6(t.rot) : '') + ') (layer ' + q(t.layer) + ')\n    (effects (font (size ' + n6(t.h) + ' ' + n6(t.h) + ') (thickness ' + n6(t.h * 0.15) + '))' + (t.mirror ? ' (justify mirror)' : '') + ')\n  )';
  return { X, Y, XY, netRef, via, track, zone, keepout, footprint, pad, padRot, hole, edges, gtext, poly };
}

/** Every net name the board uses, in a stable order. */
const netsOf = (board) => { const s = new Set(); for (const p of board.parts) for (const d of p.pads) if (p.padNets[d.num]) s.add(p.padNets[d.num]); for (const l of [board.tracks, board.vias, board.zones]) for (const o of l) if (o.net) s.add(o.net); return [...s].sort(); };

function writeNew(board) {
  const nets = netsOf(board), id = (n) => (n ? nets.indexOf(n) + 1 : 0), E = emitter(board, OWN_ORIGIN, id, 'numbered'), inner = board.layers.slice(1, -1);
  const lines = ['(kicad_pcb (version 20221018) (generator ' + OWN + ')', '', '  (general', '    (thickness ' + n6(board.thickness) + ')', '  )', '', '  (paper "A4")', '  (layers'];
  lines.push('    (0 "F.Cu" signal)', ...inner.map((l, i) => '    (' + (i + 1) + ' ' + q(l) + ' signal)'), ...(board.copper > 1 ? ['    (31 "B.Cu" signal)'] : []));
  for (const [i, n] of [[32, 'B.Adhes'], [33, 'F.Adhes'], [34, 'B.Paste'], [35, 'F.Paste'], [36, 'B.SilkS'], [37, 'F.SilkS'], [38, 'B.Mask'], [39, 'F.Mask'], [40, 'Dwgs.User'], [41, 'Cmts.User'], [44, 'Edge.Cuts'], [45, 'Margin'], [46, 'B.CrtYd'], [47, 'F.CrtYd'], [48, 'B.Fab'], [49, 'F.Fab']]) lines.push('    (' + i + ' ' + q(n) + ' user)');
  lines.push('  )', '', '  (setup', '    (pad_to_mask_clearance ' + n6(board.rules.maskMargin) + ')', '    (aux_axis_origin ' + OWN_ORIGIN.join(' ') + ')', '  )', '', '  (net 0 "")', ...nets.map((n, i) => '  (net ' + (i + 1) + ' ' + q(n) + ')'), '');
  const body = [...board.parts.map(E.footprint), ...board.holes.map(E.hole), ...(board.texts || []).map(E.gtext), E.edges(), ...board.tracks.map(E.track), ...board.vias.map(E.via), ...board.zones.map(E.zone), ...(board.keepouts || []).map(E.keepout)];
  return lines.join('\n') + body.map((b) => '  ' + b).join('\n') + '\n)\n';
}

export function writeKicadPcb(board, { source = '' } = {}) {
  const changed = { removed: 0, rewritten: 0, added: 0 };
  const base = source && board.srcKey === textKey(source) ? readKicadPcb(source, { name: board.name }) : null;
  if (!base || !base.board) return { text: writeNew(board), kept: false, changed, stale: false };
  const root = parse(source), nodes = root.slice(1), b0 = base.board, edits = [];
  // net numbers: the file's own, new names after them
  const ids = new Map(); let maxId = 0, lastNet = null; const added = [];
  for (const n of kids(root, 'net')) { ids.set(String(n[2] ?? ''), +n[1]); maxId = Math.max(maxId, +n[1]); lastNet = n; }
  const netId = (name) => { if (!name) return 0; if (!ids.has(name)) { ids.set(name, ++maxId); added.push('(net ' + maxId + ' ' + q(name) + ')'); } return ids.get(name); };
  const E = emitter(board, base.origin, netId, base.netForm, base.fileNames);
  const span = (n) => [n.start, n.end];
  const cut = (n) => { let a = n.start; while (a > 0 && (source[a - 1] === ' ' || source[a - 1] === '\t')) a--; if (source[a - 1] === '\n') a--; if (source[a - 1] === '\r') a--; edits.push([a, n.end, '']); };
  const put = (n, s) => edits.push([...span(n), s]);
  const within = (node, list) => { let s = source.slice(node.start, node.end); for (const [a, b, r] of list.sort((x, y) => y[0] - x[0])) s = s.slice(0, a - node.start) + r + s.slice(b - node.start); return s; };
  const fresh = [];
  const stale = !!board.fillKey && board.fillKey !== copperKey(board);

  const byK = (list) => { const m = new Map(); for (const o of list) if (o.k !== undefined) { if (!m.has(o.k)) m.set(o.k, []); m.get(o.k).push(o); } return m; };
  /** One kind of object: unchanged nodes stay, changed ones are rewritten by `redo`, missing ones are cut, ones with no node are added. */
  const merge = (cur, old, view, redo, make) => {
    const now = byK(cur), was = byK(old);
    for (const [k, list] of was) {
      const node = nodes[k], mine = now.get(k);
      if (!mine) { cut(node); changed.removed++; } else if (!same(mine.map(view), list.map(view))) { redo(node, mine, list); changed.rewritten++; }
    }
    for (const o of cur) if (o.k === undefined || !was.has(o.k)) { fresh.push(make(o)); changed.added++; }
  };
  const uuid = (node) => { const u = kid(node, 'uuid') || kid(node, 'tstamp'); return u ? ' ' + source.slice(u.start, u.end) : ''; };
  const withId = (node, s) => s.replace(/\)$/, uuid(node) + ')');

  merge(board.tracks, b0.tracks, (t) => [t.net, t.layer, t.width, t.pts], (node, mine) => put(node, mine.length === 1 && mine[0].pts.length === 2 ? withId(node, E.track(mine[0])) : mine.map(E.track).join('\n  ')), E.track);
  merge(board.vias, b0.vias, (v) => [v.net, v.x, v.y, v.drill, v.dia], (node, mine) => put(node, withId(node, E.via(mine[0]))), E.via);
  merge(board.zones, b0.zones, (z) => [z.net, z.layer, z.poly], (node, mine, was) => {
    const list = [], z = mine[0];
    if (mine.length !== was.length) { put(node, mine.map(E.zone).join('\n  ')); return; }
    if (z.net !== was[0].net) { const n = kid(node, 'net'), nm = kid(node, 'net_name'); if (n) list.push([...span(n), E.netRef(z.net).trim()]); if (nm) list.push([...span(nm), '(net_name ' + q(z.net) + ')']); }
    if (!same(z.poly, was[0].poly)) { const p = kid(node, 'polygon'); if (p) list.push([...span(p), E.poly(z.poly)]); for (const f of kids(node, 'filled_polygon')) list.push([...span(f), '']); }
    put(node, within(node, list));
  }, E.zone);
  // stale fills come out, so the program that opens the file fills the zones again instead of trusting old copper
  if (stale) for (const k of byK(b0.zones).keys()) { const fills = kids(nodes[k], 'filled_polygon'); if (fills.length && !edits.some((e) => e[0] <= nodes[k].start && e[1] >= nodes[k].end)) for (const f of fills) cut(f); }
  merge(board.keepouts || [], b0.keepouts || [], (z) => [z.kind, z.side, z.poly], (node, mine) => put(node, mine.map(E.keepout).join('\n  ')), E.keepout);
  merge(board.holes, b0.holes, (h) => [h.x, h.y, h.drill, !!h.plated], (node, mine) => put(node, mine.map(E.hole).join('\n  ')), E.hole);
  const shapeOf = (p) => [p.side, p.pads.map((d) => [d.num, d.shape, d.x, d.y, d.w, d.h, d.rot || 0, d.drill || 0, !!d.back, d.pts || 0])];
  merge(board.parts, b0.parts, (p) => [p.ref, p.value, p.x, p.y, angle(p.rot), p.padNets, shapeOf(p)], (node, mine, was) => {
    const p = mine[0], o = was[0];
    if (!same(shapeOf(p), shapeOf(o))) { put(node, E.footprint(p)); return; }   // another footprint: written anew
    const list = [], turned = angle(p.rot - o.rot), at = kid(node, 'at');
    if (at && (!same(p.x, o.x) || !same(p.y, o.y) || turned)) list.push([...span(at), '(at ' + E.XY([p.x, p.y]) + (p.rot ? ' ' + n6(angle(p.rot)) : '') + ')']);
    if (turned) for (const c of node) if (Array.isArray(c) && (c[0] === 'pad' || c[0] === 'fp_text' || c[0] === 'property')) { const a = kid(c, 'at'); if (a) { const r = angle(num(a[3]) + turned); list.push([...span(a), '(at ' + a[1] + ' ' + a[2] + (r ? ' ' + n6(r) : '') + (has(a, 'unlocked') ? ' unlocked' : '') + ')']); } }
    for (const [what, now, before] of [['reference', p.ref, o.ref], ['value', p.value, o.value]]) if (now !== before) {
      const c = kids(node, 'property').find((x) => String(x[1]).toLowerCase() === what) || kids(node, 'fp_text').find((x) => x[1] === what);
      if (c) { const s = source.slice(c.start, c.end), old = q(c[2] ?? ''), i = s.indexOf(old, s.indexOf(c[1]) + String(c[1]).length); if (i >= 0) list.push([c.start + i, c.start + i + old.length, q(now)]); }
    }
    if (!same(p.padNets, o.padNets)) {
      let unnamed = 0;
      for (const c of kids(node, 'pad')) {
        const number = String(c[1]) || '~' + (++unnamed), now = p.padNets[number] || '';
        if (now === (o.padNets[number] || '')) continue;
        const n = kid(c, 'net'), s = now ? E.netRef(now, true).trim() : '';
        // a turned pad's (at) is already in the list; the net is its own node, or goes in before the pad closes
        if (n) list.push([...span(n), s]); else if (s) list.push([c.end - 1, c.end - 1, ' ' + s]);
      }
    }
    put(node, within(node, list));
  }, E.footprint);
  merge(board.texts || [], b0.texts, (t) => [t.s, t.x, t.y, t.rot, t.h, t.layer], (node, mine) => put(node, E.gtext(mine[0])), E.gtext);

  const shape = (b) => [b.outline, outlinePathOf(b) || [], b.cutouts || []];
  if (!same(shape(board), shape(b0))) {
    for (const n of nodes) if (Array.isArray(n) && /^gr_/.test(n[0]) && layerOf(n) === 'Edge.Cuts') { cut(n); changed.removed++; }
    fresh.push(E.edges()); changed.added++;
  }
  if (!same(board.rules.maskMargin, b0.rules.maskMargin)) { const c = kid(kid(root, 'setup'), 'pad_to_mask_clearance'); if (c) { put(c, '(pad_to_mask_clearance ' + n6(board.rules.maskMargin) + ')'); changed.rewritten++; } }

  if (added.length && base.netForm === 'numbered') { if (lastNet) edits.push([lastNet.end, lastNet.end, added.map((a) => '\n  ' + a).join('')]); else fresh.unshift(...added); }
  if (fresh.length) { const close = root.end - 1; let a = close; while (a > 0 && /\s/.test(source[a - 1])) a--; edits.push([a, a, fresh.map((f) => '\n  ' + f).join('')]); }
  edits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = []; let last = 0;
  for (const [a, b, r] of edits) { if (a < last) continue; out.push(source.slice(last, a), r); last = b; }
  out.push(source.slice(last));
  return { text: out.join(''), kept: true, changed, stale };
}
