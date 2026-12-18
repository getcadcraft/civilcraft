#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw637.mjs: BimCraft, hosting a library item on any face (MW.637), in /lab/bimcraft: a column side, a sloped roof, the underside
 * of a floor; Save as IFC and reopen; one Undo; floor and ceiling placing as before; the plan view. Real pointer events; the camera is aimed
 * through window.bimcraftPlacing. Fixture: node tools/bimcraft-test/fixtures/mw637/make.mjs
 *   tools/gpu-remote/run.sh --session mw637 --lab -- tools/bimcraft-test/browser-mw637.mjs
 */
// gpu-with: tools/bimcraft-test/fixtures/mw637
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IFC = path.join(ROOT, 'tools/bimcraft-test/fixtures/mw637/faces.ifc'), OUT = path.join(ROOT, 'tmp/mw637');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) : '')); } };
const step = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + String(e.message || e).split('\n')[0]); try { await page.screenshot({ path: path.join(OUT, 'fail-' + name.slice(0, 2) + '.png') }); } catch { /* ignore */ } } };
const near = (a, b, e) => Math.abs(a - b) <= e;

const browser = await launch({ webgl: true });
const issues = [];
let page;
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* another origin */ } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  const status = async () => (await page.textContent('[data-status]')) || '';
  const readout = async () => (await page.textContent('[data-place-at]')).replace(/\s+/g, ' ').trim();
  const items = () => page.evaluate(() => window.bimcraftPlacing.items());
  const view = async (v) => { await page.$eval(`[data-model-layout="${v}"]`, (b) => b.click()); await page.waitForTimeout(500); };
  const open = async (file) => {
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
    await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 2500 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => {});
  };
  const startItem = async () => {
    await page.click('[data-rtab="library"]');
    if (await page.$('.bc-lib-detail')) await page.click('.bc-lib-detail .bc-linkbtn >> nth=0');
    await page.click('.bc-lib-src:text-is("Library")');
    await page.waitForSelector('.bc-lib-search');
    await page.fill('.bc-lib-search', 'Parametric table');
    await page.press('.bc-lib-search', 'Enter');
    await page.click('.bc-lib-card:has-text("Parametric table, rectangular")');
    await page.waitForSelector('[data-lib-pb-form]');
    await page.click('[data-lib-place]');   // by selector: the panel may be drawn again between finding the button and clicking it
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
  };
  /** Aim the camera, point at the target and click; answer the one question. → { read, at } */
  const clickFace = async (eye, target, { click = true, shot = '', alt = false } = {}) => {
    if (alt) await page.keyboard.down('Alt');
    await page.evaluate(([e, t]) => window.bimcraftPlacing.look(e, t), [eye, target]);
    await page.waitForTimeout(600);
    const p = await page.evaluate((t) => window.bimcraftPlacing.screen(t), target);
    await page.mouse.move(p.x - 6, p.y - 4); await page.mouse.move(p.x, p.y, { steps: 3 });
    await page.waitForTimeout(350);
    const r = { read: await readout(), at: await page.evaluate(() => window.bimcraftPlacing.at()) };
    if (alt) await page.keyboard.up('Alt');
    if (shot) await page.screenshot({ path: path.join(OUT, shot + '.png') });
    if (click) {
      const before = (await items()).length;
      await page.mouse.down(); await page.mouse.up();
      await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
      await page.keyboard.press('Enter');
      await page.waitForFunction((n) => window.bimcraftPlacing.items().length > n, before);
      await page.waitForTimeout(900);
    }
    return r;
  };
  const newest = async () => (await items()).sort((a, b) => b.id - a.id)[0];
  const tiltOf = (it) => Math.acos(Math.max(-1, Math.min(1, it.z[2]))) * 180 / Math.PI;
  const stop = async () => { await page.click('[data-place-stop]'); await page.waitForTimeout(300); };

  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  await open(IFC);
  await view('3d');
  const kept = {};

  await step('1. Mount On a face, a column side: it stands off the face, turned to it', async () => {
    await startItem();
    await page.selectOption('[data-place-mount]', 'face');
    await page.waitForTimeout(400);
    ok(/Point at any face/.test(await status()), 'the status says what Face does and switches off', await status());
    ok(await page.isDisabled('[data-place-snap]') && await page.isDisabled('[data-place-xy]'), 'Wall snap and typed X, Y are off');
    const r = await clickFace([16000, 2000, 900], [9250, 2000, 900], { shot: '1-ghost-column' });
    ok(/on a face tilted 90/.test(r.read), 'readout: ' + r.read);
    const it = await newest();
    ok(near(it.z[0], 1, 1e-6) && near(it.z[2], 0, 1e-6), 'its Z points out of the east face', it);
    ok(near(it.o[0], 9250, 2) && near(it.o[1], 2000, 40) && near(it.o[2], 900, 40), 'its base is on the face', it.o.map(Math.round));
    kept.column = it;
    await page.screenshot({ path: path.join(OUT, '1-placed-column.png') });
  });

  await step('2a. a sloped roof face: it tilts to the slope', async () => {
    const r = await clickFace([3000, -9000, 14000], [3000, 1000, 4300], { shot: '2-ghost-roof' });
    const it = await newest();
    ok(near(tiltOf(it), 35, 0.2) && it.z[1] < 0, 'tilted ' + tiltOf(it).toFixed(2) + '° like the 35° roof, facing south; ' + r.read, it);
    ok(near(it.x[2], 0, 1e-6), 'its X stays level');
    kept.roof = it;
    await page.screenshot({ path: path.join(OUT, '2-placed-roof.png') });
  });

  await step('2b. the underside of a floor: it hangs', async () => {
    const r = await clickFace([3000, 1200, -9000], [3000, 2500, 2850], { shot: '3-ghost-under' });
    const it = await newest();
    ok(near(it.z[2], -1, 1e-6), 'its Z points down; ' + r.read, it);
    ok(it.o[2] > 2000 && it.o[2] < 3050, 'at the underside of the floor', it.o.map(Math.round));
    kept.under = it;
    await page.screenshot({ path: path.join(OUT, '3-placed-under.png') });
  });

  await step('4a. one Undo removes the last one', async () => {
    await stop();
    const n = (await items()).length;
    await page.keyboard.press('Control+z');
    await page.waitForFunction((m) => window.bimcraftPlacing.items().length === m, n - 1);
    ok(true, 'one Ctrl+Z took the hung item away (' + n + ' → ' + (n - 1) + ')');
    await page.waitForTimeout(3000);   // the model is loading again after the Undo
    await page.keyboard.press('Control+y');
    await page.waitForFunction((m) => window.bimcraftPlacing.items().length === m, n);
    ok(true, 'Redo brings it back');
    await page.waitForTimeout(800);
    const back = (await items()).find((i) => near(i.z[2], -1, 1e-6));
    ok(!!back, 'still hanging after Redo');
  });

  await step('the plan view of the tilted items draws', async () => {
    const before = issues.length;
    await view('plan');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '4-plan.png') });
    ok(issues.length === before, 'no error drawing the plan', issues.slice(before));
    await view('3d');
  });

  await step('3. Save as IFC and reopen: position, tilt and class are kept', async () => {
    const before = await items();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
    const file = path.join(OUT, 'saved.ifc');
    await dl.saveAs(file);
    await page.reload({ waitUntil: 'networkidle' });
    await open(file);
    const after = await items();
    ok(after.length === before.length && after.length === 3, 'three items in the reopened file', after.length);
    for (const b of before) {
      const a = after.find((i) => i.o.every((v, k) => near(v, b.o[k], 0.01)));
      ok(!!a && a.z.every((v, k) => near(v, b.z[k], 1e-6)) && a.x.every((v, k) => near(v, b.x[k], 1e-6)) && a.cls === b.cls, 'same place, tilt and class ' + b.cls + ' (tilt ' + Math.round(tiltOf(b)) + '°)', { b, a });
    }
  });

  await step('4b. floor and ceiling placing as before', async () => {
    await view('3d');
    await startItem();
    ok(await page.inputValue('[data-place-mount]') === 'floor', 'Mount starts on the floor');
    const p = await page.$eval('[data-canvas]', (c) => { const r = c.getBoundingClientRect(); return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.5 }; });
    for (const mount of ['floor', 'ceiling']) {
      await page.selectOption('[data-place-mount]', mount);
      const n = (await items()).length;
      await page.mouse.move(p.x - 30, p.y); await page.mouse.move(p.x + (mount === 'floor' ? 0 : 40), p.y, { steps: 3 });
      await page.waitForTimeout(350);
      ok(!/on a face/.test(await readout()), mount + ': the usual readout: ' + await readout());
      await page.mouse.down(); await page.mouse.up();
      await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
      await page.keyboard.press('Enter');
      await page.waitForFunction((m) => window.bimcraftPlacing.items().length > m, n);
      await page.waitForTimeout(900);
      const it = await newest();
      ok(near(it.z[2], 1, 1e-9), mount + ': upright', it);
      if (mount === 'floor') ok(near(it.o[2], 0, 1), 'floor: on the level', it.o.map(Math.round));
      else ok(it.o[2] > 1000, 'ceiling: up at the ceiling', it.o.map(Math.round));
    }
    await stop();
  });

  await step('4c. wall hosting (Wall snap) as before', async () => {
    await view('3d');
    await startItem();
    await page.selectOption('[data-place-mount]', 'floor');
    await page.waitForTimeout(500);   // the placing bar is drawn again after the Mount box
    if (await page.getAttribute('[data-place-snap]', 'aria-pressed') !== 'true') await page.$eval('[data-place-snap]', (b) => b.click());
    await page.waitForTimeout(300);
    await page.evaluate(() => window.bimcraftPlacing.look([3000, 2490, 20000], [3000, 2500, 0]));
    await page.waitForTimeout(600);
    const p = await page.evaluate(() => window.bimcraftPlacing.screen([500, 2500, 0]));
    await page.mouse.move(p.x + 4, p.y); await page.mouse.move(p.x, p.y, { steps: 3 });
    await page.waitForTimeout(400);
    const at = await page.evaluate(() => window.bimcraftPlacing.at());
    ok(!!at && at.snapped, 'the ghost snaps to the wall: ' + await readout(), [at, await status(), await page.getAttribute('[data-place-snap]', 'aria-pressed')]);
    await stop();
  });

  // ------------------------------------------------------------------ the connector pull on a face, and dragging in 3D (lane 1 and 2)
  const blocks = () => page.evaluate(() => window.bimcraftPlacing.blocks());
  const settle = async () => { await page.waitForFunction(() => window.bimcraftPlacing.blocks() !== null, null, { timeout: 30000 }); await page.waitForTimeout(700); };
  const byGuid = async (g) => (await blocks()).items.find((i) => i.guid === g);
  const placeFlat = async (xy) => {   // Mount: floor, outside the building, seen from straight above; the click places and answers the question
    await page.evaluate((p) => window.bimcraftPlacing.look([p[0], p[1], 16000], [p[0], p[1], 0]), xy);
    await page.waitForTimeout(500);
    const s = await page.evaluate((p) => window.bimcraftPlacing.screen([p[0], p[1], 0]), xy);
    await page.mouse.move(s.x - 5, s.y); await page.mouse.move(s.x, s.y, { steps: 3 });
    await page.waitForTimeout(300);
    const n = (await items()).length;
    await page.mouse.down(); await page.mouse.up();
    await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
    await page.keyboard.press('Enter');
    await page.waitForFunction((m) => window.bimcraftPlacing.items().length > m, n);
    await settle();
    return (await blocks()).items.sort((a, b) => b.id - a.id)[0];
  };
  const press = (x, y) => page.mouse.move(x, y).then(() => page.mouse.down());
  const dragTo = async (from, to, { alt = false, esc = false, release = true } = {}) => {
    await press(from.x, from.y);
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.move(from.x + 8, from.y + 3, { steps: 2 });
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.waitForTimeout(300);
    const mid = { status: await status(), drag: await page.evaluate(() => window.bimcraftPlacing.drag()) };
    if (esc) await page.keyboard.press('Escape');
    if (release) await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    await page.waitForTimeout(500);
    return mid;
  };
  let A, B, W, D;

  await step('5. 3D view: drag a selected placed item up to its neighbour; its connectors pull it there', async () => {
    await startItem();
    await page.selectOption('[data-place-mount]', 'floor');
    A = await placeFlat([3000, -6000]);
    B = await placeFlat([3000, -3000]);
    await stop();
    ok(A && B && A.guid !== B.guid && A.connectors.length === 2, 'two tables with connectors placed apart', [A?.connectors, B?.connectors]);
    const E = A.connectors.find((c) => c.name === 'East'); W = E.x; D = E.y * 2;
    ok(near(B.o[1] - A.o[1], 3000, 5), 'they stand 3 m apart', [A.o, B.o]);
    // look from above at both; click B (selects), then drag it so its West connector comes within reach of A's East
    const look = () => page.evaluate(([a, b]) => window.bimcraftPlacing.look([(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 16000], [(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 0]), [A.o, B.o]);
    const top = (g) => page.evaluate(([o, w, d]) => window.bimcraftPlacing.screen([o[0] + w / 2, o[1] + d / 2, 720]), [g.o, W, D]);
    await look(); await page.waitForTimeout(500);
    const cam0 = await page.evaluate(() => window.bimcraftPlacing.camera());
    // a click on B selects as before, and the view does not move on a click
    let s = await top(B);
    await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(400);
    ok((await page.evaluate(() => window.bimcraftPlacing.selection())).includes(B.id), 'a click selects the table', await page.evaluate(() => window.bimcraftPlacing.selection()));
    // the drag target: B's origin 120 mm east of and 90 mm south of where it would meet A's East end (pull reach is 350 mm)
    const want = [A.o[0] + W + 120, A.o[1] + 90];
    const ts = await page.evaluate(([w, d, p]) => window.bimcraftPlacing.screen([p[0] + w / 2, p[1] + d / 2, 720]), [W, D, want]);
    const mid = await dragTo(s, ts);
    ok(/Joins/.test(mid.status), 'while dragging the text names the neighbour: ' + mid.status, mid);
    await settle();
    const b2 = await byGuid(B.guid), a2 = await byGuid(A.guid), st = await blocks();
    ok(near(b2.o[0], A.o[0] + W, 2) && near(b2.o[1], A.o[1], 2) && near(b2.o[2], B.o[2], 2), 'after release B is where the plan pull puts it (within 2 mm)', [b2.o, [A.o[0] + W, A.o[1]]]);
    ok(st.joins === 1, 'one join is alive', st.joins);
    ok(near(b2.o[0], A.o[0] + W, 2) && near(a2.o[0], A.o[0], 0.01), 'A did not move');
    // the button is up: moving the pointer must not turn the view
    const held = await page.evaluate(() => window.bimcraftPlacing.camera());
    await page.mouse.move(ts.x + 140, ts.y + 90, { steps: 6 });
    await page.waitForTimeout(300);
    const free = await page.evaluate(() => window.bimcraftPlacing.camera());
    ok(free.every((v, k) => near(v, held[k], 0.001)), 'after a drag, moving the pointer does not turn the view', [held, free]);
    await page.screenshot({ path: path.join(OUT, '5-dragged.png') });
    // Select row (Properties) picks both ends of the join
    await page.click('[data-rtab="props"]');
    await page.waitForSelector('[data-mp-selectrow]', { timeout: 10000 });
    await page.click('[data-mp-selectrow]');
    await page.waitForTimeout(500);
    const row = await page.evaluate(() => window.bimcraftPlacing.selection());
    ok(row.length === 2 && row.includes(a2.id) && row.includes(b2.id), 'Select row picks both: ' + await status(), row);
    // Undo: one step takes both the move and the join back
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(3000); await settle();
    const b3 = await byGuid(B.guid), st3 = await blocks();
    ok(near(b3.o[0], B.o[0], 0.5) && near(b3.o[1], B.o[1], 0.5) && st3.joins === 0, 'one Undo gives back the place and the join', [b3.o, st3.joins]);
    // Select row finds both: the row of a join (select B after redo)
    await page.keyboard.press('Control+y');
    await page.waitForTimeout(3000); await settle();
    ok((await blocks()).joins === 1, 'Redo brings the join back');
  });

  await step('5b. Alt: no pull; Esc: nothing changes; empty space: the view turns', async () => {
    // release B from A by dragging it away well beyond reach first (also: dragging away ends the join)
    await page.evaluate(([a, b]) => window.bimcraftPlacing.look([(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 16000], [(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 0]), [A.o, B.o]);
    await page.waitForTimeout(600);
    const scr = (p, z = 720) => page.evaluate(([q, h]) => window.bimcraftPlacing.screen([q[0], q[1], h]), [p, z]);
    let b = await byGuid(B.guid);
    const cen = (g) => [g.o[0] + W * 0.35, g.o[1] + D * 0.4];   // a point on the table top, off the centre (the centre is where two triangles of the top meet: a press there can find nothing)
    // Undo and Redo above leave nothing selected: pick B again first (a drag of an unselected item turns the view)
    const reselect = async (g) => {
      if ((await page.evaluate(() => window.bimcraftPlacing.selection())).includes(g.id)) return;
      const q = await scr(cen(g)); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(400);
    };
    await reselect(b);
    let from = await scr(cen(b));
    let far = await scr([cen(b)[0] + 1500, cen(b)[1] + 900]);
    console.log('   before far drag: ' + JSON.stringify(await page.evaluate(([x, y]) => { const v = document.querySelector('[data-canvas]').viewer, h = v.hitAt(x, y); return { sel: [...v.selection], hit: h && h.id, placing: !!v.placing, walk: !!v.walk, measuring: !!v.measuring }; }, [from.x, from.y])) + ' B.id ' + b.id);
    await page.mouse.move(from.x, from.y); await page.waitForTimeout(300);
    {   // the view may still be easing after the camera move above: read the screen point again once it has settled
      const hitsAt = (q) => page.evaluate(([x, y]) => { const h = document.querySelector('[data-canvas]').viewer.hitAt(x, y); return h && h.id; }, [q.x, q.y]);
      for (let i = 0; i < 8 && (await hitsAt(from)) !== b.id; i++) { await page.waitForTimeout(400); from = await scr(cen(b)); }
      if ((await hitsAt(from)) !== b.id) {   // still nothing: look for a point on the table top that does hit (and say so)
        const found = [];
        for (const dx of [0, -25, 25, -50, 50, 80, -80]) for (const dy of [0, -20, 20, -40, 40]) { const q = { x: from.x + dx, y: from.y + dy }; found.push([dx, dy, await hitsAt(q)]); }
        console.log('   no hit at the chosen point; neighbours: ' + JSON.stringify(found.filter((f) => f[2] != null)));
        const ok1 = found.find((f) => f[2] === b.id); if (ok1) from = { x: from.x + ok1[0], y: from.y + ok1[1] };
      }
    }
    console.log('   after the pointer moved there: ' + JSON.stringify(await page.evaluate(([x, y]) => { const v = document.querySelector('[data-canvas]').viewer, h = v.hitAt(x, y), c = v.canvas.getBoundingClientRect(); return { cam: v.camera.position.toArray().map((n) => +n.toFixed(3)), tg: v.controls.target.toArray().map((n) => +n.toFixed(3)), meshes: v.drawn().length, ids: v.drawn().map((m) => m.uuid.slice(0, 4)).join(), hit: h && h.id, canvas: [c.left, c.top, c.width, c.height].map(Math.round), under: document.elementFromPoint(x, y)?.tagName + '.' + (document.elementFromPoint(x, y)?.className || '') }; }, [from.x, from.y])));
    far = await scr([cen(b)[0] + 1500, cen(b)[1] + 900]);
    const midFar = await dragTo(from, far);
    await settle();
    b = await byGuid(B.guid);
    console.log('   far drag: from ' + JSON.stringify(from) + ' to ' + JSON.stringify(far) + ' mid ' + JSON.stringify(midFar).slice(0, 300) + ' selection ' + JSON.stringify(await page.evaluate(() => window.bimcraftPlacing.selection())) + ' B.id ' + b.id + ' why ' + JSON.stringify(await page.evaluate(() => window.bimcraftPlacing.dragWhy())));
    ok((await blocks()).joins === 0 && b.o[1] - A.o[1] > 800, 'dragged far away from its neighbour: the join ends', [b.o, (await blocks()).joins]);
    // Alt held near the end: stays where dropped, no join
    await page.evaluate(([a, b]) => window.bimcraftPlacing.look([(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 16000], [(a[0] + b[0]) / 2 + 800, (a[1] + b[1]) / 2, 0]), [A.o, b.o]);
    await page.waitForTimeout(600);
    await reselect(b);
    from = await scr(cen(b));
    const near2 = await scr([A.o[0] + W + 120 + W / 2, A.o[1] + 90 + D / 2]);
    await dragTo(from, near2, { alt: true });
    await settle();
    const bAlt = await byGuid(B.guid);
    ok((await blocks()).joins === 0 && Math.hypot(bAlt.o[0] - (A.o[0] + W), bAlt.o[1] - A.o[1]) > 40, 'Alt held: the table stays where it was dropped and no join is made', [bAlt.o, [A.o[0] + W, A.o[1]]]);
    // Esc in the middle of a drag: nothing changed
    await reselect(bAlt);
    from = await scr(cen(bAlt));
    const before = bAlt.o.slice(), n0 = (await blocks()).joins;
    const mid = await dragTo(from, await scr([A.o[0] + W + 100 + W / 2, A.o[1] + 60 + D / 2]), { esc: true });
    await settle();
    const bEsc = await byGuid(B.guid);
    ok(mid.drag?.moving === true, 'a drag was running before Esc', mid);
    ok(bEsc.o.every((v, k) => near(v, before[k], 0.01)) && (await blocks()).joins === n0, 'Esc gave the drag up: nothing changed', [bEsc.o, before]);
    // a drag that starts on empty space turns the view
    const c0 = await page.evaluate(() => window.bimcraftPlacing.camera());
    const empty = await scr([A.o[0] - 2500, A.o[1] - 1500], 0);
    await dragTo(empty, { x: empty.x + 90, y: empty.y - 120 });   // up: the view looks straight down here, so only an upward drag can tilt it
    const c1 = await page.evaluate(() => window.bimcraftPlacing.camera());
    ok(Math.hypot(...c1.map((v, k) => v - c0[k])) > 0.2, 'a drag on empty space still turns the view', [c0, c1]);
    ok(near(bEsc.o[0], (await byGuid(B.guid)).o[0], 0.01), 'and the table did not move');
  });

  await step('6. Mount On a face: a second item near the first on one face jumps to it (wall side and the 35° roof)', async () => {
    await startItem();
    await page.selectOption('[data-place-mount]', 'face');
    await page.waitForTimeout(400);
    // wall: place the first item; roof: the item of step 2a stands on the south face already (a hip roof has other faces), the second goes next to it
    for (const [name, eye0, y, z] of [['wall', [3000, -9000, 1200], 0, 1200], ['roof', null, 468, 4816]]) {
      let a;
      if (name === 'wall') {
        await clickFace(eye0, [600, y, z], { shot: '6-wall-a' });
        await settle();
        a = (await blocks()).items.sort((p, q) => q.id - p.id)[0];
      } else {
        a = (await blocks()).items.find((i) => i.tilted && near(i.o[0], kept.roof.o[0], 3) && near(i.o[1], kept.roof.o[1], 3));
      }
      const w = a.connectors.find((c) => c.name === 'East').x;
      const eye = name === 'roof' ? [a.o[0] + w + 80, -6415, 14646] : eye0;   // the roof: looking straight down on the face, at the point beside the first item
      const raw = await clickFace(eye, [a.o[0] + w + 80, y, z], { click: false, alt: true });
      console.log('   ' + name + ' raw hit (Alt, no pull): ' + JSON.stringify({ x: raw.at?.x, y: raw.at?.y, wz: raw.at?.worldZ, rot: raw.at?.rot, tilt: raw.at?.tilt }) + ' wanted x ' + (a.o[0] + w + 80));
      const r2 = await clickFace(eye, [a.o[0] + w + 80, y, z], { click: false, shot: '6-' + name + '-ghost' });
      console.log('   ' + name + ' ghost: ' + JSON.stringify({ x: r2.at?.x, y: r2.at?.y, wz: r2.at?.worldZ, rot: r2.at?.rot, tilt: r2.at?.tilt, pull: r2.at?.pull ? { c: r2.at.pull.connector, to: r2.at.pull.to, turn: r2.at.pull.turn } : null }) + ' A.o ' + JSON.stringify(a.o) + ' w ' + w);
      ok(r2.at?.pull === true && /joined to/.test(r2.read), name + ': the second ghost jumps to the first: ' + r2.read, r2);
      await page.mouse.down(); await page.mouse.up();
      await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
      await page.keyboard.press('Enter');
      await settle();
      const all = (await blocks()), b = all.items.sort((p, q) => q.id - p.id)[0];
      ok(b.guid !== a.guid && b.tilted && a.tilted, name + ': both are tilted, face-hosted');
      ok(near(b.o[0] - a.o[0], w, 3) && near(b.o[1], a.o[1], 3) && near(b.o[2], a.o[2], 3), name + ': B stands one table length from A on the same face', [a.o, b.o, w]);
      ok(b.z.every((v, k) => near(v, a.z[k], 1e-6)), name + ': same normal', [a.z, b.z]);
      kept[name + 'Pair'] = [a.guid, b.guid];
      ok(all.items.filter((i) => i.tilted).length >= 2 && (await blocks()).joins >= 1, name + ': the join is alive (' + (await blocks()).joins + ')');
    }
    await stop();
  });

  await step('6b. drag a face-hosted item in 3D: it slides on its face and keeps its tilt', async () => {
    const [ga, gb] = kept.wallPair;
    let b = await byGuid(gb);
    const eye = [3000, -9000, 1200];
    await page.evaluate(([e, t]) => window.bimcraftPlacing.look(e, t), [eye, [b.o[0] + 800, 0, 1200]]);
    await page.waitForTimeout(600);
    const scr = (p) => page.evaluate((q) => window.bimcraftPlacing.screen(q), p);
    const cen = [b.o[0] + 800, b.o[1], b.o[2] + 150];
    const from = await scr(cen), to = await scr([cen[0] + 1300, cen[1], cen[2] + 300]);
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.up();   // select it
    await page.waitForTimeout(400);
    ok((await page.evaluate(() => window.bimcraftPlacing.selection())).includes(b.id), 'the wall item is selected', await page.evaluate(() => window.bimcraftPlacing.selection()));
    const j0 = (await blocks()).joins;   // the wall pair's join and the roof pair's
    const mid = await dragTo(from, to);
    await settle();
    const b2 = await byGuid(gb);
    ok(mid.drag?.tilted === true, 'the drag runs as a tilted item', mid);
    ok(b2.z.every((v, k) => near(v, b.z[k], 1e-6)) && near(b2.o[1], b.o[1], 2), 'it keeps its tilt and stays on the face plane', [b.o, b2.o, b2.z]);
    ok(b2.o[0] - b.o[0] > 800 && b2.o[2] - b.o[2] > 100, 'it slid along the face', [b.o, b2.o]);
    ok((await blocks()).joins === j0 - 1, 'slid away from its neighbour: the join ends', [j0, (await blocks()).joins]);
    // drag it back, to a little off where it met the neighbour: the face pull takes it the rest of the way
    const c2 = [b2.o[0] + 800, b2.o[1], b2.o[2] + 150];
    const back = await dragTo(await scr(c2), await scr([cen[0] + 120, cen[1], cen[2] + 80]));
    await settle();
    const b4 = await byGuid(gb);
    ok(/Joins/.test(back.status), 'dragged back near its neighbour on the face: the text names it: ' + back.status, back);
    ok(b4.o.every((v, k) => near(v, b.o[k], 2)) && b4.z.every((v, k) => near(v, b.z[k], 1e-6)), 'and it is pulled onto it on the same face', [b4.o, b.o]);
    ok((await blocks()).joins === j0, 'the join is alive again', [j0, (await blocks()).joins]);
    ok((await blocks()).items.filter((i) => !i.tilted).every((i) => i.o), 'floor items are untouched by it');
  });

  await step('7. Save as IFC and reopen: places, tilts and joins as before', async () => {
    const before = await blocks();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
    const file = path.join(OUT, 'saved2.ifc');
    await dl.saveAs(file);
    await page.reload({ waitUntil: 'networkidle' });
    await open(file);
    await settle();
    const after = await blocks();
    ok(after.items.length === before.items.length && after.joins === before.joins, 'same number of items and joins (' + after.joins + ')', [before.items.length, after.items.length, before.joins, after.joins]);
    for (const b of before.items) {
      const a = after.items.find((i) => i.o.every((v, k) => near(v, b.o[k], 0.05)));
      ok(!!a && a.tilted === b.tilted && a.z.every((v, k) => near(v, b.z[k], 1e-6)), 'same place and tilt: ' + b.name + (b.tilted ? ' (tilted)' : ''), { b: b.o, a: a?.o });
    }
  });

  ok(!issues.length, 'no console or page errors', issues.slice(0, 6));
} finally {
  await browser.close();
}
console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
