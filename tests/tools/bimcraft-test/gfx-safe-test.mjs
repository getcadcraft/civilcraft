/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gfx-safe-test.mjs: BimCraft safe graphics (MW.1058), DOM-free, run by
 *   node bin/test-bimcraft.mjs --gfx-safe
 * gfx-safe.js (the address forms, stored values read as untrusted, the context attributes, the lost-surface count), the live
 * view's forced pick (rt copy = canonical, nothing read by shared files), and the words.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function gfxSafeMode({ APP }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' :: ' + detail : '')); };
  const G = await import(path.join(APP, 'gfx-safe.js'));
  const r = (search, stored = null) => G.readSwitch({ search, stored });
  console.log('== MW.1058 the switch');
  ok(r('?safe-graphics').on && r('?safe-graphics').source === 'address', 'bare word in the address: on');
  ok(r('?a=1&safe-graphics=1').on, '=1: on');
  ok(!r('?safe-graphics=0', '1').on && r('?safe-graphics=0', '1').forcedOff, '=0 forces it off for this load even with the stored value on');
  ok(r('', '1').on && r('', '1').source === 'stored', 'stored 1: on');
  ok(!r('').on && !r('', null).on && !r('?x=1', '0').on, 'nothing: off');
  const junk = [true, 1, 'true', 'yes', '01', ' 1', '1 ', '"1"', '{}', [], {}, 'on', 0, undefined, '\u0000'];
  ok(junk.every((v) => !r('', v).on), 'a damaged or odd stored value: off, no throw');
  ok(['?safe-graphics=2', '?safe-graphics=yes', '?safe-graphics=true', '?safe-graphics=%00', '?safe-graphic', '?x-safe-graphics'].every((s) => !r(s).on), 'a wrong word in the address: off');
  ok(!r(null).on && !r(undefined).on && !r({}).on && !r(12).on, 'a non-text address: off');
  console.log('== MW.1058 the context attributes');
  const base = { antialias: true, preserveDrawingBuffer: true, stencil: true, failIfMajorPerformanceCaveat: true, canvas: 'c' };
  const sp = G.safeParams(base);
  ok(sp.antialias === false && sp.powerPreference === 'default', 'antialias off, power preference default');
  ok(sp.stencil === true && sp.preserveDrawingBuffer === true && sp.canvas === 'c', 'stencil and preserveDrawingBuffer stay (cut faces and pictures need them)');
  ok(!('failIfMajorPerformanceCaveat' in sp) && !('failIfMajorPerformanceCaveat' in G.safeParams({})), 'never failIfMajorPerformanceCaveat: a software view still starts');
  ok(base.antialias === true && base.failIfMajorPerformanceCaveat === true, 'the argument is not changed');
  ok(JSON.stringify(G.safeParams(null)) === JSON.stringify({ antialias: false, powerPreference: 'default' }), 'no argument: just the two');
  ok(G.PIXEL_RATIO === 1, 'pixel ratio 1');
  console.log('== MW.1058 storage');
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const st = mem();
  ok(G.storeSwitch(st, true) && st.m.get('bimcraft.safeGraphics') === '1' && G.readStored(st) === '1', 'ticking stores 1 under bimcraft.safeGraphics');
  ok(G.storeSwitch(st, false) && !st.m.has('bimcraft.safeGraphics'), 'unticking removes it');
  ok(G.storeSwitch(null, true) === false && G.storeSwitch({ setItem() { throw new Error('private'); } }, true) === false && G.readStored({ getItem() { throw new Error('x'); } }) === null, 'a browser that refuses storage: false / null, no throw');
  ok(G.withoutWord('https://x.test/lab/bimcraft?open=a&safe-graphics=0#h') === 'https://x.test/lab/bimcraft?open=a#h' && G.withoutWord('https://x.test/p?safe-graphics') === 'https://x.test/p', 'the reload address drops the word, keeps the rest');
  ok(G.safe().on === false && G.contextParams(base) === base, 'in Node (no address): off, the attributes pass through untouched');
  console.log('== MW.1058 lost surfaces');
  ok(G.lostCount() === 0 && G.noteLoss() === 1 && G.noteLoss() === 2 && G.lostCount() === 2, 'counted: one is not two');
  console.log('== MW.1058 shared files and the live view');
  const rd = (p) => fs.readFileSync(path.join(APP, p), 'utf8');
  ok(rd('rt/rt-view.js') === fs.readFileSync(path.join(APP, '../../modelcraft/dev/rt/rt-view.js'), 'utf8'), 'rt/rt-view.js is the byte copy of the canonical file');
  ok(/adapter\.safeGraphics === true/.test(rd('rt/rt-view.js')) && /safe \? 'webgl2'/.test(rd('rt/rt-view.js')), 'the live view takes safe as an adapter flag and picks WebGL 2');
  ok(/adapter\.safeGraphics = safeGfx\(\)\.on/.test(rd("render-export-ui.js")), "BimCraft passes the flag");
  const shared = ['rt/rt-view.js', 'rt/rt-backend.js', 'rt/rt-renderer.js', 'rt/rt-xr.js', 'compute/probe.js', 'm3d/view3d.js'];
  ok(shared.every((f) => !/bimcraft\.safeGraphics|gfx-safe/.test(rd(f))), 'no shared file reads BimCraft\'s key or imports its module');
  ok(!/safeGraphics|safe-graphics/.test(fs.readFileSync(path.join(APP, '../../modelcraft/dev/rt/rt-bim.js'), 'utf8') || ''), 'ModelCraft passes nothing');
  console.log('== MW.1058 words');
  const en = JSON.parse(rd('lang/en.json'));
  const keys = Object.keys(en).filter((k) => k.startsWith('safegfx.'));
  ok(keys.length >= 13 && keys.every((k) => en['@context'] && en['@context'][k]), 'every safegfx.* key has its @context note', String(keys.length));
  for (const k of ['safegfx.start', 'safegfx.set.reload', 'safegfx.off']) ok(!!en[k], 'key ' + k);
  ok(en['safegfx.start'] === 'Start again with safe graphics' && en['safegfx.set.reload'] === 'Takes effect when the page is loaded again.', 'the sentences the brief names');
  ok(/safe graphics/.test(en['safegfx.set.keys']) && /black view/.test(en['safegfx.set.keys']) && /flicker/.test(en['safegfx.set.keys']) && /graphics card/.test(en['safegfx.set.keys']), 'settings search keywords');
  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
