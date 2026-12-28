#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-move-catch.mjs — sides and centers that catch while dragging with Move, at /lab/modelcraft: two boxes on the ground,
 * one dragged beside the other: left side to left side, right side and center; centers; past the tolerance; Alt; the setting off.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/modelcraft-test/browser-move-catch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/move-catch');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|Failed to load resource/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  // A is 20 mm square and 10 high at the origin, B 34 mm square, away to the right and back
  const ids = await page.evaluate(() => {
    window.ccInput.setStyle('modelcraft');
    localStorage.removeItem('modelcraft.settings');
    const mc = window.modelcraft, m = mc.model;
    m.units = 'mm';
    return (async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const B = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/beginner\.js/.test(k))[1]);
      const out = m.change('test shapes', (mm) => [[20, 20, 0, 0], [34, 34, 90, 70]].map(([w, d, x, y]) => {
        const def = B.buildShape(mm, 'box', mm.uniqueName('Box'));
        const bb = mm.bbox(def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        const s = [w / 1000 / (bb.max[0] - bb.min[0]), d / 1000 / (bb.max[1] - bb.min[1]), 0.01 / (bb.max[2] - bb.min[2])];
        return mm.place(mm.root, def.id, [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, x / 1000 - bb.min[0] * s[0], y / 1000 - bb.min[1] * s[1], -bb.min[2] * s[2], 1]);
      }));
      mc.afterHistory();
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
      return out;
    })();
  });
  await page.evaluate(() => { window.ccInput.run('view.top'); });
  await page.waitForTimeout(600);
  await page.evaluate(() => (document.querySelector('[data-act="extents"]') || {}).click?.());
  await page.waitForTimeout(900);
  const boxes = () => page.evaluate((ids) => { const m = window.modelcraft.model; return ids.map((id) => { const i = m.root.insts.get(id), bb = m.bbox(m.def(i.def), i.m); return { min: bb.min.map((v) => v * 1000), max: bb.max.map((v) => v * 1000) }; }); }, ids);
  const at = (mm) => page.evaluate((p) => { const q = window.modelcraft.cam.project(p.map((v) => v / 1000)), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + q[0], y: r.top + q[1] }; }, mm);
  const [A0, B0] = await boxes();
  const o = await at([0, 0, 0]), o10 = await at([10, 0, 0]), px = 10 / Math.hypot(o10.x - o.x, o10.y - o.y);   // mm per pixel
  console.log(`     ${px.toFixed(3)} mm per pixel; A ${A0.min.map((v) => v.toFixed(1))}..${A0.max.map((v) => v.toFixed(1))}, B ${B0.min.map((v) => v.toFixed(1))}..${B0.max.map((v) => v.toFixed(1))}`);
  const info = () => page.evaluate(() => { const t = window.modelcraft.tools.tool; return { sides: t.caughtSides ? t.caughtSides.axes.map((a) => ({ k: a.k, mine: a.mine, theirs: a.theirs })) : null, copy: !!t.copy }; });
  const P0 = [-15, -15, 0];
  /** Move A by (dx, dy) mm, by clicks: → what was caught while dragging, the box after, the number of objects; then undone. */
  const drag = async (dx, dy, { alt = false, shot = null } = {}) => {
    await page.evaluate((id) => { const mc = window.modelcraft; window.ccInput.run('modify.select'); mc.host.setSel([{ t: 'i', id }]); window.ccInput.run('modify.move'); }, ids[0]);
    const s = await at(P0), e = await at([P0[0] + dx, P0[1] + dy, 0]);
    await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.up();
    await page.mouse.move((s.x + e.x) / 2, (s.y + e.y) / 2, { steps: 3 });
    await page.mouse.move(e.x, e.y, { steps: 3 });
    if (alt) { await page.keyboard.down('Alt'); await page.mouse.move(e.x + 0.01, e.y); }
    await page.waitForTimeout(300);
    const during = await info();
    if (shot) await page.screenshot({ path: path.join(OUT, shot) });
    await page.mouse.down(); await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    await page.waitForTimeout(400);
    const after = (await boxes())[0], n = await page.evaluate(() => window.modelcraft.model.root.insts.size);
    await page.evaluate(() => window.modelcraft.model.undo());
    await page.evaluate(() => window.modelcraft.afterHistory());
    return { during, after, n };
  };
  const off = 3 * px;   // three pixels short
  const k = (r, i) => r.during.sides?.find((a) => a.k === i);
  let r = await drag(B0.min[0] - A0.min[0] + off, 30, { shot: '01-left-to-left.png' });
  ok(k(r, 0)?.mine === 'min' && k(r, 0)?.theirs === 'min', 'left side near the left side: caught', JSON.stringify(r.during));
  ok(Math.abs(r.after.min[0] - B0.min[0]) < 1e-6, `released: the left sides are exactly equal (${r.after.min[0]} and ${B0.min[0]})`);
  r = await drag(B0.max[0] - A0.min[0] - off, 30);
  ok(k(r, 0) && Math.abs(r.after.min[0] - B0.max[0]) < 1e-6, `left side to the right side: ${r.after.min[0]} = ${B0.max[0]}`, JSON.stringify(r.during));
  const mid = (b, i) => (b.min[i] + b.max[i]) / 2;
  r = await drag(mid(B0, 0) - A0.min[0] + off, 30);
  ok(k(r, 0)?.theirs === 'mid' && Math.abs(r.after.min[0] - mid(B0, 0)) < 1e-6, `left side to the center: ${r.after.min[0]} = ${mid(B0, 0)}`, JSON.stringify(r.during));
  r = await drag(mid(B0, 0) - mid(A0, 0) - off, 30, { shot: '02-centers.png' });
  ok(k(r, 0)?.mine === 'mid' && k(r, 0)?.theirs === 'mid' && Math.abs(mid(r.after, 0) - mid(B0, 0)) < 1e-6, `centers: ${mid(r.after, 0)} = ${mid(B0, 0)}`, JSON.stringify(r.during));
  r = await drag(30, B0.min[1] - A0.min[1] + off);
  ok(k(r, 1) && Math.abs(r.after.min[1] - B0.min[1]) < 1e-6, `front to back too: ${r.after.min[1]} = ${B0.min[1]}`, JSON.stringify(r.during));
  r = await drag(B0.min[0] - A0.min[0] + 16 * px, 30);
  ok(!k(r, 0) && Math.abs(r.after.min[0] - B0.min[0]) > 10 * px, `16 pixels away: nothing catches (${r.after.min[0].toFixed(2)})`, JSON.stringify(r.during));
  r = await drag(B0.min[0] - A0.min[0] + off, 30, { alt: true });
  ok(!r.during.sides && !r.during.copy && r.n === 2 && Math.abs(r.after.min[0] - B0.min[0]) > px, `Alt held: no catch, still a move (${r.after.min[0].toFixed(2)})`, JSON.stringify(r.during) + ' n=' + r.n);
  // the setting, in the settings window
  await page.evaluate(() => { const c = document.querySelector('[data-app-settings] input[name="mcCatchSides"]'); if (c) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } return !!c; });
  ok(await page.evaluate(() => window.modelcraft.settings.catchSides === false), 'the settings tick box turns it off');
  r = await drag(B0.min[0] - A0.min[0] + off, 30);
  ok(!r.during.sides && Math.abs(r.after.min[0] - B0.min[0]) > px, `setting off: no catch (${r.after.min[0].toFixed(2)})`, JSON.stringify(r.during));
  ok(!problems.length, 'no console errors', problems.join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
