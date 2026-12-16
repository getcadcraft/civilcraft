#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-scale-zones.mjs: protected zones at /lab/modelcraft: a 100 × 40 × 10 plate with a 6 mm hole, a box round the hole
 * marked as a zone in Entity info, Scale (grip and typed 2) and Scale by factors, the zone off, Save and open, one Undo,
 * a zone elsewhere, overlapping zones.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw815 --lab --timeout 1500 -- tools/modelcraft-test/browser-scale-zones.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/scale-zones');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|429/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const boot = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 120000 });
    await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  };
  await boot();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  await page.selectOption('[data-units]', 'mm');

  // the plate (a group) and the box round its hole (a group)
  const ids = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const mc = window.modelcraft;
    const prism = (def, x0, y0, x1, y1, h, hole) => {
      M.addPolygon(def, [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], [0, 0, 1]);
      const base = [...def.faces.keys()].at(-1);
      if (hole) {
        const pts = [];
        for (let i = 0; i < 24; i++) pts.push([hole[0] + hole[2] * Math.cos((i * Math.PI) / 12), hole[1] + hole[2] * Math.sin((i * Math.PI) / 12), 0]);
        M.addPolygon(def, pts, [0, 0, 1]);
        def.faces.delete([...def.faces].find(([id, f]) => id !== base && f.loops[0].length === 24)[0]);
      }
      M.pushPull(def, [...def.faces].find(([, f]) => f.loops[0].length === 4)[0], h);
    };
    const group = (label, args) => mc.model.change(label, (m) => { prism(m.root, ...args); return m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group'); });
    const plate = group('plate', [0, 0, 0.1, 0.04, 0.01, [0.085, 0.02, 0.003]]);
    const zone = group('zone', [0.078, 0.013, 0.092, 0.027, 0.01]);
    mc.host.changed();
    const hint = document.querySelector('[data-hint]'); if (hint) hint.hidden = true;
    return { plate, zone };
  });
  // the plate's size, and the hole (the points away from the long sides and ends), in mm
  const read = () => ev((ids) => {
    const m = window.modelcraft.model, i = m.root.insts.get(ids.plate), d = m.def(i.def);
    const P = [...d.verts.values()].map((p) => [0, 1, 2].map((k) => (i.m[k] * p[0] + i.m[4 + k] * p[1] + i.m[8 + k] * p[2] + i.m[12 + k]) * 1000));
    const span = (a, k) => Math.max(...a.map((p) => p[k])) - Math.min(...a.map((p) => p[k]));
    const h = P.filter((p) => p[1] > 10 && p[1] < 30);
    const r = (v) => Math.round(v * 1000) / 1000;
    return { len: r(span(P, 0)), hx: r(span(h, 0)), hy: r(span(h, 1)), at: r((Math.min(...h.map((p) => p[0])) + Math.max(...h.map((p) => p[0]))) / 2), zone: m.root.insts.get(ids.zone)?.zone === true };
  }, ids);
  const show = () => ev(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.25, -0.5, 0.83]); mc.host.changed(); });
  const select = async (list) => { await ev((l) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(l.map((id) => ({ t: 'i', id }))); window.modelcraft.host.changed(); }, list); await frame(); };
  const undo = async () => { await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame(); };
  const steps = () => ev(() => window.modelcraft.model.undoStack.length);

  console.log('== 1: the zone, marked in Entity info');
  await select([ids.zone]);
  const box = page.locator('#mc-zone:visible').first();
  if (!(await box.count())) { await ev(() => window.ccInput.run('view.info')); await frame(); }
  ok(await box.count() > 0, 'Entity info has a Protected zone box for the group');
  await box.check();
  await frame();
  ok((await read()).zone, 'ticked: the group is a protected zone');
  await show(); await shot('1-zone');

  console.log('== 2: the Scale tool, the grip on the far end, type 2');
  await select([ids.plate]);
  await show(); await frame();
  await ev(() => window.modelcraft.tools.set('scale'));
  await frame();
  const at = await ev(() => {
    const mc = window.modelcraft, s = mc.cam.project([0.1, 0.02, 0.005], mc.cam.viewProj()), r = mc.ui.over.getBoundingClientRect();
    return { x: r.left + s[0], y: r.top + s[1] };
  });
  const stage = () => ev(() => window.modelcraft.tools.tool.stage);
  const n0 = await steps();
  await page.mouse.move(at.x, at.y); await frame();
  await page.mouse.click(at.x, at.y); await frame();
  ok(await stage() === 3, 'the grip on the end face is picked up');
  await page.keyboard.type('2'); await page.keyboard.press('Enter'); await frame();
  let r = await read();
  ok(r.len === 200, 'the plate is 200 long', JSON.stringify(r));
  ok(r.hx === 6 && r.hy === 6, 'the hole is still 6 mm and round');
  ok(r.at === 170, 'and twice as far from the end that stayed');
  ok(await steps() === n0 + 1, 'one undo step');
  await show(); await shot('2-scaled');
  await undo();
  r = await read();
  ok(r.len === 100 && r.at === 85, 'one Undo takes the scale back', JSON.stringify(r));

  console.log('== 4: Save, reload, Open');
  await ev(() => window.modelcraft.tools.set('select'));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), ev(() => { window.ccInput.run('file.save'); })]);
  if (!dl) await shot('save-no-download');
  ok(!!dl, 'Save gives a file', dl?.suggestedFilename());
  const file = path.join(OUT, 'zone-plate.modelcraft');
  await dl.saveAs(file);
  await boot();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction((id) => window.modelcraft.model.root.insts.has(id), ids.plate, { timeout: 20000 }).catch(() => {});
  await frame();
  r = await read();
  ok(r.zone && r.len === 100, 'opened again: the zone is still a zone', JSON.stringify(r));
  await select([ids.zone]);
  if (!(await box.count())) { await ev(() => window.ccInput.run('view.info')); await frame(); }
  ok(await box.isChecked().catch(() => false), 'and Entity info shows it ticked');

  console.log('== Scale by factors (typed), 2 along red from the lowest corner');
  const byFactors = async () => {
    await select([ids.plate]);
    await ev(() => window.ccInput.run('modify.scale-by'));
    await page.waitForSelector('dialog[data-dialog="scale-by"][open]');
    await page.uncheck('[data-s-uniform]');
    await page.fill('[data-sf-x]', '2'); await page.fill('[data-sf-y]', '1'); await page.fill('[data-sf-z]', '1');
    await page.selectOption('[data-s-anchor]', 'min');
    await page.click('[data-s-apply]');
    await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="scale-by"]'));
    await frame();
  };
  await byFactors();
  r = await read();
  ok(r.len === 200 && r.hx === 6 && r.hy === 6 && r.at === 170, 'the same from the dialog', JSON.stringify(r));
  await undo();

  console.log('== 3: the zone switched off');
  await select([ids.zone]);
  await box.uncheck(); await frame();
  await byFactors();
  r = await read();
  ok(r.len === 200 && r.hx === 12 && r.hy === 6, 'the hole stretches, as before', JSON.stringify(r));
  await undo();
  await select([ids.zone]);
  await box.check(); await frame();

  console.log('== 5: a zone elsewhere; overlapping zones');
  const add = (dx) => ev(([ids, dx]) => { const m = window.modelcraft.model; return m.change('copy', (mm) => { const i = mm.root.insts.get(ids.zone), t = i.m.slice(); t[12] += dx; const id = mm.place(mm.root, i.def, t); mm.root.insts.get(id).zone = true; return id; }); }, [ids, dx]);
  await add(0.3);
  await byFactors();
  r = await read();
  ok(r.len === 200 && r.hx === 6 && r.at === 170, 'a zone the plate does not reach changes nothing', JSON.stringify(r));
  await undo();
  await undo();
  await add(0.005);
  const n1 = await steps(), before = JSON.stringify(await read());
  await byFactors();
  const words = await ev(() => document.body.innerText.match(/Not scaled: [^\n]*overlap[^\n]*/)?.[0]);
  ok(!!words && await steps() === n1 && JSON.stringify(await read()) === before, 'overlapping zones are refused in words, nothing changes', words);
  await shot('3-overlap');
  // the Scale tool says it too
  await select([ids.plate]);
  await show(); await frame();
  await ev(() => window.modelcraft.tools.set('scale')); await frame();
  await page.mouse.click(at.x, at.y); await frame();
  ok(await stage() === 3, 'the grip is picked up again');
  await page.keyboard.type('2'); await page.keyboard.press('Enter'); await frame();
  await shot('4-tool-refused');
  ok(await steps() === n1 && JSON.stringify(await read()) === before, 'the Scale tool refuses it as well');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (errors.length) { fail += errors.length; console.log('  FAIL console problems:\n    ' + errors.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
