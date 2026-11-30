/* SPDX-License-Identifier: Apache-2.0 */
/**
 * depth.js — the tool folds of the Lightning, earthing and busbars add-on's second part (0.12 EC.13.2): a 3-D substation from generic equipment, tower
 * statics, line routing, layered soil from Wenner readings, lightning risk. Each spec's run() reads the typed values, calls an engine of lib/substation and
 * returns a result for depth-ui.js. Text keys substation.d.<tool>.*
 */
import * as Y from './layout3d.js';
import * as T from './tower.js';
import * as R from './routing.js';
import * as S from './soil.js';
import * as K from './risk.js';
import * as L from './lightning.js';
import { rowsOf, fx } from './depth-ui.js';

const num = (v, d = 0) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
const bad = (key, vars) => ({ ok: false, error: key, vars });
const INK = { breaker: '#2f6fd8', disconnector: '#5b8bd8', ct: '#0e7490', vt: '#0e7490', arrester: '#2e7d32', transformer: '#b0489b', reactor: '#b0489b', insulator: '#7c8794', gantry: '#7c8794', mast: '#a16207', building: '#9aa3ad' };
export const DEFAULT_BAYS = 'F1: disconnector breaker ct disconnector arrester\nF2: disconnector breaker ct disconnector arrester\nT1: disconnector breaker transformer';

export const TOOLS = {
  layout: {
    id: 'layout',
    fields: [{ k: 'kv', kind: Y.LEVEL_IDS.map(String), def: '132' }, { k: 'bays', kind: 'area', rows: 4, def: DEFAULT_BAYS }, { k: 'pitch', kind: 'num', def: '' }, { k: 'busHeight', kind: 'num', def: '' }, { k: 'clearance', kind: 'num', def: '' }, { k: 'minLive', kind: 'num', def: 5.5 }, { k: 'mast', kind: 'num', def: 20 }, { k: 'cls', kind: ['none', 'I', 'II', 'III', 'IV'], def: 'II' }],
    examples: () => ({ kv: '132', bays: DEFAULT_BAYS, pitch: '', busHeight: '', clearance: '', minLive: 5.5, mast: 20, cls: 'II' }),
    run(v, ctx) {
      const t = ctx.t, bays = String(v.bays).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => { const [id, rest] = l.includes(':') ? l.split(':') : ['B' + (i + 1), l]; return { id: id.trim(), kinds: rest.trim().split(/[\s,]+/).filter(Boolean) }; });
      const unknown = [...new Set(bays.flatMap((b) => b.kinds).filter((k) => !(k in Y.KINDS)))];
      if (unknown.length) return bad('substation.d.layout.unknown', { kinds: unknown.join(', ') });
      const b = Y.build({ kv: Number(v.kv), bays, pitch: num(v.pitch), busHeight: num(v.busHeight), clearance: num(v.clearance), minLiveHeight: num(v.minLive, 2.5), masts: num(v.mast) > 0 ? { height: num(v.mast) } : null });
      if (!b.ok) return bad('substation.d.layout.bad');
      const items = [];
      for (const o of b.bodies) {
        if (o.kind === 'busbar') { items.push({ t: 'line', x0: o.x - o.w / 2, y0: o.y, x1: o.x + o.w / 2, y1: o.y, stroke: '#c2410c', w: 2 }); continue; }
        if (o.shape === 'cyl') items.push({ t: 'circle', x: o.x, y: o.y, r: Math.max(o.w, o.d) / 2, fill: INK[o.kind] || '#888' });
        else items.push({ t: 'rect', x0: o.x - o.w / 2, y0: o.y - o.d / 2, x1: o.x + o.w / 2, y1: o.y + o.d / 2, fill: INK[o.kind] || '#888', opacity: 0.85 });
      }
      const byId = new Map(b.bodies.map((o) => [o.id, o]));
      for (const c of b.clashes) { const A = byId.get(c.a), B = byId.get(c.b); items.push({ t: 'line', x0: A.x, y0: A.y, x1: B.x, y1: B.y, stroke: '#b91c1c', w: 2 }); }
      const lines = [{ key: 'substation.d.layout.res', id: 'res', vars: { n: b.count, bays: bays.length, w: fx(b.bounds[2] - b.bounds[0], 1), l: fx(b.bounds[3] - b.bounds[1], 1), bus: fx(b.busHeight, 1), tall: fx(b.tallest, 1), clr: fx(b.clearance, 2) } },
        { key: b.clashes.length ? 'substation.d.layout.clash' : 'substation.d.layout.noclash', cls: b.clashes.length ? 'ss-err' : 'ss-ok', id: 'clash', vars: { n: b.clashes.length } },
        { key: b.heightOk ? 'substation.d.layout.heightok' : 'substation.d.layout.heightlow', cls: b.heightOk ? 'ss-ok' : 'ss-err', id: 'height', vars: { h: fx(b.busHeight, 1), min: fx(b.minLiveHeight, 1) } }];
      const rows = b.clashes.slice(0, 20).map((c) => [`${c.a} (${c.aBay}) / ${c.b} (${c.bBay})`, fx(c.gap, 2), fx(c.required, 2)]);
      if (v.cls !== 'none') {
        const terms = b.bodies.filter((o) => o.kind === 'mast').map((o) => ({ x0: o.x, y0: o.y, z0: o.base, x1: o.x, y1: o.y, z1: o.base + o.h })), r = L.checkStructure({ model: Y.model(b.bodies), terminations: terms, cls: v.cls, h: 2 });
        if (r.ok) lines.push({ key: r.protectedSphere ? 'substation.d.layout.sphere.ok' : 'substation.d.layout.sphere.open', cls: r.protectedSphere ? 'ss-ok' : 'ss-warn', id: 'sphere', vars: { pct: fx(r.fraction * 100, 1), n: r.regions.length, r: fx(r.radius, 0), cls: v.cls } });
      }
      return { ok: true, lines, plan: { bounds: [b.bounds[0] - 3, b.bounds[1] - 3, b.bounds[2] + 3, b.bounds[3] + 3], items }, marks: ['substation.d.layout.mark'], table: rows.length ? { head: ['substation.col.pair', 'substation.col.gap', 'substation.col.required'], rows } : null,
        files: [{ name: 'substation-layout.obj', text: Y.obj(b.bodies), type: 'text/plain', labelKey: 'substation.d.layout.obj' }, { name: 'substation-layout.json', text: JSON.stringify({ format: 'cadcraft-substation-layout', version: 1, kv: Number(v.kv), bays, bodies: b.bodies }, null, 1), type: 'application/json', labelKey: 'substation.d.layout.json' }] };
    },
  },
  tower: {
    id: 'tower',
    fields: [{ k: 'H', kind: 'num', def: 30 }, { k: 'wb', kind: 'num', def: 3 }, { k: 'wt', kind: 'num', def: 1 }, { k: 'n', kind: 'num', def: 6 }, { k: 'legA', kind: 'num', def: 20 }, { k: 'braceA', kind: 'num', def: 8 }, { k: 'v', kind: 'num', def: 30 }, { k: 'd', kind: 'num', def: 28 }, { k: 'mass', kind: 'num', def: 1.6 }, { k: 'windSpan', kind: 'num', def: 400 }, { k: 'weightSpan', kind: 'num', def: 500 }, { k: 'conductors', kind: 'num', def: 6 }, { k: 'unbalance', kind: 'num', def: 10 }, { k: 'allow', kind: 'num', def: 200 }, { k: 'slender', kind: 'num', def: 200 }],
    examples: () => ({}),
    run(v, ctx) {
      const tw = T.lattice({ H: num(v.H), wb: num(v.wb), wt: num(v.wt), n: Math.round(num(v.n, 6)), legA: num(v.legA) * 1e-4, braceA: num(v.braceA) * 1e-4 });
      if (!tw || !(num(v.legA) > 0) || !(num(v.braceA) > 0)) return bad('substation.d.tower.bad');
      const top = tw.nodes.filter((n) => n.id.startsWith('P' + Math.round(num(v.n, 6)) + '_')), nc = Math.max(1, num(v.conductors, 1));
      tw.loads = T.towerLoads({ arms: top.map((n) => ({ node: n.id, count: nc / top.length })), conductor: { d: num(v.d) / 1000, mass: num(v.mass), Cd: 1 }, v: num(v.v), windSpan: num(v.windSpan), weightSpan: num(v.weightSpan), unbalance: num(v.unbalance) * 1000 });
      const r = T.solve(tw); if (!r.ok) return bad('substation.d.tower.fail', { why: (r.bad || []).join(', ') });
      const over = T.check(r, { allowable: num(v.allow) * 1e6, slenderLimit: num(v.slender, 200) }), topd = r.disp.filter((d) => top.some((n) => n.id === d.id));
      const dy = topd.reduce((s, d) => s + d.uy, 0) / topd.length, dx = topd.reduce((s, d) => s + d.ux, 0) / topd.length;
      const lines = [{ key: 'substation.d.tower.res', id: 'res', vars: { c: fx(-r.maxCompression / 1000, 1), tn: fx(r.maxTension / 1000, 1), dy: fx(dy * 1000, 1), dx: fx(dx * 1000, 1), n: tw.bars.length } },
        { key: over.length ? 'substation.d.tower.over' : 'substation.d.tower.fine', cls: over.length ? 'ss-err' : 'ss-ok', id: 'over', vars: { n: over.length, first: over[0] ? over[0].bar : '' } }];
      const nodeBy = new Map(tw.nodes.map((n) => [n.id, n])), pr = (i) => ({ x: nodeBy.get(tw.bars[i].a), y: nodeBy.get(tw.bars[i].b) });
      const items = tw.bars.map((b, i) => { const { x, y } = pr(i), N = r.bars[i].N; return { t: 'line', x0: x.y, y0: x.z, x1: y.y, y1: y.z, stroke: N >= 0 ? '#2f6fd8' : '#b91c1c', w: 1 }; });
      const legs = r.reactions.map((q) => [q.node, fx(q.fz / 1000, 1), fx(q.fy / 1000, 1), fx(q.fx / 1000, 1)]);
      return { ok: true, lines, plan: { bounds: [-num(v.wb) * 1.3, -1, num(v.wb) * 1.3, num(v.H) + 2], items }, marks: ['substation.d.tower.mark'], table: { head: ['substation.col.leg', 'substation.col.rz', 'substation.col.ry', 'substation.col.rx'], rows: legs } };
    },
  },
  route: {
    id: 'route',
    fields: [{ k: 'cols', kind: 'num', def: 40 }, { k: 'rows', kind: 'num', def: 30 }, { k: 'cell', kind: 'num', def: 50 }, { k: 'from', kind: 'text', def: '1, 2' }, { k: 'to', kind: 'text', def: '38, 27' }, { k: 'angleCost', kind: 'num', def: 100 }, { k: 'terrain', kind: ['no', 'yes'], def: 'no' }, { k: 'slopeCost', kind: 'num', def: 3, show: (v) => v.terrain === 'yes' }, { k: 'zones', kind: 'area', rows: 4, def: '15, 0, 18, 20, 0\n5, 8, 30, 12, 4\n24, 10, 34, 29, 2.5' }],
    examples: () => ({}),
    run(v, ctx) {
      let cols = Math.round(num(v.cols)), rows = Math.round(num(v.rows)), cell = num(v.cell, 1), x0 = 0, y0 = 0;
      const ends = (s) => String(s).split(/[,;\s]+/).map(Number);
      const zones = rowsOf(v.zones).filter((z) => z.length >= 5 && z.every(Number.isFinite)).map((z) => ({ c0: z[0], r0: z[1], c1: z[2], r1: z[3], cost: z[4] >= 1 ? z[4] : null }));
      let cost;
      if (v.terrain === 'yes') {
        const T = ctx.extra && ctx.extra.terrain ? ctx.extra.terrain() : null;
        if (!T) return bad('substation.d.route.noterrain');
        cell = (T.maxX - T.minX) / Math.max(2, cols); rows = Math.max(2, Math.min(500, Math.ceil((T.maxY - T.minY) / cell))); x0 = T.minX; y0 = T.minY;
        const z = (c, r) => T.z(x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell);
        cost = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
          const h = z(c, r); if (h === null) return null;
          let s = 0; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h2 = z(c + dc, r + dr); if (h2 !== null) s = Math.max(s, Math.abs(h2 - h) / cell); }
          return 1 + num(v.slopeCost, 0) * s * 10;
        }));
        for (const zn of zones) for (let r = Math.max(0, Math.min(zn.r0, zn.r1)); r <= Math.min(rows - 1, Math.max(zn.r0, zn.r1)); r++) for (let c = Math.max(0, Math.min(zn.c0, zn.c1)); c <= Math.min(cols - 1, Math.max(zn.c0, zn.c1)); c++) cost[r][c] = zn.cost;
      } else cost = R.raster(Math.max(2, cols), Math.max(2, rows), zones);
      const from = ends(v.from), to = ends(v.to);
      const r = R.route({ cols, rows, cell, cost, from, to, angleCost: num(v.angleCost) / 1 });
      if (!r.ok) return bad(r.bad[0] === 'blocked' ? 'substation.d.route.blocked' : r.bad[0] === 'ends' ? 'substation.d.route.ends' : 'substation.d.route.bad');
      const items = []; zones.forEach((z) => items.push({ t: 'rect', x0: Math.min(z.c0, z.c1), y0: Math.min(z.r0, z.r1), x1: Math.max(z.c0, z.c1) + 1, y1: Math.max(z.r0, z.r1) + 1, fill: z.cost === null ? '#444' : '#c2410c', opacity: z.cost === null ? 0.7 : Math.min(0.5, 0.08 * z.cost) }));
      items.push({ t: 'poly', pts: r.path.map((p) => [p[0] + 0.5, p[1] + 0.5]), stroke: '#2f6fd8', w: 2.5 }, { t: 'circle', x: from[0] + 0.5, y: from[1] + 0.5, r: 0.7, fill: '#2e7d32' }, { t: 'circle', x: to[0] + 0.5, y: to[1] + 0.5, r: 0.7, fill: '#b91c1c' });
      return { ok: true, plan: { bounds: [0, 0, cols, rows], items: [{ t: 'rect', x0: 0, y0: 0, x1: cols, y1: rows, fill: 'none', stroke: 'currentColor' }, ...items] }, marks: ['substation.d.route.mark'],
        lines: [{ key: 'substation.d.route.res', id: 'res', vars: { len: fx(r.length, 0), ratio: fx(r.length / r.straight, 3), n: r.angles.length, cost: fx(r.cost, 0) } }],
        table: r.angles.length ? { head: ['substation.col.at', 'substation.col.turn'], rows: r.angles.slice(0, 40).map((a) => [a.at.join(', '), fx(a.turn, 0)]) } : null,
        files: [{ name: 'line-route.csv', text: 'column,row,x,y\r\n' + r.path.map((p) => [p[0], p[1], (x0 + (p[0] + 0.5) * cell).toFixed(3), (y0 + (p[1] + 0.5) * cell).toFixed(3)].join(',')).join('\r\n') + '\r\n', type: 'text/csv', labelKey: 'substation.d.route.csv' }] };
    },
  },
  soil: {
    id: 'soil',
    fields: [{ k: 'unit', kind: ['rho', 'R'], def: 'rho' }, { k: 'readings', kind: 'area', rows: 6, def: '0.5, 118\n1, 140\n2, 190\n3, 235\n4, 270\n6, 318\n8, 345\n12, 372\n16, 385' }],
    examples: () => ({}),
    run(v, ctx) {
      const rows = rowsOf(v.readings).filter((r) => r.length >= 2 && r.every(Number.isFinite)), f = S.fit(rows.map((r) => (v.unit === 'R' ? { a: r[0], R: r[1] } : { a: r[0], rho: r[1] })));
      if (!f.ok) return bad('substation.d.soil.bad');
      const area = ctx.extra && ctx.extra.gridArea ? ctx.extra.gridArea() : 0, eff = area > 0 ? S.effective(f, area) : f.rho1;
      const lines = [{ key: f.layers === 2 ? 'substation.d.soil.two' : 'substation.d.soil.one', id: 'res', vars: { r1: fx(f.rho1, 1), r2: fx(f.rho2, 1), h: f.h ? fx(f.h, 2) : '–', k: fx(f.k, 3), rms: fx(f.rms * 100, 1), n: f.n } }, { key: 'substation.d.soil.eff', id: 'eff', vars: { eff: fx(eff, 1) } }];
      return { ok: true, lines, marks: ['substation.d.soil.mark'], chart: { series: [{ name: ctx.t('substation.d.u.measured'), pts: f.residuals.map((q) => [q.a, q.measured]) }, { name: ctx.t('substation.d.u.model'), pts: f.residuals.map((q) => [q.a, q.model]) }], xLabel: 'a (m)', yLabel: ctx.t('substation.d.u.rhoa') },
        table: { head: ['substation.col.spacing', 'substation.col.measured', 'substation.col.model', 'substation.col.diff'], rows: f.residuals.map((q) => [fx(q.a, 2), fx(q.measured, 1), fx(q.model, 1), fx((q.model / q.measured - 1) * 100, 1) + ' %']) },
        actions: ctx.extra && ctx.extra.applyRho ? [{ labelKey: 'substation.d.soil.apply', run: () => { ctx.extra.applyRho(eff); return ctx.t('substation.d.soil.applied', { v: fx(eff, 1) }); } }] : [] };
    },
  },
  risk: {
    id: 'risk',
    fields: [{ k: 'Td', kind: 'num', def: 30 }, { k: 'Ng', kind: 'num', def: '' }, { k: 'L', kind: 'num', def: 60 }, { k: 'W', kind: 'num', def: 40 }, { k: 'H', kind: 'num', def: 12 }, { k: 'env', kind: ['isolated', 'same', 'surrounded', 'hilltop'], def: 'isolated' }, { k: 'lps', kind: ['none', 'IV', 'III', 'II', 'I'], def: 'none' }, { k: 'target', kind: ['R1', 'R2', 'R3'], def: 'R1' },
      { k: 'PA', kind: 'num', def: 1 }, { k: 'PC', kind: 'num', def: 1 }, { k: 'PM', kind: 'num', def: 1 }, { k: 'LA', kind: 'num', def: 0.0001 }, { k: 'LB', kind: 'num', def: 0.01 }, { k: 'LC', kind: 'num', def: 0.001 }, { k: 'LM', kind: 'num', def: 0.001 }],
    examples: () => ({}),
    run(v, ctx) {
      const Ng = num(v.Ng) > 0 ? num(v.Ng) : K.ng(num(v.Td));
      const r = K.assess({ Ng, L: num(v.L), W: num(v.W), H: num(v.H), env: v.env, lps: v.lps, target: v.target, PA: v.PA, PC: v.PC, PM: v.PM, LA: v.LA, LB: v.LB, LC: v.LC, LM: v.LM });
      if (!r.ok) return bad('substation.d.risk.bad');
      const c = r.components, e = (x) => x.toExponential(2);
      return { ok: true, marks: ['substation.d.risk.mark'], lines: [{ key: 'substation.d.risk.res', id: 'res', vars: { ng: fx(Ng, 2), ad: fx(r.Ad, 0), nd: e(r.ND), nm: e(r.NM), r: e(r.R), rt: e(r.RT) } },
        { key: r.tolerable ? 'substation.d.risk.ok' : 'substation.d.risk.over', cls: r.tolerable ? 'ss-ok' : 'ss-err', id: 'verdict', vars: { f: fx(r.factor, 2), worst: r.worst } }],
        table: { head: ['substation.col.component', 'substation.col.risk', 'substation.col.share'], rows: [['RA', e(c.RA)], ['RB', e(c.RB)], ['RC', e(c.RC)], ['RM', e(c.RM)]].map(([n, x]) => [n, x, fx(r.R > 0 ? parseFloat(x) / r.R * 100 : 0, 1) + ' %']) } };
    },
  },
};
export const ORDER = ['layout', 'tower', 'route', 'soil', 'risk'];
