#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-near.mjs — 0.16 MW.1196: PartCraft Find nearby at /lab/partcraft: five blocks A, B (50 mm), C (400 mm), E (touching), F (5 m) in an assembly;
 * select A, Find nearby 150 mm: E touching, B at 50 mm, the numbers the Clearance check's; hidden parts left out; the assistant tool assembly_near.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1196pc --lab --timeout 600 -- tools/partcraft-test/browser-near.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw1196pc'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const bctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await bctx.addCookies(labCookie());
await bctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const page = await bctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, name + '.png') }); };
const h = {
  async open() { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 120000 }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await page.evaluate(() => window.partcraft.built()); },
  async failed(err) { fail++; console.log('  FAIL ' + (err && err.stack ? err.stack : err)); await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {}); },
  async finish() { console.log('problems: ' + JSON.stringify(problems.slice(0, 5))); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); },
};
const D = '/assets/apps/partcraft/dev/';
const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw1196', { name: 'Helper', version: '1' });
  if (r.error) return { isError: true, text: r.error.message };
  return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent };
}, [name, args]);
const rows = () => pc(() => [...document.querySelectorAll('[data-asm-near] li[data-near-row]')].map((li) => ({ id: li.dataset.nearRow, text: li.textContent.trim(), d: Number(li.dataset.nearDistance), touching: li.dataset.nearTouching === '1' })));
try {
  await h.open();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const made = await pc(async (D) => {
    const A = await import(D + 'assembly.js'), P = await import(D + 'part.js'), S = await import(D + 'sketch.js'), V = await import(D + 'vec.js');
    const block = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [-20, -20], [20, 20]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 40 }); return part; };
    const asm = A.newAssembly('Near');
    const a = A.insertPart(asm, block('Block'));
    const mk = (nm, x) => { const i = A.insertPart(asm, null, { pid: a.part, place: V.translation([x, 0, 0]) }); i.name = nm; return i.id; };
    a.name = 'A';
    const ids = { A: a.id, B: mk('B', 90), C: mk('C', 440), E: mk('E', 40), F: mk('F', 5040) };
    return { json: A.toJSON(asm), ids };
  }, D);
  const ids = made.ids, a = { id: ids.A }, B = { id: ids.B }, C = { id: ids.C }, E = { id: ids.E }, F = { id: ids.F };
  const asm = { instances: Object.entries(ids).map(([name, id]) => ({ id, name })) };
  const load = async (name) => { await pc((t) => window.partcraft.openText(t, name), made.json); await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500); };
  await load('Near.partcraft-asm.json');
  const x0 = await pc(() => { const b = [...window.partcraft.asmBuilds.values()][0]; const xs = []; for (let k = 0; k < b.mesh.positions.length; k += 3) xs.push(b.mesh.positions[k]); return Math.max(...xs) - Math.min(...xs); });
  console.log('  block width in the assembly: ' + x0);

  console.log('== goal 6: select A, Find nearby 150 mm');
  const undo0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await pc(() => window.ccInput.run('asm.near'));
  await page.waitForSelector('[data-asm-near]');
  ok(true, 'the Assembly command opens the card (button data-cmd asm-near)');
  await pc(() => window.partcraft.asmNear.stop());
  const menu = await pc((id) => { const it = window.partcraft.asmNear.menuItem(id); it[2](); return it[0]; }, a.id);   // the right-click item of part A
  ok(menu === 'Find nearby…', 'the right-click item of a part: ' + menu);
  await page.waitForSelector('[data-asm-near]');
  ok(await pc((id) => document.querySelector('[data-asm-near] select[data-near-part]').value === id, a.id), 'the card opens on the selected part (A)');
  const find = async (v) => { await page.fill('[data-asm-near] input[data-near-dist]', String(v)); await page.click('[data-asm-near] [data-near-run]'); await page.waitForTimeout(400); };
  await find(150);
  let r = await rows();
  console.log('  rows: ' + JSON.stringify(r.map((x) => x.text)));
  const nm = (id) => asm.instances.find((i) => i.id === id)?.name;
  ok(r.map((x) => nm(x.id)).join() === 'E,B', '150 mm: E then B, not C and not F');
  ok(r[0]?.touching && /touching/.test(r[0].text) && r[1] && Math.abs(r[1].d - 50) < 1e-3 && /50 mm/.test(r[1].text), 'E touching, B at 50 mm: ' + r.map((x) => x.text).join(' | '));
  await shot('near-pc-150');
  await page.click('[data-asm-near] [data-near-pick="' + B.id + '"]');
  const marked = await pc(() => ({ pair: window.partcraft.asmPair, msg: document.querySelector('[data-status]')?.textContent }));
  ok(Array.isArray(marked.pair) && marked.pair.includes(a.id) && marked.pair.includes(B.id) && /50 mm apart/.test(marked.msg), 'a row selects the two parts and draws the line: ' + marked.msg);
  await shot('near-pc-row-B');
  await find(500);
  r = await rows();
  ok(r.map((x) => nm(x.id)).join() === 'E,B,C' && Math.abs(r[2].d - 400) < 1e-3, '500 mm adds C at 400 mm');
  console.log('== the same numbers as the Clearance check');
  const clr = await call('assembly_clearance', { gap: 500 });
  const pairs = clr.data.pairs.filter((p) => p.a.name === 'A' || p.b.name === 'A');
  ok(pairs.length === 2 && pairs.every((p) => { const o = p.a.name === 'A' ? p.b.name : p.a.name; const mine = r.find((x) => nm(x.id) === o); return mine && Math.abs(mine.d - p.distance) < 1e-3; }), 'B 50 and C 400 are the Clearance check\'s numbers: ' + JSON.stringify(pairs.map((p) => p.distance)));
  console.log('== hidden parts, a distance over the limit');
  await pc((id) => { const i = window.partcraft.asm.instances.find((x) => x.id === id); i.hidden = true; window.partcraft.renderAll?.(); }, B.id).catch(() => {});
  await find(150);
  r = await rows();
  const hiddenNow = await pc((id) => !!window.partcraft.asm.instances.find((x) => x.id === id).hidden, B.id);
  ok(hiddenNow && r.map((x) => nm(x.id)).join() === 'E', 'Only parts shown: B hidden, so it is left out: ' + r.map((x) => nm(x.id)).join());
  await pc(() => { document.querySelector('[data-asm-near] input[data-near-shown]').click(); });
  await find(150);
  r = await rows();
  ok(r.map((x) => nm(x.id)).join() === 'E,B', 'Only parts shown off: B is listed again');
  await pc((id) => { window.partcraft.asm.instances.find((x) => x.id === id).hidden = false; }, B.id);
  await find(20000);
  const body = await pc(() => document.querySelector('[data-status]')?.textContent);
  ok(/at most 10,?000/.test(body) && (await rows()).length === 0, 'a distance over the limit says so in words: ' + body);
  await pc(() => document.querySelector('[data-asm-near] [data-near-close]').click());
  ok(await pc(() => !document.querySelector('[data-asm-near]')), 'Close removes the card');
  ok(await pc(() => window.partcraft.asmHist.undoStack.length) === undo0, 'no undo step was made');

  console.log('== goal 7: the assistant tool');
  const list = await pc(async () => (await window.partcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'mw1196', { name: 'Helper', version: '1' })).result.tools.map((t) => ({ n: t.name, ro: t.annotations?.readOnlyHint })));
  ok(list.some((t) => t.n === 'assembly_near' && t.ro === true), 'assembly_near is listed, read-only');
  const t1 = await call('assembly_near', { part: 'A', distance: 150 });
  ok(!t1.isError && t1.data.near.map((x) => x.name).join() === 'E,B' && t1.data.near[0].touching && Math.abs(t1.data.near[1].distance - 50) < 1e-3, 'assembly_near part A 150: E touching, B 50: ' + t1.text.slice(0, 300));
  const t2 = await call('assembly_near', { part: 'A', distance: 20000 });
  ok(t2.isError && /10000/.test(t2.text), 'over the limit: an error in words: ' + t2.text.slice(0, 120));
  ok(await pc(() => window.partcraft.asmHist.undoStack.length) === undo0, 'the tool left no undo step');
} catch (e) { console.log('  FAIL error: ' + e.message); await h.failed(e); }
await h.finish();
