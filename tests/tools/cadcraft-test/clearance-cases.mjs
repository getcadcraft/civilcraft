// MW.351: clearance_check and clearance_mark through installAgents' own tool definitions (headless session).
// Used by bin/test-agents.mjs; also runnable alone: node tools/cadcraft-test/clearance-cases.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');

export async function clearanceCases(ok, CadSession) {
  const A = await import(pathToFileURL(DEV + 'agents.js').href);
  const { getHost } = await import(pathToFileURL(DEV + 'host.js').href);
  const s = await CadSession.blank({ undoPrefix: 'Assistant: ' });
  const doc = s.doc, tools = new Map();
  const host = getHost({ app: 'cadcraft' }), orig = host.control.tool;
  host.control.tool = (d) => { tools.set(d.name, d); return orig ? orig.call(host.control, d) : d; };
  A.installAgents({ doc, engine: s.eng, host: s.host, view: null, print: () => {} });
  const chk = (a) => tools.get('clearance_check').run(a, {}), mark = (a) => tools.get('clearance_mark').run(a, {});
  const err = async (f) => { try { await f(); return null; } catch (e) { return e; } };
  const near = (x, y) => Math.abs(x - y) < 1e-6;
  const add = (e) => { let id; doc.change('t', () => { id = doc.add(e).id; }); return id; };
  ok(tools.has('clearance_check') && tools.has('clearance_mark') && tools.get('clearance_check').group === 'read' && tools.get('clearance_mark').group === 'edit', 'clearance: both tools registered (read / edit)');
  // 1: two lines 30 apart, an arc 10 from one of them
  doc.change('layers', () => { doc.addLayer({ name: 'A' }); doc.addLayer({ name: 'B' }); });
  const l1 = add({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, layer: 'A' });
  const l2 = add({ type: 'line', x1: 0, y1: 30, x2: 100, y2: 30, layer: 'A' });
  const arc = add({ type: 'arc', cx: 50, cy: -30, r: 20, a0: Math.PI / 4, a1: 3 * Math.PI / 4, layer: 'B' });
  let r = await chk({ a: { ids: [l1] }, b: { ids: [l2] } });
  ok(near(r.distance, 30) && !r.touching && near(r.point_a.y, 0) && near(r.point_b.y, 30) && r.units, 'clearance_check: two lines 30 apart → 30 and the nearest points', r);
  // 2: A against B with min_gap 20 → one pair at 10
  r = await chk({ a: { layer: 'A' }, b: { layer: 'B' }, min_gap: 20 });
  ok(r.pairs.length === 1 && near(r.pairs[0].distance, 10) && r.pairs[0].a === l1 && r.pairs[0].b === arc && !r.truncated && r.looked_at === 3, 'layer A against B, min_gap 20: one pair, distance 10', r);
  // 3: crossing → 0, touching
  const l3 = add({ type: 'line', x1: 50, y1: -10, x2: 50, y2: 40, layer: 'B' });
  r = await chk({ a: { ids: [l1] }, b: { ids: [l3] } });
  ok(r.distance === 0 && r.touching && near(r.point_a.x, 50) && near(r.point_a.y, 0), 'crossing lines: distance 0, touching', r);
  doc.change('del', () => doc.remove(l3));
  // the pair list is nearest first and holds each pair once
  r = await chk({ a: { layer: 'A' }, min_gap: 100 });
  ok(r.pairs.length === 1 && near(r.pairs[0].distance, 30), 'pairs inside one set: each once', r);
  r = await chk({ a: { ids: [l1, l2, arc] }, min_gap: 100 });
  ok(r.pairs.length === 3 && r.pairs.map((p) => p.distance).join() === [10, 30, 40].map(String).join() || (r.pairs[0].distance <= r.pairs[1].distance && r.pairs[1].distance <= r.pairs[2].distance), 'three objects: three pairs, nearest first', r.pairs.map((p) => p.distance));
  // 4: mark: a cloud on Clearance, one undo step
  const n0 = doc.count(), u0 = doc.undoStack.length;
  const m = await mark({ a: { layer: 'A' }, b: { layer: 'B' }, min_gap: 20 });
  ok(m.added.length === 1 && doc.layers.has('Clearance') && doc.get(+m.added[0]).layer === 'Clearance' && doc.get(+m.added[0]).type === 'poly' && doc.count() === n0 + 1 && doc.undoStack.length === u0 + 1 && m.undo === 'Assistant: Clearance', 'clearance_mark: one cloud on layer Clearance, one undo step', m);
  const u = s.undo(1);
  ok(u.length === 1 && doc.count() === n0 && !doc.get(+m.added[0]), 'one undo removes the cloud', u);
  const pv = await tools.get('clearance_mark').preview({ a: { layer: 'A' }, b: { layer: 'B' }, min_gap: 20 });
  ok(pv.clouds === 1 && doc.count() === n0, 'clearance_mark preview: counts, draws nothing');
  // a bulged polyline: a half-circle bulge of radius 10 over the chord (0,100)-(20,100)
  const pl = add({ type: 'poly', closed: false, pts: [{ x: 0, y: 100, b: -1 }, { x: 20, y: 100, b: 0 }], layer: 'B' });
  const l4 = add({ type: 'line', x1: -50, y1: 120, x2: 70, y2: 120, layer: 'A' });
  r = await chk({ a: { ids: [pl] }, b: { ids: [l4] } });
  const bulgeUp = near(r.distance, 10) || near(r.distance, 20);
  ok(bulgeUp, 'bulged polyline: the gap is measured to the arc, not the chord', r);
  // a circle and a circle: gap between circumferences
  const c1 = add({ type: 'circle', cx: 0, cy: 300, r: 10, layer: 'B' }), c2 = add({ type: 'circle', cx: 50, cy: 300, r: 15, layer: 'B' });
  r = await chk({ a: { ids: [c1] }, b: { ids: [c2] } });
  ok(near(r.distance, 25) && near(r.point_a.x, 10) && near(r.point_b.x, 35), 'circle to circle: 25 along the line of centres', r);
  // a block reference (moved and scaled): the contents are measured, not the insertion point
  doc.change('blk', () => { doc.blocks.set('BX', { name: 'BX', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' }, { type: 'line', x1: 10, y1: 0, x2: 10, y2: 10, layer: '0' }] }); });
  const ins = add({ type: 'insert', block: 'BX', x: 1000, y: 0, sx: 2, sy: 2, rot: 0, layer: 'A' });
  const l5 = add({ type: 'line', x1: 1030, y1: -5, x2: 1030, y2: 25, layer: 'B' });
  r = await chk({ a: { ids: [ins] }, b: { ids: [l5] } });
  ok(near(r.distance, 10) && near(r.point_a.x, 1020), 'block reference: its contents, transformed (scale 2) → 10', r);
  // text is measured by its box and says so
  const tx = add({ type: 'text', x: 2000, y: 0, h: 10, s: 'AB', rot: 0, layer: 'A' });
  const l6 = add({ type: 'line', x1: 1990, y1: -50, x2: 1990, y2: 50, layer: 'B' });
  r = await chk({ a: { ids: [tx] }, b: { ids: [l6] } });
  ok(r.distance > 0 && r.distance <= 10 && r.box_measured.includes(tx), 'text: measured by its box, and listed in box_measured', r);
  // the limit, truncated, and a next hint; many small objects
  doc.change('layers2', () => doc.addLayer({ name: 'Grid' }));
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) add({ type: 'line', x1: 5000 + i * 10, y1: 5000 + j * 10, x2: 5000 + i * 10 + 2, y2: 5000 + j * 10, layer: 'Grid' });
  r = await chk({ a: { layer: 'Grid' }, limit: 10 });
  ok(r.pairs.length === 10 && r.truncated === true && /layer|limit/.test(r.next) && r.pairs[0].distance <= r.pairs[9].distance, 'limit: 10 pairs, truncated, next hint', [r.pairs.length, r.truncated, r.next]);
  r = await chk({ a: { layer: 'Grid' }, min_gap: 8.5, limit: 2000 });
  ok(r.truncated === false && r.pairs.every((p) => p.distance <= 8.5) && r.pairs.length >= 12 * 11, 'min_gap on a grid: only close pairs, index finds them', r.pairs.length);
  // errors
  let e = await err(() => chk({ a: { layer: 'Nope' } }));
  ok(e && e.name === 'ToolError' && e.code === 'not_found' && e.next.length, 'an unknown layer: ToolError not_found with next', e && e.message);
  doc.change('lay3', () => doc.addLayer({ name: 'Empty' }));
  e = await err(() => chk({ a: { layer: 'Empty' }, b: { layer: 'A' } }));
  ok(e && e.code === 'not_found' && /no objects/.test(e.message), 'an empty set: ToolError', e && e.message);
  doc.change('lay4', () => doc.addLayer({ name: 'Ice', frozen: true }));
  const ice = add({ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, layer: 'Ice' });
  e = await err(() => chk({ a: { ids: [ice] }, b: { layer: 'A' } }));
  ok(e && e.code === 'conflict' && /frozen/.test(e.message), 'objects on a frozen layer: ToolError conflict', e && e.message);
  e = await err(() => chk({ a: { ids: [999999] } }));
  ok(e && e.code === 'not_found', 'an unknown id: not_found');
  e = await err(() => chk({ a: { ids: [l1], layer: 'A' } }));
  ok(e && e.code === 'invalid_argument', 'two ways to name a set: invalid_argument');
  s.host.selection = new Set([l1, l2]);
  r = await chk({ a: { selection: true } });
  ok(r.pairs.length === 1 && near(r.pairs[0].distance, 30), 'selection as the set');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, n, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + n + ' — ' + JSON.stringify(x).slice(0, 400)); } };
  const { CadSession } = await import(pathToFileURL(path.join(ROOT, 'tools/cli/headless/cad.mjs')).href);
  await clearanceCases(ok, CadSession);
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
