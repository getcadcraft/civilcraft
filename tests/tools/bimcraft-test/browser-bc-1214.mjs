#!/usr/bin/env node
// lane: browser
// time-limit: 290
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bc-1214.mjs: FX.1266 (bc-core-dims) on the real /lab/bimcraft page: a 35 / 100 / 10 layered wall, the dimension tools, Tab onto both faces
 * of the structural core, the dimension reads 100, one undo step, Save and reopen, the wall moves and the dimension follows, auto dimensions to the
 * core faces.   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bc-1214.mjs [--ws classic|pro]     (as root; no argument: both)
 */
import fs from 'node:fs';
import { openLab } from '../shell-test/lab-page.mjs';

const OUT = '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1214-bc/';
fs.mkdirSync(OUT, { recursive: true });
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const wsList = arg('ws', 'both') === 'both' ? ['classic', 'pro'] : [arg('ws')];
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400) + ')' : '')); } };
const t0 = Date.now();
const lab = await openLab('bc');
try {
  for (const ws of wsList) {
    console.log('\n== ' + ws);
    const { page } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'bimcraft.model.units': 'mm', 'cc-autofocus': 'off' }, prepare: true, query: ws === 'pro' ? '?workspace=pro-cad1' : '' });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 4\d\d|429/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 });
    const settled = async () => { await quiet(); await page.waitForTimeout(400); await quiet(); };
    const shot = (n) => page.screenshot({ path: OUT + ws + '-' + n + '.png' });
    const status = () => page.evaluate(() => (document.querySelector('[data-status]')?.textContent || '').trim());
    const scr = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
    const hover = async (x, y) => { const [px, py] = await scr(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.waitForTimeout(150); };
    const click = async (x, y) => { await hover(x, y); await page.mouse.click(...(await scr(x, y))); await page.waitForTimeout(150); };
    const tab = (shift) => page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
    const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text ?? null).catch(() => null);
    const setTool = (name) => page.evaluate((n) => window.bimcraftRes.api.setTool(n), name);
    const annos = () => page.evaluate(async () => { const m = await import('/assets/apps/bimcraft/dev/plan-annos.js'); const A = window.bimcraftRes.api, ed = A.ed(); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); return m.readPlanAnnos(new ModelWriter(ed.W, ed.api, ed.mid)).map((d) => ({ kind: d.kind, refs: d.refs, guid: d.guid })); });
    const wdims = () => page.evaluate(async () => { const m = await import('/assets/apps/bimcraft/dev/wall-dimensions.js'); const A = window.bimcraftRes.api, ed = A.ed(); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const w = new ModelWriter(ed.W, ed.api, ed.mid); const walls = A.S.data.walls; return m.readWallDimensions(w).map((d) => { const r = m.resolveDimension(d, walls); return { refs: d.refs, value: r.value, status: r.status, guid: d.guid }; }); });

    ok(await page.evaluate(() => !!window.bimcraftPlan?.state?.data), 'a new building is open');
    // the type of the request: 35 weatherboard (outside), 100 timber frame (core), 10 lining (inside); and a 4 m wall with it
    await page.evaluate(async () => {
      const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api;
      A.commit(OPS.saveWallAssembly({ version: 1, key: 'wall-bc-100t', name: '100T-BVLBK-10 GIB', exterior: true, layers: [
        { mat: 'Bevelback weatherboard', t: 35, function: 'finish', core: false }, { mat: 'Timber frame', t: 100, function: 'structure', core: true }, { mat: 'GIB lining', t: 10, function: 'finish', core: false }] }), { label: 'Type', verb: 'Changed' });
    });
    await settled();
    await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api; A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: 'wall-bc-100t' }), { label: 'Wall', verb: 'Drew' }); });
    await settled();
    const W = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, t: w.t, a: w.a, b: w.b, layers: w.assembly?.layers?.map((l) => l.t), extSide: w.extSide })));
    console.log('        wall: ' + JSON.stringify(W));
    ok(W.length === 1 && W[0].t === 145 && W[0].layers.join() === '35,100,10', 'a layered wall, thickness 145 (35 / 100 / 10)', W);
    // zoom the plan on the wall so 145 mm is wide on the screen
    await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit({ x0: -300, y0: -500, x1: 4300, y1: 500 }); });
    await page.waitForTimeout(500);
    await shot('1-wall');
    const wy = W[0].a[1];
    const zoom = (cy = 0) => page.evaluate((cy) => { const pv = window.bimcraftPlan.view; pv.fitted = false; pv.userMoved = true; pv.scale = 0.4; pv.cx = 3800 - 215 / pv.scale; pv.cy = cy;   /* the tool panel covers the left of the plan */ pv.render(); }, cy);
    const overlay = () => page.evaluate(() => { const o = window.bimcraftPlan.view.overlay; return o ? { hud: o.hud?.text ?? null, lines: o.lines || [], snap: o.snap ?? null } : null; });
    const dimTexts = () => page.evaluate(() => (window.bimcraftPlan.view.scene.dims || []).filter((d) => d.anno || d.key).map((d) => d.text));
    const stepTo = async (re, label) => { for (let i = 0; i < 9; i++) { const h = (await overlay())?.hud || ''; if (re.test(h)) return h; await tab(); await page.waitForTimeout(120); } return (await overlay())?.hud || ''; };
    const undo = async () => { await page.evaluate(() => document.querySelector('[data-act="undo"]').click()); await page.waitForTimeout(500); await page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {}); await settled(); };
    if (await page.isVisible('[data-model-layout="plan"]')) { await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400); }
    await zoom(); await page.waitForTimeout(300);

    for (const toolName of ['dimPts', 'wallDimension']) {
      console.log('-- ' + toolName);
      const before = toolName === 'dimPts' ? (await annos()).length : (await wdims()).length;
      await setTool(toolName); await page.waitForTimeout(300); await zoom();
      await zoom(); await hover(3200, wy + 20);
      let o = await overlay();
      console.log('        hover: ' + JSON.stringify(o?.hud));
      ok(/Tab for other faces/.test(o?.hud || ''), 'hovering a layered wall says Tab steps through its faces', o?.hud);
      // Tab to the exterior core face
      await tab(); await page.waitForTimeout(150);
      let h = await stepTo(/Core face: exterior/, 'a');
      ok(/Core face: exterior/.test(h), 'Tab reaches "Core face: exterior"', h);
      o = await overlay();
      ok(/face \d of 6/.test(await status()), 'the status line names the face and its place in the list: ' + (await status()).slice(0, 60), await status());
      ok(o.lines.some((l) => Math.abs(l[1] - 37.5) < 0.5 && Math.abs(l[3] - 37.5) < 0.5 && Math.abs(l[2] - l[0]) > 3000), 'the face is drawn along the whole wall (the highlight), 37.5 mm off the center line', o.lines.slice(-3));
      await shot(toolName + '-1-core-exterior');
      await page.mouse.click(...(await scr(3200, wy + 20))); await page.waitForTimeout(200);
      // the second face, further along the wall
      await hover(3350, wy - 20);
      await tab(); await page.waitForTimeout(100);
      h = await stepTo(/Core face: interior/, 'b');
      ok(/Core face: interior/.test(h), 'Tab reaches "Core face: interior" for the second pick', h);
      await shot(toolName + '-2-core-interior');
      await page.mouse.click(...(await scr(3350, wy - 20))); await page.waitForTimeout(250);
      // place the line below the wall
      await hover(4400, wy - 100); await page.waitForTimeout(150);
      await shot(toolName + '-3-placing');
      await page.mouse.click(...(await scr(4400, wy - 100))); await settled(); await zoom();
      const texts = await dimTexts();
      console.log('        dimension texts: ' + JSON.stringify(texts));
      ok(texts.includes('100'), 'the dimension reads 100', texts);
      if (toolName === 'dimPts') {
        const a = await annos();
        const d = a[a.length - 1];
        ok(a.length === before + 1 && d.refs.map((r) => r.reference).join() === 'coreExterior,coreInterior' && d.refs.every((r) => r.k === 'w' && r.wall === W[0].guid), 'saved with the wall and the two core faces as its references (not coordinates)', d);
      } else {
        const a = await wdims();
        const d = a[a.length - 1];
        ok(a.length === before + 1 && d.refs.map((r) => r.reference).join() === 'coreExterior,coreInterior' && Math.abs(d.value - 100) < 0.01, 'saved as a wall dimension on the two core faces, value 100', d);
      }
      if (process.env.BC_DEBUG) console.log('        scene.dims: ' + JSON.stringify(await page.evaluate(() => { const pv = window.bimcraftPlan.view; return { scale: pv.scale, cx: pv.cx, w: pv.w, dims: (pv.scene.dims || []).map((d) => ({ a: d.a, b: d.b, off: d.off, text: d.text, anno: d.anno })) }; })));
      await shot(toolName + '-4-placed');
      await page.keyboard.press('Escape');
      // one Undo step takes it away; Redo brings it back
      await undo();
      ok((toolName === 'dimPts' ? (await annos()).length : (await wdims()).length) === before, 'one Undo takes the dimension away');
      await page.evaluate(() => document.querySelector('[data-act="redo"]').click()); await page.waitForTimeout(500); await settled();
      ok((toolName === 'dimPts' ? (await annos()).length : (await wdims()).length) === before + 1, 'Redo brings it back');
    }
    // Shift+Tab goes back, and the default (no Tab) still picks the nearest face
    await setTool('dimPts'); await page.waitForTimeout(200);
    await hover(3500, wy + 70);
    let o = await overlay();
    ok(/Wall · Finish face: exterior/.test(o?.hud || ''), 'without Tab the pick is still the nearest face (the finish face when the pointer is on it)', o?.hud);
    await tab(); const a1 = (await overlay()).hud; await tab(true); const a2 = (await overlay()).hud;
    ok(a1 !== a2 && /Finish face: exterior/.test(a2), 'Shift+Tab steps back', [a1, a2]);
    await page.keyboard.press('Escape');

    // the wall moves, then its type changes: both dimensions follow
    await page.evaluate(async (g) => { const M = await import('/assets/apps/bimcraft/dev/model-modify.js'), A = window.bimcraftRes.api; A.commit(M.moveElements([{ guid: g, dx: 0, dy: 1000 }]), { label: 'Move', verb: 'Moved' }); }, W[0].guid);
    await settled();
    let wd = await wdims();
    ok(wd.length === 1 && wd[0].status === 'ok' && Math.abs(wd[0].value - 100) < 0.01, 'the wall moved 1000 mm: the wall dimension is still there and reads 100', wd);
    const t2 = await dimTexts();
    ok(t2.filter((x) => x === '100').length >= 2, 'both dimensions (the two tools) still read 100 after the move', t2);
    await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api; A.commit(OPS.saveWallAssembly({ version: 1, key: 'wall-bc-100t', name: '100T-BVLBK-10 GIB', exterior: true, layers: [
      { mat: 'Bevelback weatherboard', t: 35, function: 'finish', core: false }, { mat: 'Timber frame', t: 140, function: 'structure', core: true }, { mat: 'GIB lining', t: 10, function: 'finish', core: false }] }), { label: 'Type', verb: 'Changed' }); });
    await settled();
    const t3 = await dimTexts();
    ok(t3.filter((x) => x === '140').length >= 2 && !t3.includes('100'), 'the type changed to a 140 mm frame: both dimensions now read 140', t3);
    await zoom(1000); await shot('5-after-type-change');
    await undo();
    ok((await dimTexts()).filter((x) => x === '100').length >= 2, 'Undo of the type change: back to 100');

    // Save and reopen
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
    const saved = OUT + ws + '-saved.ifc'; await dl.saveAs(saved);
    await page.setInputFiles('[data-file]', saved);
    await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 180000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (!(await page.evaluate(() => window.bimcraftPlan?.state?.on))) { await page.evaluate(() => document.querySelector('[data-model-toggle]')?.click()); await page.waitForTimeout(2500); }
    await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && s.data.walls?.length && !s.busy && !s.reloading; }, null, { timeout: 120000 }).catch(() => {});
    await settled();
    const ra = await annos(), rw = await wdims(), rt = await dimTexts();
    console.log('        reopened: ' + JSON.stringify({ annos: ra.length, wdims: rw.length, texts: rt }));
    ok(ra.length === 1 && ra[0].refs.map((r) => r.reference).join() === 'coreExterior,coreInterior' && rw.length === 1 && rw[0].refs.map((r) => r.reference).join() === 'coreExterior,coreInterior', 'after Save and reopen both dimensions are still on the two core faces', [ra, rw]);
    ok(rt.filter((x) => x === '100').length >= 2, 'and still read 100', rt);
    await zoom(1000); await page.waitForTimeout(400);
    await shot('6-reopened');

    // auto dimensions to the core faces (an option, off by default)
    await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api; const st = A.S.data.levels[0].guid; A.commit(OPS.drawWalls({ storey: st, segs: [{ a: [0, 4000], b: [4000, 4000] }, { a: [4000, 4000], b: [4000, 5500] }, { a: [4000, 5500], b: [0, 5500] }, { a: [0, 5500], b: [0, 4000] }], typeKey: 'wall-bc-100t' }), { label: 'Walls', verb: 'Drew' }); });
    await settled();
    await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fitted = false; pv.scale = (pv.h2 * 0.8) / 3800; pv.cx = 2000; pv.cy = 4750; pv.render(); }); await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-autodim]').click());
    await page.waitForSelector('dialog[open] [data-autodim-go]', { timeout: 10000 });
    ok(await page.$eval('[data-autodim-opt="core"]', (i) => !i.checked), 'the auto dimension dialog has "Measure to the core faces of layered walls", off by default');
    await page.$eval('[data-autodim-opt="core"]', (i) => i.click());
    await page.waitForTimeout(200);
    const nBefore = (await wdims()).length;
    await shot('7-autodim-dialog');
    await page.click('[data-autodim-go]'); await settled();
    const wd2 = await wdims(), made = wd2.slice(nBefore);
    ok(made.length > 0 && made.every((d) => d.refs.some((r) => r.reference === 'coreExterior')), 'the auto dimensions are made to the core faces (' + made.length + ' of them)', made.map((d) => d.refs.map((r) => r.reference)));
    const ovr = made.find((d) => d.refs.length === 2 && d.refs.every((r) => r.reference === 'coreExterior'));
    ok(ovr && ovr.value > 0, 'an overall dimension among them reads ' + (ovr ? ovr.value : '?'));
    await shot('8-autodim-core');
    await undo();
    ok((await wdims()).length === nBefore, 'one Undo takes all the auto dimensions away');
    ok(errs.length === 0, 'no page errors', errs);
  }
} finally { await lab.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed (' + Math.round((Date.now() - t0) / 1000) + ' s)');
process.exit(fail ? 1 : 0);
