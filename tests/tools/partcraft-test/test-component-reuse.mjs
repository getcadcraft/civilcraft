#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** 0.16 MW.934: identical component instances are built once. The key, the reuse counts, and the same solid with reuse off.
 *    node tools/partcraft-test/test-component-reuse.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/partcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(DEV, f)).href);

const Module = (await import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default;
const M = await Module();
M.setup?.();
const K = await imp('kernel.js'), S = await imp('script.js'), C = await imp('script-components-cache.js'), SC = await imp('script-components.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

const COMP = (extra = '') => `component Peg(height = 10 in 2..80, bore = 3)
sketch Ring
  on top
  point c 0, 0
  circle outer c 4
  circle inner c bore / 2
extrude Body
  sketch Ring
  depth = height
sketch Eye
  on top
  point d 0, 0
  circle hole d bore / 3
extrude Plug
  sketch Eye
  depth = height${extra} / 2
end
`;
/** n uses on a grid, heights cycling through `hs`; some turned. */
const script = (n, hs, extra = '') => 'pcscript 1\n' + COMP(extra) + Array.from({ length: n }, (_, i) =>
  `use Peg(height = ${hs[i % hs.length]}) at (${(i % 20) * 12}, 0, ${Math.floor(i / 20) * 12})${i % 7 === 3 ? ' turned (0, 90, 0)' : ''}`).join('\n') + '\n';
const make = (text) => S.scriptToPart(text).part;
const run = (part, opts = {}) => { const t0 = performance.now(); const r = K.regenerate(part, M, { checkpoints: false, ...opts }); return { r, ms: performance.now() - t0 }; };
const bad = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message || x.status);

// ---- the key
const part0 = make(script(3, [8, 12, 16]));
const defs = SC.defsOf(part0, S.componentIo.lex), def = defs.get('Peg');
const key = C.componentKey(def, { height: 8, bore: 3 }, defs);
ok(key === C.componentKey(def, { bore: 3, height: 8 }, defs), 'the key does not depend on the order the values are written in');
ok(key !== C.componentKey(def, { height: 9, bore: 3 }, defs), 'another input value, another key');
ok(key !== C.componentKey(def, { height: 8, bore: 3 }, defs, { kernel: 'other' }), 'another kernel, another key');
const d2 = SC.defsOf(make(script(1, [8], ' * 1')), S.componentIo.lex);
ok(key !== C.componentKey(d2.get('Peg'), { height: 8, bore: 3 }, d2), 'a changed definition line, another key');
const nest = (inner) => SC.defsOf(make('pcscript 1\n' + COMP(inner) + 'component Two(height = 8)\nuse Peg(height = height)\nend\nuse Two()\n'), S.componentIo.lex);
const n1 = nest(''), n2 = nest(' * 1');
ok(C.componentKey(n1.get('Two'), { height: 8 }, n1) !== C.componentKey(n2.get('Two'), { height: 8 }, n2), 'a change in a component it uses changes the key');

const pick = (list) => SC.defsOf(make(`pcscript 1\ncomponent Pin(style = round in ${list})\nsketch S\n  on top\n  point c 0, 0\n  circle o c 2\nextrude E\n  sketch S\n  depth = 3 + style\nend\nuse Pin()\n`), S.componentIo.lex);
const p1 = pick('round|square'), p2 = pick('round|flat');
ok(C.componentKey(p1.get('Pin'), { style: 'round' }, p1) !== C.componentKey(p1.get('Pin'), { style: 'square' }, p1) && C.componentKey(p1.get('Pin'), { style: 'round' }, p1) !== C.componentKey(p2.get('Pin'), { style: 'round' }, p2), 'a choice input: the picked word and the list of choices are in the key');

// ---- reuse: 200 uses, 3 input sets
C.clearComponentCache();
const three = make(script(3, [8, 12, 16]));
const t3 = run(three);
C.clearComponentCache();
const big = make(script(200, [8, 12, 16]));
const first = run(big);
ok(!bad(first.r).length, 'every step builds ' + bad(first.r).slice(0, 3).join('; '));
const c = first.r.components;
ok(c.built === 3 && c.reused === 197 && c.stepwise === 0, `first build: ${c.built} built, ${c.reused} reused, ${c.stepwise} step by step`);
const again = run(big);
ok(again.r.components.built === 0 && again.r.components.reused === 200, 'the next build places all 200 from the cache');
C.setComponentReuse(false);
const off = run(big);
ok(off.r.components.on === false && off.r.components.reused === 0, 'reuse off: nothing is reused');
C.setComponentReuse(true);
ok(near(first.r.stats.volume, off.r.stats.volume), `volume the same with reuse off: ${first.r.stats.volume.toFixed(4)} / ${off.r.stats.volume.toFixed(4)}`);
ok(first.r.stats.faces === off.r.stats.faces && first.r.stats.edges === off.r.stats.edges && first.r.stats.bodies === off.r.stats.bodies, `faces, edges, bodies the same: ${first.r.stats.faces}/${off.r.stats.faces}, ${first.r.stats.edges}/${off.r.stats.edges}, ${first.r.stats.bodies}/${off.r.stats.bodies}`);
const names = (r) => r.faces.map((f) => f.name).sort().join('|');
ok(names(first.r) === names(off.r), 'each instance keeps its own face names');
ok([...first.r.candidates.keys()].sort().join() === [...off.r.candidates.keys()].sort().join() && [...first.r.frames.keys()].sort().join() === [...off.r.frames.keys()].sort().join(), 'sketch frames and faces to sketch on for every instance');
console.log(`  time: 3 alone ${t3.ms.toFixed(0)} ms; 200 with reuse ${first.ms.toFixed(0)} ms (again ${again.ms.toFixed(0)} ms); 200 without ${off.ms.toFixed(0)} ms`);

// ---- one instance's input, one build
C.clearComponentCache();
run(big);
const fo = SC.instanceFolders(big)[100];
S.setComponentInstance(big, fo.id, { args: { height: '30' } });
const one = run(big);
ok(one.r.components.built === 1 && one.r.components.reused === 199, `one instance changed: ${one.r.components.built} built, ${one.r.components.reused} reused`);
// ---- one definition line: everything is built again
const changed = make(script(200, [8, 12, 16], ' * 1.5'));
const all = run(changed);
ok(all.r.components.built === 3 && all.r.components.reused === 197, `a definition line changed: ${all.r.components.built} built, ${all.r.components.reused} reused`);
// ---- with checkpoints (as the app builds)
K.clearCheckpoints(); C.clearComponentCache();
const cp1 = run(big, { checkpoints: true });
S.setComponentInstance(big, fo.id, { args: { height: '31' } });
const cp2 = run(big, { checkpoints: true });
C.setComponentReuse(false); const cp3 = run(big); C.setComponentReuse(true);
ok(cp2.r.components.built === 1 && near(cp2.r.stats.volume, cp3.r.stats.volume) && cp2.r.stats.faces === cp3.r.stats.faces, `after a kept state: ${cp2.r.components.built} built, the same solid`);
K.clearCheckpoints();

// ---- a component whose hole would reach the part under it is built step by step
const drill = `pcscript 1
sketch Plate
  on top
  point a -20, -20
  point b 20, -20
  point cc 20, 20
  point d -20, 20
  line l1 a b
  line l2 b cc
  line l3 cc d
  line l4 d a
extrude Base
  sketch Plate
  depth = 5
component Boss(r = 6)
sketch S
  on top
  point c 0, 0
  circle o c r
extrude E
  sketch S
  depth = 12
sketch H
  on top
  point h 0, 0
  circle q h 2
extrude Cut
  sketch H
  op cut
  end through
end
use Boss()
`;
let dp;
dp = make(drill);
{
  C.clearComponentCache();
  const a = run(dp);
  C.setComponentReuse(false); const b = run(dp); C.setComponentReuse(true);
  ok(a.r.components.stepwise === 1 && near(a.r.stats.volume, b.r.stats.volume) && a.r.stats.faces === b.r.stats.faces, `a cut that reaches earlier material is built step by step: same solid (${a.r.components.stepwise} step by step)`);
}
// ---- 0.16 MW.1070: a component used inside other components is built once too, at every depth
const nestedScript = (len='8') => `pcscript 1
component Bolt(d = 4, len = 8)
sketch Ring
  on top
  point c 0, 0
  circle o c d / 2
extrude Shaft
  sketch Ring
  depth = len
end
component Bracket(w = 30)
sketch Plate
  on top
  point a 0, 0
  point b w, 0
  point cc w, w
  point dd 0, w
  line l1 a b
  line l2 b cc
  line l3 cc dd
  line l4 dd a
extrude Base
  sketch Plate
  depth = 3
use Bolt(len = ${len}) at (4, 4, 3)
use Bolt(len = ${len}) at (w - 4, 4, 3)
use Bolt(len = ${len}) at (4, w - 4, 3)
use Bolt(len = ${len}) at (w - 4, w - 4, 3)
end
component Rail(n = 6)
sketch Bar
  on top
  point a 0, 0
  point b 80, 0
  point cc 80, 8
  point dd 0, 8
  line l1 a b
  line l2 b cc
  line l3 cc dd
  line l4 dd a
extrude Base
  sketch Bar
  depth = 2
use Bolt() at (4, 4, 2)
use Bolt() at (16, 4, 2)
use Bolt() at (28, 4, 2)
use Bolt() at (40, 4, 2)
use Bolt() at (52, 4, 2)
use Bolt() at (64, 4, 2)
end
` + Array.from({length:10},(_,i)=>`use Bracket() at (${i*40}, 0, 0)`).join('\n')+'\n'+Array.from({length:5},(_,i)=>`use Rail() at (${i*100}, 100, 0)`).join('\n')+'\n';

{
  const off = (t) => { C.setComponentReuse(false); const r = run(make(t)).r; C.setComponentReuse(true); return r; };
  C.clearComponentCache();
  const t0 = nestedScript();
  const a = run(make(t0)).r;
  const c1 = a.components;
  const again = run(make(t0)).r.components;
  const b = off(t0);
  ok(c1.built === 3 && c1.reused === 22 && c1.stepwise === 0 && c1.nested.built === 1 && c1.nested.reused === 9, `bolt, bracket, rail built once each: ${c1.built} built, ${c1.reused} reused (${JSON.stringify(c1.nested)})`);
  ok(near(a.stats.volume, b.stats.volume) && a.stats.bodies === b.stats.bodies && JSON.stringify(a.stats.bbox || a.stats.box || null) === JSON.stringify(b.stats.bbox || b.stats.box || null), `same part with reuse off: ${a.stats.volume.toFixed(4)} / ${b.stats.volume.toFixed(4)}, ${a.stats.bodies} bodies`);
  ok(names(a) === names(b), 'face names of every nested copy match the build without reuse');
  ok(again.built === 0 && again.reused === 15 && again.total === 15, `the next build places all from the cache (${again.reused} of ${again.total})`);
  // two brackets passing different bolt lengths: two bolts
  C.clearComponentCache();
  const diffLen = 'pcscript 1\n' + nestedScript().split('component Rail')[0].replace('pcscript 1\n', '').replace('component Bracket(w = 30)', 'component Bracket(w = 30, bl = 8)').replace(/use Bolt\(len = 8\)/g, 'use Bolt(len = bl)') + 'use Bracket() at (0, 0, 0)\nuse Bracket(bl = 14) at (60, 0, 0)\nuse Bracket(bl = 14) at (120, 0, 0)\n';
  const dl = make(diffLen);
  const d1 = run(dl).r;
  const dOff = off(diffLen);
  ok(d1.components.built === 4 && d1.components.nested.built === 2 && near(d1.stats.volume, dOff.stats.volume), `different bolt lengths: ${d1.components.built} built (${d1.components.nested.built} bolts), volume ${d1.stats.volume.toFixed(4)} / ${dOff.stats.volume.toFixed(4)}`);
  const same = make(diffLen.replace(/bl = 14/g, 'bl = 8'));
  C.clearComponentCache();
  ok(run(same).r.components.nested.built === 1, 'the same bolt length from two brackets: one bolt');
  // one input of bolt changes: each rebuilt once
  C.clearComponentCache();
  run(make(t0));
  const t1 = t0.replace('component Bolt(d = 4, len = 8)', 'component Bolt(d = 5, len = 8)');
  const ch = run(make(t1)).r, chOff = off(t1);
  ok(ch.components.built === 3 && ch.components.reused === 22 && near(ch.stats.volume, chOff.stats.volume) && ch.stats.volume !== a.stats.volume, `bolt input changed: ${ch.components.built} built, nothing stale`);
  // three levels: Pair uses Bolt, Rack uses Pair
  const three = nestedScript().replace('component Bracket(w = 30)', 'component Pair(w = 30)\nuse Bolt() at (0, 0, 0)\nuse Bolt() at (10, 0, 0)\nend\ncomponent Bracket(w = 30)\nuse Pair() at (0, 0, 3)').split('use Bracket()')[0] + 'use Bracket() at (0, 0, 0)\nuse Bracket() at (50, 0, 0)\nuse Rail() at (0, 60, 0)\n';
  C.clearComponentCache();
  const th = run(make(three)).r, thOff = off(three);
  ok(!bad(th).length && th.components.built === 4 && near(th.stats.volume, thOff.stats.volume) && th.stats.faces === thOff.stats.faces, `three levels deep: ${th.components.built} built (Bolt, Pair, Bracket, Rail), the same solid`);
  // the key holds the values a component passes on
  const dd = SC.defsOf(make(diffLen), S.componentIo.lex);
  ok(C.componentKey(dd.get('Bracket'), { w: 30, bl: 8 }, dd) !== C.componentKey(dd.get('Bracket'), { w: 30, bl: 14 }, dd), 'the key holds the values the inner use is given');
  // a nested cut that reaches outside the component: built in place, the same solid
  const cutIn = `pcscript 1
component Hole(r = 2)
sketch H
  on top
  point h 0, 0
  circle q h r
extrude Cut
  sketch H
  op cut
  end through
end
component Plate(w = 20)
sketch P
  on top
  point a -20, -20
  point b 20, -20
  point cc 20, 20
  point d -20, 20
  line l1 a b
  line l2 b cc
  line l3 cc d
  line l4 d a
extrude Base
  sketch P
  depth = 5
use Hole() at (0, 0, 5)
end
use Plate()
use Plate() at (0, 0, 0)
`;
  C.clearComponentCache();
  const ci = run(make(cutIn)).r, ciOff = off(cutIn);
  ok(near(ci.stats.volume, ciOff.stats.volume) && ci.stats.faces === ciOff.stats.faces, `a nested cut: same solid as with reuse off (${JSON.stringify(ci.components)})`);
  // the limits still hold
  C.clearComponentCache();
  run(make(t0));
  ok(C.componentCacheSize() <= C.CACHE_LIMITS.entries, `the cache stays within its limits (${C.componentCacheSize()} entries)`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
