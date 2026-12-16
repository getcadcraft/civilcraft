#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-split-see.mjs — MW.858 on the lab pages: the See-through tick of Split in /lab/modelcraft (Split for printing) and
 * /lab/partcraft (the Split step's panel, and the Split for printing window). A hollow box with a pin inside.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw858 --lab -- tools/partcraft-test/browser-split-see.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw858', { recursive: true });
const browser = await launch({ webgl: true });
const problems = [];
async function open(path, init) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(path + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(path + ' pageerror: ' + e.message));
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  return { ctx, page };
}
/** The mean colour of a small square of the page at (x, y), from a screenshot. */
async function colourAt(page, x, y) {
  const png = (await page.screenshot({ clip: { x: x - 3, y: y - 3, width: 6, height: 6 } })).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k];
    return s.map((v) => Math.round(v / (d.length / 4)));
  }, png);
}
const diff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

try {
  // ------------------------------------------------------------------ ModelCraft
  console.log('\n== ModelCraft: a hollow box with a pin inside, Split for printing');
  {
    const { ctx, page } = await open('/lab/modelcraft', () => { try { if (!sessionStorage.getItem('mw858')) { sessionStorage.setItem('mw858', '1'); localStorage.removeItem('modelcraft.split.seethrough'); } localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('modelcraft.tour', 'skipped'); } catch { /* */ } });
    await page.waitForFunction(() => window.modelcraft, null, { timeout: 60000 });
    console.log('  ' + await machine(page));
    await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-split-mc\.js/.test(k))?.[1];
      const M = await import(url);
      const box = (lo, hi, inward) => {
        const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [(i === 1 || i === 2 || i === 5 || i === 6) ? hi[0] : lo[0], (i === 2 || i === 3 || i === 6 || i === 7) ? hi[1] : lo[1], i > 3 ? hi[2] : lo[2]]);
        const out = [];
        for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) { const p = t.map((i) => v[i]); out.push(inward ? [p[0], p[2], p[1]] : p); }
        return out;
      };
      const mc = window.modelcraft, m = mc.model;
      M.placePieces(m, [], [], [{ number: 1, name: 'Hollow box', tris: [...box([0, 0, 0], [300, 300, 200]), ...box([10, 10, 10], [290, 290, 190], true)] }], { label: 'test box' });
      M.placePieces(m, [], [], [{ number: 2, name: 'Pin', tris: box([110, 110, 10], [190, 190, 150]) }], { label: 'test pin', color: '#c0392b' });
      mc.host.setSel([]);
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    });
    await page.evaluate(() => window.ccInput.run('camera.extents'));
    await page.waitForTimeout(500);
    const text = () => page.evaluate(() => window.modelcraft.fileText());
    const openSplit = async () => {
      await page.click('[data-export-menu] > summary');
      await page.click('[data-export="print3d"]');
      await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
      await page.click('dialog.mc-dialog [data-prep-tools] button[data-key="tool:split"]');
      await page.waitForSelector('[data-ptool="split"]:not([hidden]) [data-ptool-result="grid"]', { timeout: 120000 });
    };
    const state = () => page.evaluate(() => {
      const v = window.modelcraft.view, mats = [];
      v.root.traverse((o) => { if (o.isMesh && !o.userData.cap) mats.push([o.material.transparent, o.material.opacity, o.material.depthWrite].join('/')); });
      return { mats: mats.sort().join(' '), see: !!v.seeCut, style: v.style.mode };
    });
    // the pin's middle, on the screen
    const pinAt = () => page.evaluate(() => {
      const mc = window.modelcraft, q = mc.cam.project([0.15, 0.15, 0.08], mc.cam.viewProj()), r = document.querySelector('[data-over]')?.getBoundingClientRect() || mc.view.canvas.getBoundingClientRect();
      return { x: r.left + q[0], y: r.top + q[1] };
    });
    const before = await state(), fileOff = await text();
    const p = await pinAt();
    await openSplit();
    ok(await page.locator('[data-split-see]').isChecked() === false, 'the See-through tick is there, off by default');
    await page.waitForTimeout(400);
    const c0 = await colourAt(page, p.x, p.y);
    await page.screenshot({ path: 'tmp/mw858/mc-1-off.png' });
    await page.check('[data-split-see]');
    await page.waitForTimeout(600);
    const on = await state();
    ok(on.see && on.mats !== before.mats && /true\/0\.45\/false/.test(on.mats) && on.style === 'shaded', 'ticked: the parts are drawn see-through; the view style stays Shaded', on.mats);
    const c1 = await colourAt(page, p.x, p.y);
    ok(diff(c0, c1) > 30, 'the pin shows through the wall', `${c0} → ${c1} at ${Math.round(p.x)},${Math.round(p.y)}`);
    await page.screenshot({ path: 'tmp/mw858/mc-2-on.png' });
    await page.click('[data-ptool="split"] [data-ptool-act="split-preview"]');
    await page.waitForSelector('[data-ptool="split"] [data-ptool-result="split"]', { timeout: 180000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'tmp/mw858/mc-3-preview.png' });
    ok((await state()).see, 'still see-through after Preview, with the connector rings');
    const fileOn = await text();
    ok(fileOn === fileOff, `the saved file is identical with the tick on (${fileOn.length} characters)`);
    await page.click('[data-ptool] [data-ptool-close]');
    await page.waitForTimeout(400);
    const after = await state();
    ok(!after.see && after.mats === before.mats, 'closed: opaque again, exactly as before', after.mats);
    ok(diff(await colourAt(page, p.x, p.y), c0) < 12, 'the same pixel is as before');
    await openSplit();
    ok(await page.locator('[data-split-see]').isChecked() && (await state()).see, 'opened again: the tick is remembered');
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export="print3d"]');
    await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
    await page.click('dialog.mc-dialog [data-prep-tools] button[data-key="tool:walls"]');
    await page.waitForSelector('[data-ptool="walls"]:not([hidden])', { timeout: 60000 });
    ok(!(await state()).see, 'another print tool: the normal look');
    await page.click('[data-ptool] [data-ptool-close]');
    // Split the model puts the look back
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); });
    await openSplit();
    ok((await state()).see, 'with the groups selected: see-through');
    await page.click('[data-ptool="split"] [data-ptool-act="split-apply"]');
    await page.waitForFunction(() => window.modelcraft.model.root.insts.size > 2, null, { timeout: 180000 });
    await page.waitForTimeout(900);
    ok(!(await state()).see, 'Split the model: the pieces show as they are');
    const depth = await page.evaluate(() => { window.modelcraft.model.undo(); return window.modelcraft.model.root.insts.size; });
    ok(depth === 2, 'one Undo puts the two groups back (the tick made no step of its own)', depth);
    await page.click('[data-ptool] [data-ptool-close]');
    await ctx.close();
  }

  // ------------------------------------------------------------------ PartCraft
  console.log('\n== PartCraft: a hollow box with a pin inside, Split');
  {
    const { ctx, page } = await open('/lab/partcraft', () => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; p.off = { ...(p.off || {}), print3d: 'user' }; delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* */ } });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.exactReady());
    const built = async () => { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.evaluate(() => window.partcraft.built()); await page.waitForTimeout(300); };
    const ids = await page.evaluate(() => {
      const { P, S } = window.partcraft, part = P.newPart('SeeSplit');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
      P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [50, 30, 40] }], t: 3, outward: false });
      const b = S.newSketch(); S.addRect(b, [20, 20], [40, 40]);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
      P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'new' });
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 60 });
      const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      window.partcraft.openText(JSON.stringify(part), 'SeeSplit.partcraft.json');
      return { split: sp.id, extrude: ex.id };
    });
    await built();
    await page.evaluate(() => { window.partcraft.view.view('back'); window.partcraft.view.fit(); window.partcraft.selectFeature(null); });
    await built();
    const look = () => page.evaluate(() => { const v = window.partcraft.view; return { clear: (v.clearParts || []).map((m) => m.material.opacity + ':' + m.geometry.index.count).sort().join(' '), marks: (v.cutMarks || []).length, info: JSON.stringify(window.partcraft.part.bodyInfo || null) }; });
    const file = () => page.evaluate(() => window.partcraft.P.toJSON(window.partcraft.part));
    const bodies = await page.evaluate(() => window.partcraft.regen.bodies.map((b) => b.id));
    ok(bodies.length === 3, 'the box cut in two, the pin whole: three bodies', bodies.join(' '));
    // one piece made see-through by hand (80 %)
    const hand = await page.locator('[data-body-see-num]').first();
    await hand.fill('80'); await hand.press('Enter'); await built();
    const before = await look(), fileBefore = await file();
    ok(/^0\.2/.test(before.clear) && before.marks === 0, 'one piece see-through by hand beforehand (80 %)', before.clear);
    await page.screenshot({ path: 'tmp/mw858/pc-1-before.png' });
    const select = async () => { await page.click(`.pc-tree [data-id="${ids.split}"]`); await built(); };
    await select();
    ok(await page.locator('[data-props] [data-split-see]').isChecked() === false, 'the Split panel has the See-through tick, off by default');
    const off = await look();
    ok(off.clear === before.clear && off.marks === 0, 'with the tick off the Split panel changes nothing', off.clear);
    await page.screenshot({ path: 'tmp/mw858/pc-2-off.png' });
    await page.locator('[data-props] [data-split-see]').check(); await built();
    const on = await look();
    ok(/0\.3:/.test(on.clear) && /0\.2:/.test(on.clear) && on.marks === 2, 'ticked: the pieces see-through, the hand-set one kept thinner, the cut faces outlined', on.clear + ' marks ' + on.marks);
    ok(on.info === before.info, 'nothing about the bodies changed in the part');
    await page.screenshot({ path: 'tmp/mw858/pc-3-on.png' });
    ok(await file() === fileBefore, 'the saved file is identical with the tick on');
    await page.evaluate(() => window.partcraft.selectFeature(null)); await built();
    const closed = await look();
    ok(closed.clear === before.clear && closed.marks === 0 && closed.info === before.info, 'closed: the previous look, the hand-set body still see-through', closed.clear);
    await select();
    ok(await page.locator('[data-props] [data-split-see]').isChecked() && (await look()).marks === 2, 'the tick is remembered');
    await page.click(`.pc-tree [data-id="${ids.extrude}"]`); await built();
    ok((await look()).clear === before.clear, 'another step selected: the previous look');
    await select();
    await page.locator('[data-props] [data-split-see]').uncheck(); await built();
    ok((await look()).clear === before.clear && (await look()).marks === 0, 'unticked: the previous look');
    await page.evaluate(() => window.partcraft.selectFeature(null)); await built();

    console.log('\n== PartCraft: the Split for printing window');
    const openWindow = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-cmd="export-split"]'); await page.waitForSelector('dialog [data-pexp-split]', { timeout: 60000 }); };
    await openWindow();
    ok(await page.locator('dialog [data-split-see]').isChecked() === false || (await look()).marks === 1, 'the window has the same tick');
    await page.locator('dialog [data-split-see]').uncheck().catch(() => {});
    for (const [axis, v] of [[0, '60'], [1, '80'], [2, '80']]) { const i = page.locator('dialog [data-pexp-split] input[type="number"]').nth(axis); await i.fill(v); await i.press('Tab'); }
    await page.locator('dialog [data-split-see]').check(); await page.waitForTimeout(500);
    const win = await look();
    const aside = await page.evaluate(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(innerWidth - r.right) }; });
    ok(/0\.3:/.test(win.clear) && win.marks === 1 && aside.right < 40 && aside.left > 800, 'ticked: the part see-through with the bed grid planes, the window at the right', JSON.stringify({ win, aside }));
    await page.screenshot({ path: 'tmp/mw858/pc-4-window.png' });
    await page.click('dialog[open] button[data-key="cancel"]'); await built();
    const shut = await look();
    ok(shut.clear === before.clear && shut.marks === 0 && shut.info === before.info, 'Cancel: the previous look', shut.clear);
    await openWindow(); await page.waitForTimeout(300);
    ok(await page.locator('dialog [data-split-see]').isChecked() && /0\.3:/.test((await look()).clear), 'opened again: ticked and see-through');
    await page.keyboard.press('Escape'); await built();
    ok((await look()).clear === before.clear && (await look()).marks === 0, 'Esc: the previous look');
    ok(await file() === fileBefore, 'the file is still identical');
    await ctx.close();
  }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
