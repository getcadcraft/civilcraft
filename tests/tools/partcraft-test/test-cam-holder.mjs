#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-holder.mjs — PartCraft's tool holders (cam-holder.js, 0.15 MW.822) against hand-made meshes with known answers: the
 * record and its limits, the discs of a body, the highest point of a triangle within a radius (against a brute-force sampling), a
 * 40 mm deep pocket (the depth, the shortest stickout that clears, no hit with it, a wall the cutter touches is not a hit), the
 * stock left, a tilted tool reported as not checked, a capped long path, a holder profile read off a stepped part, and the library
 * round trip. No solid kernel.
 *   node tools/partcraft-test/test-cam-holder.mjs
 */
import './fixtures.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const H = await import(DEV + 'cam-holder.js');
const T = await import(DEV + 'cam-tools.js');
const C = await import(DEV + 'cam.js');
const CP = await import(DEV + 'cam-paths.js');
const CS = await import(DEV + 'cam-sim.js');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };
const near = (a, b, tol, what) => ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const throws = (fn, what) => { try { fn(); ok(false, what + ' (no error)'); } catch { ok(true, what); } };

// a mesh from quads, each wound so that its normal points out of the material
function meshOf(quads) {
  const pos = [], idx = [];
  for (const q of quads) { const k = pos.length / 3; pos.push(...q.flat()); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), triFace: new Array(idx.length / 3).fill(0) };
}
const rectUp = (x0, y0, x1, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
const rectDown = (x0, y0, x1, y1, z) => rectUp(x0, y0, x1, y1, z).reverse();
const wall = (ax, ay, bx, by, z0, z1) => [[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]];
/** A 60 × 60 × 50 block with a 12 × 12 pocket 40 deep in the middle. */
function pocketBlock() {
  return meshOf([
    rectDown(0, 0, 60, 60, 0), wall(0, 0, 60, 0, 0, 50), wall(60, 0, 60, 60, 0, 50), wall(60, 60, 0, 60, 0, 50), wall(0, 60, 0, 0, 0, 50),
    rectUp(0, 0, 60, 24, 50), rectUp(0, 36, 60, 60, 50), rectUp(0, 24, 24, 36, 50), rectUp(36, 24, 60, 36, 50),
    rectUp(24, 24, 36, 36, 10),
    wall(36, 24, 24, 24, 10, 50), wall(36, 36, 36, 24, 10, 50), wall(24, 36, 36, 36, 10, 50), wall(24, 24, 24, 36, 10, 50),
  ]);
}
const modelOf = (mesh, box = { min: [0, 0, 0], max: [60, 60, 50] }) => ({ mesh, box });
const tool = (holder, props = {}) => T.newTool('flat', { id: 'em6', d: 6, fluteLen: 20, ...props, ...(holder ? { holder } : {}) });
const holder40 = (stickout, extra = {}) => ({ name: 'H40', stickout, shankD: null, segments: [{ d0: 40, d1: 40, h: 30 }], ...extra });
const line = (a, b, k = 'feed') => ({ k, a, b, f: 100, op: 'o' });
const run = (t, model, segs, sim = null, cap) => { const c = H.createCheck({ tool: t, model, sim, segs, ...(cap ? { cap } : {}) }); for (const s of segs) c.step(s); return c.done(); };

console.log('== record and limits');
ok(H.readHolder(holder40(15)).segments.length === 1, 'a holder reads');
throws(() => H.readHolder(holder40(15, { segments: new Array(9).fill({ d0: 10, d1: 10, h: 1 }) })), 'nine segments are refused');
throws(() => H.readHolder(holder40(15, { segments: [] })), 'no segments are refused');
throws(() => H.readHolder(holder40(1e9)), 'a huge stickout is refused');
throws(() => H.readHolder(holder40(15, { segments: [{ d0: 0, d1: 0, h: 5 }] })), 'a segment with no width is refused');
throws(() => H.readHolder(holder40(15, { segments: [{ d0: 5, d1: NaN, h: 5 }] })), 'NaN is refused');
ok(H.readHolder(holder40(15, { name: 'a\u0001b' })).name === 'ab', 'control characters leave the name');
const back = T.readTool(JSON.parse(JSON.stringify(tool(holder40(15)))));
ok(back.holder.stickout === 15 && back.holder.segments[0].d0 === 40, 'a tool keeps its holder through readTool');
ok(!('holder' in T.readTool(JSON.parse(JSON.stringify(tool(null))))), 'a tool without a holder reads as before');
const lib = T.readLibrary(T.exportLibrary([tool(holder40(15))]));
ok(lib[0].holder.name === 'H40', 'a library file keeps the holder');
ok(T.mergeTools([tool(holder40(15))], lib).added.length === 0 && T.mergeTools([tool(holder40(16))], lib).added.length === 1, 'the holder is part of what makes two tools the same');
const st = C.newStudy(); st.tools[0].holder = holder40(15);
ok(C.readStudy(JSON.parse(JSON.stringify(st))).tools[0].holder.stickout === 15, 'a part study keeps the holder');
const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ok(H.saveHolder(holder40(15), storage) && H.saveHolder(holder40(22), storage) && H.savedHolders(storage).length === 1 && H.savedHolders(storage)[0].stickout === 22, 'a saved holder is replaced by its name');
ok(H.namedHolders([tool(holder40(15))], storage)[0].stickout === 15, "the part's holder comes before the saved one");

console.log('== discs');
const dc = H.holderDiscs(tool(holder40(30, { segments: [{ d0: 10, d1: 20, h: 10 }, { d0: 16, d1: 16, h: 5 }, { d0: 30, d1: 30, h: 5 }] })));
ok(dc.shank.length === 1 && dc.shank[0].h === 20 && dc.shank[0].r === 3, 'the shank runs from the flute length at the cutting radius');
ok(dc.holder[0].h === 30 && Math.abs(dc.holder[dc.holder.length - 1].r - 15) < 1e-9 && dc.holder[dc.holder.length - 1].h === 45, 'the widest disc is where its segment starts');
ok(dc.holder.every((d, i) => !i || d.r > dc.holder[i - 1].r), 'radius only grows upward (a narrower piece above adds nothing)');
ok(H.holderDiscs(tool(holder40(15))).shank.length === 0, 'no shank when the stickout is inside the flute length');

console.log('== highest point of a triangle within a radius, against brute force');
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
let worst = 0;
for (let k = 0; k < 300; k++) {
  const v = Array.from({ length: 9 }, () => rnd() * 20 - 10), px = rnd() * 20 - 10, py = rnd() * 20 - 10, r = 0.5 + rnd() * 8;
  const got = H.triTopInDisc(...v, px, py, r);
  let brute = -Infinity;
  for (let i = 0; i <= 300; i++) for (let j = 0; i + j <= 300; j++) {
    const a = i / 300, b = j / 300, c = 1 - a - b;
    const x = a * v[0] + b * v[3] + c * v[6], y = a * v[1] + b * v[4] + c * v[7];
    if ((x - px) ** 2 + (y - py) ** 2 <= r * r) brute = Math.max(brute, a * v[2] + b * v[5] + c * v[8]);
  }
  if (brute > -Infinity) { ok(got >= brute - 1e-9, `never below a sampled point (${k}: ${got} < ${brute})`); worst = Math.max(worst, got - brute); }
}
ok(worst < 1.5, 'and close to the sampled highest (' + worst.toFixed(3) + ')');

console.log('== a 40 mm deep narrow pocket');
const block = modelOf(pocketBlock());
const down = [line([30, 30, 60], [30, 30, 10], 'rapid'), line([30, 30, 10], [33, 30, 10]), line([33, 30, 10], [33, 33, 10]), line([33, 33, 10], [33, 33, 60], 'rapid')];
const r15 = run(tool(holder40(15)), block, down);
ok(r15.status === 'hit' && r15.against === 'part', 'a 15 mm stickout hits the part');
near(r15.depth, 40, 1e-6, 'the depth at the worst point');
near(r15.clears, 40, 0.1, 'the shortest stickout that clears');
ok(r15.red.length > 0 && r15.red.length % 6 === 0 && r15.hits.length > 0, 'the hit part of the moves is marked');
ok(r15.hits.length === 3 && r15.hits.every((b) => b[2] === 10), 'only moves that end in a hit mark the holder red (not the retract to clear air): ' + JSON.stringify(r15.hits));
const r40 = run(tool(holder40(r15.clears)), block, down);
ok(r40.status === 'clear', 'with that stickout nothing hits, although the cutter touches two walls: ' + r40.status);
ok(run(tool(holder40(r15.clears - 0.2)), block, down).status === 'hit', 'just under it still hits');
const into = run(tool(holder40(50)), block, [line([30, 30, 10], [34, 30, 10])]);
ok(into.status === 'shank' && into.shank.depth > 39, 'moving 1 mm into the wall below the flute length: the shank is reported (' + into.status + ')');
ok(H.holderWarnings(r15).length === 1 && /40/.test(H.holderWarnings(r15)[0]), 'the warning names the depth: ' + H.holderWarnings(r15)[0]);
const long = run(tool(holder40(15)), block, [line([0, -40, 60], [6000, -40, 60])], null, 500);
ok(long.capped > 1 && long.samples <= 502 && H.holderWarnings(long).length === 1, 'a long path is capped and says so');

console.log('== the stock left');
const stockModel = { ...block, stock: { kind: 'box', min: [-5, -5, 0], max: [65, 65, 52] }, heightAt: () => -Infinity };
const sim = new CS.Sim(stockModel, { cell: 0.5 });
const flatSeg = [line([-30, 30, 51], [-16, 30, 51])];
const rs = run(tool(holder40(0.5, { segments: [{ d0: 20, d1: 20, h: 5 }] }), { fluteLen: 1 }), modelOf(meshOf([rectUp(0, 0, 1, 1, 0)])), flatSeg, sim);
ok(rs.status === 'clear', 'a holder beside the stock is clear: ' + rs.status);
const rs2 = run(tool(holder40(0.5, { segments: [{ d0: 20, d1: 20, h: 5 }] }), { fluteLen: 1 }), modelOf(meshOf([rectUp(0, 0, 1, 1, 0)])), [line([-30, 30, 51], [-10, 30, 51])], sim);
ok(rs2.status === 'hit' && rs2.against === 'stock', 'reaching over uncut stock, it hits the stock: ' + rs2.status + ' ' + rs2.against);
near(rs2.clears, 1, 0.1, 'and 1 mm of stickout clears it');

console.log('== an overhang');
const over = modelOf(meshOf([rectUp(0, 0, 60, 60, 0), rectDown(20, 20, 40, 40, 30), rectUp(20, 20, 40, 40, 32)]));
const u = run(tool(holder40(50)), over, [line([30, 30, 5], [31, 30, 5])]);
ok(u.undercut && u.status !== 'clear', 'under an overhang is never reported clear: ' + u.status);

console.log('== through the program: facing, a tool without a holder, a tilted tool');
const regen = { mesh: pocketBlock(), faces: [], edges: [], stats: { bbox: { min: [0, 0, 0], max: [60, 60, 50] } } };
const program = (holder, orient = null) => {
  const s = C.newStudy(); s.setup.axis = '+z';
  if (holder) s.tools.find((x) => x.id === 'fm50').holder = holder;
  s.ops = [C.newOp('face', { id: 'f', tool: 'fm50', ...(orient ? { orient } : {}) })];
  const model = C.machineModel(regen, s.setup);
  return CP.generateProgram(s, regen, { model, sim: new CS.Sim(model, { cell: 0.5 }), simFor: (m) => new CS.Sim(m, { cell: 0.5 }) }).paths[0];
};
const face = program({ name: 'shell', stickout: 30, shankD: 22, segments: [{ d0: 60, d1: 60, h: 40 }] });
ok(face.holder.status === 'clear' && face.warnings.length === 0, 'shallow facing gives no warning: ' + face.holder.status + ' ' + face.warnings.join(' / '));
ok(program(null).holder.status === 'none', 'a tool without a holder says it was not checked');
const tilt = program({ name: 'x', stickout: 30, shankD: null, segments: [{ d0: 60, d1: 60, h: 40 }] }, { tilt: 30, turn: 0 });
ok(tilt.holder.status === 'unchecked' && tilt.warnings.some((w) => /not checked/i.test(w)), 'a tilted tool is reported as not checked: ' + tilt.holder.status);

console.log('== a holder profile from a part');
function turned(rings, seg = 64) {
  const quads = [];
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < seg; k++) {
    const a = (2 * Math.PI * k) / seg, b = (2 * Math.PI * (k + 1)) / seg;
    const p = ([r, z], t) => [5 + r * Math.cos(t), -3 + r * Math.sin(t), z];
    quads.push([p(rings[i], a), p(rings[i], b), p(rings[i + 1], b), p(rings[i + 1], a)]);
  }
  return meshOf(quads);
}
const shaft = turned([[0, 0], [10, 0], [10, 20], [6, 20], [6, 35], [3, 40], [0, 40]]);
const prof = H.profileFromMesh(shaft, 5, -3);
ok(prof.length === 3, 'three segments: ' + JSON.stringify(prof));
const want = [[20, 20, 20], [12, 12, 15], [12, 6, 5]];
want.forEach(([d0, d1, h], i) => { near(prof[i]?.d0, d0, 2e-3, 'd0 ' + i); near(prof[i]?.d1, d1, 2e-3, 'd1 ' + i); near(prof[i]?.h, h, 1e-3, 'h ' + i); });
const flipped = H.flipSegments(prof);
ok(flipped[0].d0 === prof[2].d1 && flipped[2].d1 === prof[0].d0, 'flip turns it end for end');
const many = turned(Array.from({ length: 41 }, (_, i) => [10 + 6 * Math.sin(i / 3), i]), 32);
const fit = H.profileFromMesh(many, 5, -3);
ok(fit.length <= 8, 'a wavy part is fitted with at most 8: ' + fit.length);
let under = 0, z = 0;
for (const s of fit) { for (let i = 0; i <= 20; i++) { const u2 = i / 20, zz = z + s.h * u2; if (zz > z + 1e-6 && zz < z + s.h - 1e-6) { const k = Math.floor(zz), r0 = 10 + 6 * Math.sin(k / 3), r1 = 10 + 6 * Math.sin((k + 1) / 3); under = Math.max(under, r0 + (r1 - r0) * (zz - k) - (s.d0 + (s.d1 - s.d0) * u2) / 2); } } z += s.h; }
ok(under < 2e-3, 'and is never smaller than the part (short by ' + under.toFixed(5) + ')');

console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
