/* SPDX-License-Identifier: Apache-2.0 */
/**
 * parasitic.js — resistance and capacitance of the wires of a drawn layout (0.12 EC.15.2). DOM-free.
 *
 * What it does, in order:
 *   1. takes the conductor pieces and nets the device-netlist extraction found (extract.js `connectivity`) and cuts every layer into
 *      pieces that do not overlap (so no area is counted twice);
 *   2. makes a resistor network: each piece is a strip along its long side, with a node wherever something attaches to it (a device
 *      terminal, a probe point, a contact or via, another piece of the same layer, the middle of an overlap with another layer);
 *      strip resistance = sheet resistance × length / width; a contact or via is the technology file's value for one cut (cuts in
 *      parallel are parallel resistors); pieces of one layer that touch or overlap are one node;
 *   3. adds capacitors between nets: parallel plate (area of overlap × the table value for that pair of layers) and fringe (the
 *      length of a piece's edge that lies over or under a piece of another layer × the table value per length, down for the upper
 *      piece's edge and up for the lower piece's edge); optional capacitance to ground from a per-layer value the person types;
 *   4. gives the effective resistance from the first terminal of each net to the others (conjugate gradient on the network), the
 *      total capacitance of each net, a SPICE RC netlist, the device netlist with every terminal on its own node (the same
 *      elements, so it can be simulated), and a SPEF file (IEEE 1481 form) our own reader reads back.
 *
 * The numbers are the technology file's `rcx` tables (resistivity, plate, fringe up and down), read in the public extraction page of
 * an open kit. NOT in them, so NOT done: capacitance to the substrate (unless the person types a value), coupling between pieces of
 * one layer side by side, width-dependent sheet resistance, spreading resistance in a piece that is about as wide as it is long,
 * diffusion and well resistance, any device-internal parasitic. An aid, not a sign-off extraction.
 *
 *   extractParasitics(doc, cell, tech, { probes: [{ name, layer, x, y }] (um), ground: { layer: aF/um² }, cutOff: false, title })
 *     → { nets: [{ name, nodes, resistors, terminals: [{ name, node }], reff: [{ from, to, ohms }], cTotal, cGround, cCoupling }],
 *         resistors: [{ a, b, ohms, kind: 'strip' | 'cut', layer }], caps: [{ a, b, farads, kind: 'plate' | 'fringe' | 'ground', layers }],
 *         coupling: [{ a, b, farads }]  (net to net), spice, spiceDevices, spef, stats, problems }
 *   effectiveResistance(edges, n, a, b) → ohms (Infinity when a and b are not joined)
 */
import { connectivity, extractNetlist, overlap, joined, minus } from './extract.js';
import { throughBox } from './edit.js';
import { msg } from '../messages.js';

const AF = 1e-18;

/** A uniform grid of boxes: query(box) gives the ids whose boxes might touch it. */
class Grid {
  constructor(cell) { this.cell = Math.max(1, cell); this.m = new Map(); }
  _keys(b, f) { const c = this.cell; for (let x = Math.floor(b[0] / c); x <= Math.floor(b[2] / c); x++) for (let y = Math.floor(b[1] / c); y <= Math.floor(b[3] / c); y++) f(x * 4194304 + y); }
  add(box, id) { this._keys(box, (k) => { const l = this.m.get(k); if (l) l.push(id); else this.m.set(k, [id]); }); }
  query(box) { const out = new Set(); this._keys(box, (k) => { const l = this.m.get(k); if (l) for (const i of l) out.add(i); }); return [...out]; }
}

/** Resistance between nodes a and b of a network of resistors (edges: [i, j, ohms]; n nodes) by conjugate gradient. */
export function effectiveResistance(edges, n, a, b) {
  if (a === b) return 0;
  const adj = Array.from({ length: n }, () => []);
  for (const [i, j, r] of edges) { if (i === j) continue; const g = 1 / Math.max(r, 1e-12); adj[i].push([j, g]); adj[j].push([i, g]); }
  // reachable?
  const seen = new Uint8Array(n); const q = [a]; seen[a] = 1;
  for (let k = 0; k < q.length; k++) for (const [j] of adj[q[k]]) if (!seen[j]) { seen[j] = 1; q.push(j); }
  if (!seen[b]) return Infinity;
  const nodes = q;                                    // the component, with node a grounded
  const idx = new Int32Array(n).fill(-1); let m = 0; for (const v of nodes) if (v !== a) idx[v] = m++;
  const diag = new Float64Array(m); for (const v of nodes) if (v !== a) for (const [j, g] of adj[v]) diag[idx[v]] += g;
  const mul = (x, y) => { for (let i = 0; i < m; i++) y[i] = diag[i] * x[i]; for (const v of nodes) if (v !== a) { const iv = idx[v]; for (const [j, g] of adj[v]) if (j !== a) y[iv] -= g * x[idx[j]]; } };
  const rhs = new Float64Array(m); rhs[idx[b]] = 1;
  const x = new Float64Array(m), r = Float64Array.from(rhs), z = new Float64Array(m), p = new Float64Array(m), Ap = new Float64Array(m);
  for (let i = 0; i < m; i++) { z[i] = r[i] / diag[i]; p[i] = z[i]; }
  let rz = 0; for (let i = 0; i < m; i++) rz += r[i] * z[i];
  for (let it = 0; it < 4 * m + 50 && rz > 1e-28; it++) {
    mul(p, Ap); let pAp = 0; for (let i = 0; i < m; i++) pAp += p[i] * Ap[i];
    const al = rz / pAp; for (let i = 0; i < m; i++) { x[i] += al * p[i]; r[i] -= al * Ap[i]; }
    let rz2 = 0; for (let i = 0; i < m; i++) { z[i] = r[i] / diag[i]; rz2 += r[i] * z[i]; }
    const be = rz2 / rz; rz = rz2; for (let i = 0; i < m; i++) p[i] = z[i] + be * p[i];
  }
  return x[idx[b]];
}

const mid = (a, b) => Math.round((a + b) / 2);
const inter = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const num = (v) => String(+Number(v).toPrecision(8));

export function extractParasitics(doc, cellName, tech, opts = {}) {
  const problems = [], P = (code, text, severity = 'warning') => problems.push({ code, text, severity, source: 'chip.draw.parasitic' });
  const rcx = tech.rcx;
  if (!rcx) throw Object.assign(new Error(msg('chip.say.draw.parasitic.the_technology_file_has_no_extraction')), { code: 'rcx.none' });
  const K = tech.dbPerUm, conn = connectivity(doc, cellName, tech, () => {});
  const { flat, key, nodes: onodes, root: oroot } = conn;
  const rank = new Map(tech.conductors.map((n, i) => [n, i]));
  const ground = opts.ground || {};

  // ---- 1 pieces that do not overlap
  const pieces = [], gridByLayer = new Map();
  const sizes = onodes.map((n) => Math.max(n.box[2] - n.box[0], n.box[3] - n.box[1])).sort((a, b) => a - b);
  const cell = Math.max(2000, (sizes[Math.floor(sizes.length / 2)] || 2000) * 3);
  const earlier = new Map();   // layer → Grid of original boxes already processed
  const all = new Grid(cell);
  onodes.forEach((n, i) => {
    let g = earlier.get(n.layer); if (!g) earlier.set(n.layer, g = new Grid(cell));
    const cutters = g.query(n.box).map((j) => onodes[j].box).filter((b) => overlap(b, n.box));
    for (const box of cutters.length ? minus(n.box.slice(), cutters) : [n.box.slice()]) {
      if (box[2] - box[0] <= 0 || box[3] - box[1] <= 0) continue;
      const w = box[2] - box[0], h = box[3] - box[1], idx = pieces.length;
      const p = { layer: n.layer, box, origin: i, net: oroot(i), axis: w >= h ? 'x' : 'y', width: Math.min(w, h), coords: new Set() };
      pieces.push(p); all.add(box, idx);
      let gl = gridByLayer.get(n.layer); if (!gl) gridByLayer.set(n.layer, gl = new Grid(cell)); gl.add(box, idx);
    }
    g.add(n.box, i);
  });

  // ---- attachments: (piece, coordinate along its long side) → resistor-network node
  const nodeKey = new Map(), nodeInfo = [];       // key → id, id → { piece, c }
  const att = (pi, x, y) => { const p = pieces[pi]; let c = p.axis === 'x' ? x : y; const lo = p.axis === 'x' ? p.box[0] : p.box[1], hi = p.axis === 'x' ? p.box[2] : p.box[3]; c = Math.min(hi, Math.max(lo, Math.round(c))); const k = pi + ',' + c; let id = nodeKey.get(k); if (id === undefined) { id = nodeInfo.length; nodeKey.set(k, id); nodeInfo.push({ piece: pi, c }); p.coords.add(c); } return id; };
  const parent = []; const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const unions = [], resReq = [], capReq = [];

  const piecesAt = (layer, box) => { const g = gridByLayer.get(layer); const pt = box[0] === box[2] && box[1] === box[3]; return g ? g.query(box).filter((i) => pieces[i].layer === layer && (pt ? box[0] >= pieces[i].box[0] && box[0] <= pieces[i].box[2] && box[1] >= pieces[i].box[1] && box[1] <= pieces[i].box[3] : overlap(pieces[i].box, box))) : []; };
  // same-layer joins
  for (let i = 0; i < pieces.length; i++) {
    const a = pieces[i];
    for (const j of gridByLayer.get(a.layer).query([a.box[0] - 1, a.box[1] - 1, a.box[2] + 1, a.box[3] + 1])) {
      if (j <= i || pieces[j].layer !== a.layer || !joined(a.box, pieces[j].box)) continue;
      const r = inter(a.box, pieces[j].box), cx = mid(r[0], r[2]), cy = mid(r[1], r[3]);
      unions.push([att(i, cx, cy), att(j, cx, cy)]);
    }
  }
  // cuts
  let missingCut = new Set();
  for (const c of tech.connect) for (const r of flat.rects.get(key(c.cut)) || []) {
    const box = r.slice(0, 4), ups = piecesAt(c.upper, box), lows = c.lower.flatMap((n) => piecesAt(n, box));
    if (!ups.length || !lows.length) continue;
    const cx = mid(box[0], box[2]), cy = mid(box[1], box[3]), a = att(ups[0], cx, cy), b = att(lows[0], cx, cy), ohms = rcx.cutOhms?.[c.cut];
    if (ohms === undefined) { missingCut.add(c.cut); unions.push([a, b]); } else resReq.push({ a, b, ohms, kind: 'cut', layer: c.cut });
  }
  for (const c of missingCut) P('rcx.nocut', msg('chip.say.draw.parasitic.the_technology_file_gives_no_resistance', { c }));
  // terminals: device pins, probes, labels
  const terminals = [];   // { name, node, net }
  const pinPoint = (layer, box) => { const pi = piecesAt(layer, box)[0]; if (pi === undefined) return null; const r = inter(pieces[pi].box, box); return { piece: pi, x: mid(r[0], r[2]), y: mid(r[1], r[3]) }; };
  for (const dv of flat.devices) for (const p of dv.device.pins || []) {
    const box = throughBox(dv.m, p.box), pp = pinPoint(p.layer, box); if (!pp) continue;
    terminals.push({ name: (dv.path || dv.cell) + ':' + p.name, node: att(pp.piece, pp.x, pp.y), net: pieces[pp.piece].net, pin: true, layer: p.layer, box });
  }
  for (const pr of opts.probes || []) {
    const x = Math.round(pr.x * K), y = Math.round(pr.y * K), pi = piecesAt(pr.layer, [x, y, x, y])[0];
    if (pi === undefined) { P('rcx.probe', msg('chip.say.draw.parasitic.the_probe_is_not_on_a', { name: pr.name, layer: pr.layer })); continue; }
    terminals.push({ name: pr.name, node: att(pi, x, y), net: pieces[pi].net });
  }
  for (const t of flat.labels) {
    if (t.path) continue;
    const L = tech.layers.find((x) => tech.conductors.includes(x.name) && ((x.gds[0] === t.l && x.gds[1] === t.d) || (x.label && x.label[0] === t.l && x.label[1] === t.d) || (x.pin && x.pin[0] === t.l && x.pin[1] === t.d)));
    if (!L) continue;
    const pi = piecesAt(L.name, [t.x, t.y, t.x, t.y])[0]; if (pi === undefined) continue;
    terminals.push({ name: t.text, node: att(pi, t.x, t.y), net: pieces[pi].net, label: true });
  }

  // ---- 3 capacitors (their attachment points make nodes too)
  const edgeCache = new Map();
  const edges = (pi) => { let e = edgeCache.get(pi); if (!e) edgeCache.set(pi, e = edges0(pi)); return e; };
  const edges0 = (pi) => {      // the edges of a piece not shared with another piece of the same layer, as { h, at, a, b }
    const p = pieces[pi], [x0, y0, x1, y1] = p.box, out = [];
    const neigh = gridByLayer.get(p.layer).query([x0 - 1, y0 - 1, x1 + 1, y1 + 1]).filter((j) => j !== pi && pieces[j].layer === p.layer).map((j) => pieces[j].box);
    const cut = (h, at, a, b, side) => {
      let segs = [[a, b]];
      for (const q of neigh) {
        const touches = h ? (side > 0 ? q[1] === at : q[3] === at) : (side > 0 ? q[0] === at : q[2] === at);
        if (!touches) continue;
        const qa = h ? q[0] : q[1], qb = h ? q[2] : q[3], next = [];
        for (const [s, e] of segs) { if (qb <= s || qa >= e) { next.push([s, e]); continue; } if (qa > s) next.push([s, qa]); if (qb < e) next.push([qb, e]); }
        segs = next;
      }
      for (const [s, e] of segs) if (e > s) out.push({ h, at, a: s, b: e });
    };
    cut(true, y1, x0, x1, 1); cut(true, y0, x0, x1, -1); cut(false, x1, y0, y1, 1); cut(false, x0, y0, y1, -1);
    return out;
  };
  const fringe = (u, l, table, ku) => {    // edges of piece u lying inside piece l (strictly), × the value
    const v = table?.[ku]; if (!(v > 0)) return;
    const L = pieces[l].box;
    for (const e of edges(u)) {
      let a, b;
      if (e.h) { if (!(e.at > L[1] && e.at < L[3])) continue; a = Math.max(e.a, L[0]); b = Math.min(e.b, L[2]); } else { if (!(e.at > L[0] && e.at < L[2])) continue; a = Math.max(e.a, L[1]); b = Math.min(e.b, L[3]); }
      if (!(b > a)) continue;
      const m = mid(a, b), x = e.h ? m : e.at, y = e.h ? e.at : m;
      capReq.push({ a: att(u, x, y), b: att(l, x, y), farads: v * ((b - a) / K) * AF, kind: 'fringe', layers: [pieces[u].layer, pieces[l].layer], nets: [pieces[u].net, pieces[l].net] });
    }
  };
  for (let i = 0; i < pieces.length; i++) {
    const a = pieces[i];
    for (const j of all.query(a.box)) {
      if (j === i) continue;
      const b = pieces[j]; if (b.layer === a.layer || b.net === a.net) continue;
      const ra = rank.get(a.layer), rb = rank.get(b.layer); if (ra === undefined || rb === undefined) continue;
      if (ra > rb) { // i is the upper piece: its edges over j (fringe down); j's edges under it (fringe up) are counted when the pair is seen from j's side
        fringe(i, j, rcx.fringeDownAFPerUm, a.layer + '/' + b.layer);
        continue;
      }
      // i is the lower piece
      if (overlap(a.box, b.box)) {
        const r = inter(a.box, b.box), area = ((r[2] - r[0]) / K) * ((r[3] - r[1]) / K), v = rcx.plateAFPerUm2?.[a.layer + '/' + b.layer];
        if (v > 0) capReq.push({ a: att(i, mid(r[0], r[2]), mid(r[1], r[3])), b: att(j, mid(r[0], r[2]), mid(r[1], r[3])), farads: v * area * AF, kind: 'plate', layers: [a.layer, b.layer], nets: [a.net, b.net] });
      }
      fringe(i, j, rcx.fringeUpAFPerUm, a.layer + '/' + b.layer);
    }
    const g = ground[a.layer];
    if (g > 0) { const area = ((a.box[2] - a.box[0]) / K) * ((a.box[3] - a.box[1]) / K); capReq.push({ a: att(i, mid(a.box[0], a.box[2]), mid(a.box[1], a.box[3])), b: -1, farads: g * area * AF, kind: 'ground', layers: [a.layer], nets: [a.net] }); }
  }

  // a piece nothing attaches to still belongs to a net: give it one node in its middle
  pieces.forEach((p, pi) => { if (!p.coords.size) att(pi, mid(p.box[0], p.box[2]), mid(p.box[1], p.box[3])); });
  // ---- 2 the network: a chain along each piece
  for (let id = 0; id < nodeInfo.length; id++) parent.push(id);
  for (const [a, b] of unions) { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); }
  const resistors = [];
  pieces.forEach((p, pi) => {
    const cs = [...p.coords].sort((a, b) => a - b), rho = rcx.sheetOhms?.[p.layer];
    if (rho === undefined && cs.length > 1) P('rcx.nosheet', msg('chip.say.draw.parasitic.the_technology_file_gives_no_sheet', { layer: p.layer }));
    for (let k = 1; k < cs.length; k++) {
      const a = find(nodeKey.get(pi + ',' + cs[k - 1])), b = find(nodeKey.get(pi + ',' + cs[k]));
      resistors.push({ a, b, ohms: (rho || 0) * ((cs[k] - cs[k - 1]) / K) / (p.width / K), kind: 'strip', layer: p.layer });
    }
  });
  for (const r of resReq) resistors.push({ a: find(r.a), b: find(r.b), ohms: r.ohms, kind: 'cut', layer: r.layer });
  const caps = capReq.map((c) => ({ a: find(c.a), b: c.b < 0 ? -1 : find(c.b), farads: c.farads, kind: c.kind, layers: c.layers, nets: c.nets }));

  // nets
  const netOfNode = new Map();
  for (let id = 0; id < nodeInfo.length; id++) netOfNode.set(find(id), pieces[nodeInfo[id].piece].net);
  const netIds = [...new Set([...netOfNode.values()])].sort((a, b) => a - b);
  // device netlist first (it names the nets and tells which node each terminal sits on)
  const netName = new Map(), nodeName = new Map();
  const roots = new Map();    // net → the nodes of that net (roots), in id order
  for (const [r, n] of [...netOfNode.entries()].sort((a, b) => a[0] - b[0])) (roots.get(n) || roots.set(n, []).get(n)).push(r);
  const label = (n) => { for (const t of terminals) if (t.net === n && t.label) return t.name; return conn.named.get(n) || null; };
  const myNet = (layer, box) => { const pp = pinPoint(layer, box); return pp ? { pp, net: pieces[pp.piece].net } : null; };
  const nodeAt = (pp) => find(att(pp.piece, pp.x, pp.y));
  const baseOf = (n) => netName.get(n);
  const nodeLabel = (n, r, sep) => { const list = roots.get(n); const k = list.indexOf(r); return list.length === 1 ? baseOf(n) : baseOf(n) + sep + (k + 1); };
  const ex = extractNetlist(doc, cellName, tech, { title: opts.title || cellName, pinNode: (nm, layer, box) => { const m = myNet(layer, box); if (!m) return nm; if (!netName.has(m.net)) netName.set(m.net, nm); return nodeLabel(m.net, nodeAt(m.pp), '_p'); } });
  // nets the device netlist does not mention: their label, else wire<k>
  let anon = 0;
  for (const n of netIds) if (!netName.has(n)) { const l = label(n); netName.set(n, l || 'wire' + (++anon)); }
  // the device pass names nets by the first terminal it meets, before every net name is known: rebuild its text now that they are
  const ex2 = extractNetlist(doc, cellName, tech, { title: opts.title || cellName, pinNode: (nm, layer, box) => { const m = myNet(layer, box); return m ? nodeLabel(m.net, nodeAt(m.pp), '_p') : nm; } });
  const nm = (r, sep) => (r === -1 ? '0' : nodeLabel(netOfNode.get(r), r, sep));

  // ---- 4 results per net
  const termsByNet = new Map();
  for (const t of terminals) (termsByNet.get(t.net) || termsByNet.set(t.net, []).get(t.net)).push({ name: t.name, node: find(t.node) });
  const idxOf = new Map(); [...netOfNode.keys()].forEach((r, i) => idxOf.set(r, i));
  const resByNet = new Map(), capsByNet = new Map();
  const push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const r of resistors) push(resByNet, netOfNode.get(r.a), r);
  for (const c of caps) { if (c.b === -1) push(capsByNet, netOfNode.get(c.a), c); else { push(capsByNet, c.nets[0], c); if (c.nets[1] !== c.nets[0]) push(capsByNet, c.nets[1], c); } }
  const nets = netIds.map((n) => {
    const list = roots.get(n) || [], terms = termsByNet.get(n) || [];
    const mine = resByNet.get(n) || [], loc = new Map(list.map((r, i) => [r, i])), edgeList = mine.map((r) => [loc.get(r.a), loc.get(r.b), r.ohms]);
    const reff = [];
    for (let k = 1; k < terms.length; k++) reff.push({ from: terms[0].name, to: terms[k].name, ohms: effectiveResistance(edgeList, list.length, loc.get(terms[0].node), loc.get(terms[k].node)) });
    let cg = 0, cc = 0;
    for (const c of capsByNet.get(n) || []) { if (c.b === -1) cg += c.farads; else cc += c.farads; }
    for (const r of reff) if (r.ohms === Infinity) P('rcx.open', msg('chip.say.draw.parasitic.on_the_net_and_are_not', { get: netName.get(n), from: r.from, to: r.to }));
    return { name: netName.get(n), nodes: list.length, resistors: mine.length, terminals: terms.map((t) => ({ name: t.name, node: nodeLabel(n, t.node, '_p') })), reff, cGround: cg, cCoupling: cc, cTotal: cg + cc };
  });
  const coupling = new Map();
  for (const c of caps) if (c.b !== -1 && c.nets[0] !== c.nets[1]) { const [a, b] = c.nets[0] < c.nets[1] ? [c.nets[0], c.nets[1]] : [c.nets[1], c.nets[0]], k = a + ',' + b; const o = coupling.get(k) || { a: netName.get(a), b: netName.get(b), farads: 0 }; o.farads += c.farads; coupling.set(k, o); }

  // ---- text: SPICE RC, the merged device netlist, SPEF
  const rcLines = [];
  resistors.forEach((r, i) => { if (r.a !== r.b && r.ohms > 0) rcLines.push('Rp' + (i + 1) + ' ' + nm(r.a, '_p') + ' ' + nm(r.b, '_p') + ' ' + num(r.ohms)); });
  caps.forEach((c, i) => rcLines.push('Cp' + (i + 1) + ' ' + nm(c.a, '_p') + ' ' + nm(c.b, '_p') + ' ' + num(c.farads)));
  const head = '* ' + (opts.title || cellName) + ': parasitic resistance and capacitance of the drawn wires (CadCraft Chip design). Plate and fringe capacitance, no substrate term: not a sign-off extraction.';   // i18n-ignore: SPICE/SPEF text written to a file
  const spice = head + '\n' + rcLines.join('\n') + (rcLines.length ? '\n' : '') + '.end\n';
  const dl = ex2.spice.split('\n').filter((l) => l !== ''), endLine = dl.pop();
  const spiceDevices = dl.join('\n') + '\n* parasitics\n' + rcLines.join('\n') + (rcLines.length ? '\n' : '') + endLine + '\n';

  const fF = (v) => num(v * 1e15);
  const sp = ['*SPEF "IEEE 1481-1998"', '*DESIGN "' + cellName + '"', '*DATE "generated"', '*VENDOR "CadCraft"', '*PROGRAM "CadCraft Chip design"', '*VERSION "0.12"', '*DESIGN_FLOW "NETLIST_TYPE_VERILOG"', '*DIVIDER /', '*DELIMITER :', '*BUS_DELIMITER [ ]', '*T_UNIT 1 NS', '*C_UNIT 1 FF', '*R_UNIT 1 OHM', '*L_UNIT 1 HENRY', ''];   // i18n-ignore: SPICE/SPEF text written to a file
  const spefName = (r) => nm(r, ':');
  for (const n of nets) {
    const id = netIds[nets.indexOf(n)], mineCaps = capsByNet.get(id) || [];
    sp.push('*D_NET ' + n.name + ' ' + fF(n.cTotal), '*CONN');
    for (const t of termsByNet.get(id) || []) { const own = terminals.find((x) => x.node === t.node && x.name === t.name); sp.push(own && own.pin ? '*I ' + t.name + ' B' : '*P ' + t.name + ' B'); }
    sp.push('*CAP'); let k = 0;
    for (const c of mineCaps) {
      const own = c.b === -1 || netOfNode.get(c.a) === id ? c.a : c.b, other = own === c.a ? c.b : c.a;
      if (c.b === -1) sp.push(++k + ' ' + spefName(c.a) + ' ' + fF(c.farads)); else sp.push(++k + ' ' + spefName(own) + ' ' + spefName(other) + ' ' + fF(c.farads));
    }
    sp.push('*RES'); k = 0;
    for (const r of resByNet.get(id) || []) if (r.a !== r.b && r.ohms > 0) sp.push(++k + ' ' + spefName(r.a) + ' ' + spefName(r.b) + ' ' + num(r.ohms));
    sp.push('*END', '');
  }
  const stats = { pieces: pieces.length, nodes: idxOf.size, resistors: resistors.filter((r) => r.a !== r.b).length, caps: caps.length, nets: nets.length };
  const named = (r) => nm(r, '_p');
  return { nets, resistors: resistors.map((r) => ({ a: named(r.a), b: named(r.b), ohms: r.ohms, kind: r.kind, layer: r.layer })), caps: caps.map((c) => ({ a: named(c.a), b: named(c.b), farads: c.farads, kind: c.kind, layers: c.layers })), coupling: [...coupling.values()], spice, spiceDevices, spef: sp.join('\n'), stats, problems: [...problems, ...ex2.problems] };
}
