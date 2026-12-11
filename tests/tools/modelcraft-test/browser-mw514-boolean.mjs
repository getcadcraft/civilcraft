#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw514-boolean.mjs — Boolean in the modifier stack of a group (MW.514), in a real page at /lab/modelcraft, 1280 x 800.
 * Two 2 m boxes overlapping by 1 m3: Block [0,2]^3 and Cutter [1,3]^3. Hand-worked: difference 7 m3, union 15, intersection 1;
 * the cutter moved 0.5 m back overlaps 1.5 m3 (difference 6.5); the source pushed up 1 m: 12 - 2 = 10.
 *   tools/gpu-remote/run.sh --session mw514-bool --lab -- tools/modelcraft-test/browser-mw514-boolean.mjs
 *   node tools/modelcraft-test/browser-mw514-boolean.mjs [--out <dir>]        (on the VPS under nice, SwiftShader)
 * Fails on any console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw514-boolean')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  await page.addStyleTag({ content: '[class^="mc-guide"] { display: none !important; }' });
  try { console.log('  machine: ' + await machine(page)); } catch { /* optional */ }
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const mod = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
  });
  await mod();
  /** Boxes made in the page; → ids. */
  const ids = await page.evaluate(() => {
    const M = window.__M, mc = window.modelcraft, m = mc.model;
    const make = (o, size, name) => {
      m.change('box', (mm) => { M.addPolygon(mm.root, [[o, o, o], [o + size, o, o], [o + size, o + size, o], [o, o + size, o]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), size); });
      return m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })), 'component', name));
    };
    const bi = make(1, 2, 'Cutter'), ai = make(0, 2, 'Block');
    mc.host.changed(); mc.host.setSel([{ t: 'i', id: ai }]);
    return { ai, bi, a: m.root.insts.get(ai).def, b: m.root.insts.get(bi).def };
  });
  await wait();
  const st = (ids2 = ids) => page.evaluate((ids) => {
    const M = window.__M, mc = window.modelcraft, m = mc.model, d = m.def(m.root.insts.get(ids.ai).def), s = M.solidInfo(d);
    const grp = (mc.view?.defGroups?.get(ids.b) || [])[0];
    return { stacked: M.isStacked(d), ops: d.mods?.ops || [], insts: d.insts.size, faces: d.faces.size, vol: s.volume, closed: s.closed, cutter: m.cutterDefs().has(ids.b), cutterMeshes: grp ? grp.children.filter((c) => c.isMesh).length : -1, cutterLines: grp ? grp.children.filter((c) => c.isLineSegments).length : -1, path: mc.host.path.length, note: d.boolNote || '', open: !!d.open };
  }, ids2);
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const s = await st(); if (fn(s)) return s; if (Date.now() - t0 > ms) return s; await page.waitForTimeout(150); } };
  const said = () => page.evaluate(() => document.body.innerText);
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };
  const redo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await wait(); };

  // 1. add Boolean, pick the cutter
  const types = await page.$$eval('[data-mod-add] option', (o) => o.map((x) => x.textContent));
  ok(types.includes('Boolean'), '1. Add a modifier offers Boolean: ' + types.join(', '));
  await page.selectOption('[data-mod-add]', 'boolean'); await wait();
  let s = await st();
  ok(s.stacked && s.ops[0].type === 'boolean' && s.faces === 0 && s.insts === 1, '1. Boolean added, no cutter yet: nothing changes');
  const labels = await page.$$eval('.mc-mod-props label', (l) => l.map((x) => x.textContent));
  ok(labels.length >= 2, '1. its fields: ' + labels.join(', '));
  ok((await said()).includes('closed solids'), '1. the panel says both must be closed solids');
  await page.selectOption('#mc-mod-0-target', ids.b);
  s = await until((x) => x.faces > 0);
  ok(s.faces > 0 && s.insts === 0 && s.closed && near(s.vol, 7), `1. Block minus Cutter: 7 m3, closed, computed faces, no placements (got ${s.vol})`);
  await wait(600);
  s = await st();
  ok(s.cutter && s.cutterMeshes === 0 && s.cutterLines >= 1, `1. the cutter is an outline: ${s.cutterMeshes} solid meshes, ${s.cutterLines} line sets`);
  await page.click('button:has-text("Extents")'); await wait(600);
  await page.screenshot({ path: path.join(OUT, '01-difference.png') });
  // 2. the cutter moves: the result follows
  await page.evaluate((ids) => { const m = window.modelcraft.model; m.change('move', (mm) => { const i = mm.root.insts.get(ids.bi); i.m = i.m.slice(); i.m[12] -= 0.5; }); window.modelcraft.host.changed(); }, ids);
  s = await until((x) => near(x.vol, 6.5));
  ok(near(s.vol, 6.5), `2. cutter moved 0.5 m: 8 - 1.5 = 6.5 m3 (got ${s.vol})`);
  await page.screenshot({ path: path.join(OUT, '02-cutter-moved.png') });
  await undo(); s = await st();
  ok(near(s.vol, 7), '2. one undo: the cutter and the result are back (7 m3)');
  await redo(); s = await st();
  ok(near(s.vol, 6.5), '2. redo: 6.5 m3');
  await undo();
  // 3. union and intersection
  for (const [op, want] of [['union', 15], ['intersect', 1], ['difference', 7]]) {
    await page.selectOption('#mc-mod-0-op', op);
    s = await until((x) => near(x.vol, want));
    ok(near(s.vol, want) && s.closed, `3. ${op}: ${want} m3 (got ${s.vol}), closed`);
    if (!near(s.vol, want)) console.log('       diag: note=' + JSON.stringify(s.note) + ' ops=' + JSON.stringify(s.ops) + ' said=' + (await said()).replace(/\s+/g, ' ').slice(-300));
  }
  // 4. an operand that is not a closed solid: said by name, nothing changes
  await page.evaluate(() => {
    const M = window.__M, mc = window.modelcraft, m = mc.model;
    m.change('box', (mm) => { M.addPolygon(mm.root, [[5, 5, 0], [6, 5, 0], [6, 6, 0], [5, 6, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); });
    const iid = m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })), 'component', 'Holey'));
    m.change('hole', (mm) => { const d = mm.def(mm.root.insts.get(iid).def); d.faces.delete([...d.faces.keys()][0]); });
    window.__holey = m.root.insts.get(iid).def;
    mc.host.changed(); mc.host.setSel([{ t: 'i', id: window.__ai }]);
  });
  await page.evaluate((ai) => window.modelcraft.host.setSel([{ t: 'i', id: ai }]), ids.ai); await wait();
  const holey = await page.evaluate(() => window.__holey);
  await page.selectOption('#mc-mod-0-target', holey); await wait(1200);
  const txt = await said();
  s = await st();
  ok(/Holey is not a solid/.test(txt), '4. the message names the open cutter');
  ok(s.ops[0].params.target === ids.b && near(s.vol, 7), '4. the stack still cuts with the first cutter (7 m3)');
  await page.screenshot({ path: path.join(OUT, '03-not-solid.png') });
  // 5. Edit source: the cut pauses, leaving brings it back on the edited source
  await page.evaluate((ai) => window.modelcraft.host.setSel([{ t: 'i', id: ai }]), ids.ai); await wait();
  await page.click('[data-mod-edit-source]'); await wait(600);
  s = await st();
  ok(s.open && s.insts === 1 && s.faces === 0 && s.path >= 2, `5. Edit source: the source is open (path ${s.path}), the cut is paused`);
  ok((await said()).includes('cut is paused'), '5. the panel or status says so');
  await page.evaluate((ids) => {
    const M = window.__M, m = window.modelcraft.model;
    m.change('taller', (mm) => { const d = mm.def(ids.a); const top = [...d.faces].find(([, f]) => Math.abs(M.faceNormal(d, f)[2] - 1) < 1e-6)[0]; M.pushPull(d, top, 1); });
    window.modelcraft.host.changed();
  }, ids);
  await page.evaluate(() => { const mc = window.modelcraft; while (mc.host.path.length) mc.host.closeContext(); });
  s = await until((x) => !x.open && x.faces > 0 && near(x.vol, 10));
  ok(!s.open && near(s.vol, 10) && s.closed, `5. left the source: the cut is back on the taller block: 12 - 2 = 10 m3 (got ${s.vol})`);
  await page.click('button:has-text("Extents")'); await wait(600);
  await page.screenshot({ path: path.join(OUT, '04-after-edit-source.png') });
  // 6. save and open again
  const again = await page.evaluate(async (ids) => {
    const M = window.__M, mc = window.modelcraft, json = JSON.parse(JSON.stringify(mc.model.toJSON()));
    const d = new M.Model(); d.load(json);
    const def = d.def(d.root.insts.get(ids.ai).def);
    return { stacked: M.isStacked(def), type: def.mods?.ops[0]?.type, vol: M.solidInfo(def).volume, insts: def.insts.size };
  }, ids);
  ok(again.stacked && again.type === 'boolean' && near(again.vol, 10) && again.insts === 0, '6. saved and opened again: Boolean stack, result 10 m3 as saved');
  // 7. Bake, undo
  await page.evaluate((ai) => window.modelcraft.host.setSel([{ t: 'i', id: ai }]), ids.ai); await wait();
  await page.click('[data-mod-bake]'); await wait();
  s = await st();
  ok(!s.stacked && near(s.vol, 10) && s.faces > 0 && !s.cutter, '7. Bake: plain geometry, 10 m3, the cutter is a solid again');
  await undo(); s = await st();
  ok(s.stacked && near(s.vol, 10) && s.cutter, '7. undo gives the Boolean stack back');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
