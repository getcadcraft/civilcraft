#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-refpic-pc.mjs: 0.14 MW.206: reference pictures in the real page (/lab/partcraft, headless Chromium, by clicks): add from the
 * Views menu, scale by two clicks and a typed distance, sketch over it and extrude, straighten a slanted sheet by four corners, save and
 * reopen, STL and drawing without the picture, a picture on a picked face, paste, undo. Steps of docs/market-builds/MW.206.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-refpic-pc.mjs [--state file] [--out dir]
 *   PC_EXACT=0 PC_ADDON=1 node …     the same with the Exact Solids add-on on
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const R = await import(path.join(REPO, 'lib/refpic/refpic.js'));
  const pics = () => pc(() => window.partcraft.refpics.pics().map(({ data, ...p }) => p));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; cam.updateMatrixWorld(); const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const clickAt = async (w) => { const [x, y] = await screenOf(w); await page.mouse.click(x, y); await page.waitForTimeout(120); };
  const menu = async (cmd) => { await page.click('[data-views-menu] > summary'); await page.click(`[data-cmd="${cmd}"]`); await page.waitForTimeout(200); };
  const addFile = async (f) => { const n = (await pics()).length; await page.setInputFiles('[data-refpic-file]', f); await page.waitForFunction((n) => window.partcraft.refpics.pics().length === n + 1, n, { timeout: 20000 }); await page.waitForFunction(() => window.partcraft.refpics.group.children.every((m) => m.material.map), null, { timeout: 20000 }); await page.waitForTimeout(250); };
  const row = (id, key) => `[data-refpic-row="${id}"] [data-refpic="${key}"]`;
  const typeIn = async (values) => { await page.waitForSelector('dialog[open] [data-refpic-input]'); for (const [k, v] of Object.entries(values)) await page.fill(`dialog[open] [data-refpic-input="${k}"]`, v); await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(300); };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const lookDown = async () => { await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(250); };
  const savePng = (name, url) => { const f = path.join(OUT, name); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); return f; };

  // a 400 x 300 plan with two marks 200 px apart, and a "photo" of a 210 x 297 sheet seen at a slant
  const plan = savePng('refpic-plan.png', await pc(() => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d');
    g.fillStyle = '#ffe9a8'; g.fillRect(0, 0, 400, 300); g.strokeStyle = '#1b3a8a'; g.lineWidth = 6; g.strokeRect(3, 3, 394, 294);
    g.fillStyle = '#c00000'; for (const x of [100, 300]) { g.beginPath(); g.arc(x, 150, 7, 0, 7); g.fill(); }
    return c.toDataURL('image/png');
  }));
  const quad = [[170, 60], [440, 90], [520, 420], [90, 390]];
  const Hinv = R.homography(quad, [[0, 0], [210, 0], [210, 297], [0, 297]]);
  const photo = savePng('refpic-photo.png', await pc((H) => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 450; const g = c.getContext('2d'); const d = g.createImageData(600, 450);
    for (let y = 0; y < 450; y++) for (let x = 0; x < 600; x++) {
      const w = H[6] * x + H[7] * y + H[8], u = (H[0] * x + H[1] * y + H[2]) / w, v = (H[3] * x + H[4] * y + H[5]) / w, o = (y * 600 + x) * 4;
      const col = u < 0 || v < 0 || u > 210 || v > 297 ? [60, 60, 60] : u < 14 || v < 14 || u > 196 || v > 283 ? [20, 160, 40] : [245, 245, 245];
      d.data.set([...col, 255], o);
    }
    g.putImageData(d, 0, 0); return c.toDataURL('image/png');
  }, Hinv));

  console.log('\n== 1. add a PNG from the Views menu');
  await menu('view-refpics');
  await page.waitForSelector('[data-refpic-panel]');
  ok(await page.locator('[data-refpic-none]').count() === 1, 'the panel opens and says there are no pictures yet');
  await addFile(plan);
  let L = await pics();
  ok(L.length === 1 && L[0].iw === 400 && L[0].ih === 300 && L[0].name === 'refpic-plan', 'the PNG is added at 400 x 300 px');
  ok(Math.abs(L[0].plane.n[1] - 1) < 1e-12 && dist(L[0].plane.o, [0, 0, 0]) < 1e-12, 'on the Top plane');
  const mat = await pc(() => { const m = window.partcraft.refpics.group.children[0]; return { op: m.material.opacity, tr: m.material.transparent, dw: m.material.depthWrite, vis: m.visible && m.parent.visible, y: [...m.geometry.attributes.position.array].filter((_, i) => i % 3 === 1) }; });
  ok(mat.vis && mat.tr && !mat.dw && mat.op < 1 && mat.y.every((v) => Math.abs(v) < 1e-9), `see-through quad in the plane (opacity ${mat.op})`);
  await shot('refpic-1-added');

  console.log('\n== 2. scale from two clicks and 50');
  await lookDown();
  const id = L[0].id;
  const full = async () => ({ ...(await pics()).find((p) => p.id === id) });
  let p = await full();
  await page.click(row(id, 'scale'));
  await clickAt(R.picToWorld(p, 100, 150));
  ok(await page.locator('[data-refpic-mark]').count() === 1, 'the first click is marked');
  await clickAt(R.picToWorld(p, 300, 150));
  await typeIn({ distance: '50' });
  p = await full();
  const sep = dist(R.picToWorld(p, 100, 150), R.picToWorld(p, 300, 150));
  ok(Math.abs(sep - 50) < 0.5, `the two marks are ${sep.toFixed(3)} mm apart (screen pixels)`);
  ok(await page.locator('[data-refpic-mark]').count() === 0 && (await pc(() => window.partcraft.part.features.length)) === 0, 'the clicks made nothing in the part and the click marks are gone');
  await pc(() => { window.partcraft.view.view('top'); });
  await shot('refpic-2-scaled');

  console.log('\n== 3. sketch on the Top plane over it, extrude');
  await page.locator('[data-tree]').getByText('Top plane').first().click();
  await page.click('.pc-tools [data-cmd="sketch"]');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await page.waitForTimeout(400);
  p = await full();
  const inSketch = (w) => pc((w) => { const pc0 = window.partcraft, e = pc0.editor; const f = { x: [1, 0, 0], y: [0, 0, -1] }; const uv = [w[0] * f.x[0] + w[2] * f.x[2], w[0] * f.y[0] + w[2] * f.y[2]]; const [x, y] = e.toScreen(uv); const r = e.canvas.getBoundingClientRect(); return { x: r.left + x, y: r.top + y, cx: x, cy: y }; }, w);
  const A = R.picToWorld(p, 100, 150), B = R.picToWorld(p, 300, 150), sa = await inSketch(A), sb = await inSketch(B);
  const px = await pc(([a, b]) => { const e = window.partcraft.editor, g = e.canvas.getContext('2d'), d = window.devicePixelRatio || 1; return [a, b].map((q) => [...g.getImageData(Math.round(q.cx * d), Math.round((q.cy - 2) * d), 1, 1).data]); }, [sa, sb]);
  ok(px.every((c) => c[3] > 100 && c[0] > 150 && c[1] < 80), 'the red marks are drawn under the sketch where the picture puts them: ' + JSON.stringify(px));
  ok(await pc(() => window.partcraft.refpics.group.children[0].visible === false), 'the 3D quad steps aside while its plane is sketched on (not drawn twice)');
  await pc(() => window.partcraft.editor.setTool('line'));
  await page.mouse.click(sa.x, sa.y); await page.mouse.click(sb.x, sb.y); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const line = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'), sk = f.sketch, l = sk.entities.find((e) => e.type === 'line'); const pt = (i) => sk.entities.find((e) => e.id === i); return l ? Math.hypot(pt(l.p2).x - pt(l.p1).x, pt(l.p2).y - pt(l.p1).y) : null; });
  ok(line !== null && Math.abs(line - 50) < 1, `a line drawn from mark to mark is ${line?.toFixed(3)} mm long`);
  await shot('refpic-3-sketch');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  await pc(() => window.partcraft.editor.setTool('rect'));
  const c1 = await inSketch(R.picToWorld(p, 220, 60)), c2 = await inSketch(R.picToWorld(p, 360, 240));   // clear of the panel
  await page.mouse.click(c1.x, c1.y); await page.mouse.click(c2.x, c2.y); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await shot('refpic-3-rect');
  await pc(() => window.partcraft.exitSketch());
  await page.waitForTimeout(200);
  ok(await pc(() => window.partcraft.refpics.group.children[0].visible === true), 'sketch finished: the picture is back in the 3D view');
  await page.click('.pc-tools [data-cmd="extrude"]');
  await built(); await page.waitForTimeout(400);
  const solid = await pc(() => { const r = window.partcraft.regen; return { v: r.stats.volume, bb: r.stats.bbox }; });
  const bx = solid.bb.max[0] - solid.bb.min[0], by = solid.bb.max[1] - solid.bb.min[1], bz = solid.bb.max[2] - solid.bb.min[2];
  ok(solid.v > 0 && Math.abs(solid.v - bx * by * bz) < 1e-3 * solid.v, `the solid is the block drawn and nothing more (${bx.toFixed(2)} x ${by.toFixed(2)} x ${bz.toFixed(2)} mm)`);
  await pc(() => window.partcraft.view.view('iso'));
  await shot('refpic-3-extruded');

  console.log('\n== 6. a picture on a picked flat face');
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(250);
  const topY = solid.bb.max[1];
  await page.keyboard.press('Escape');
  await clickAt([solid.bb.min[0] + bx * 0.7, topY, solid.bb.min[2] + bz * 0.7]);
  ok(await pc(() => window.partcraft.pick?.kind === 'face' && window.partcraft.pick.flat), 'the top face is picked');
  await addFile(plan);
  L = await pics();
  const onFace = L[1];
  ok(Math.abs(onFace.plane.n[1] - 1) < 1e-9 && Math.abs(onFace.plane.o[1] - topY) < 1e-6, `the second picture lies on that face (height ${onFace.plane.o[1]})`);
  const onTop = R.corners({ ...onFace }).every((c) => c[0] > solid.bb.min[0] - 1e-6 && c[0] < solid.bb.max[0] + 1e-6 && c[2] > solid.bb.min[2] - 1e-6 && c[2] < solid.bb.max[2] + 1e-6);
  ok(onTop, `fitted inside the face (${onFace.width.toFixed(2)} x ${R.heightOf(onFace).toFixed(2)} mm on ${bx.toFixed(0)} x ${bz.toFixed(0)})`);
  ok(await pc(() => !window.partcraft.pick), "the face's selection tint is gone, so the picture shows");
  await pc(() => window.partcraft.view.view('iso')); await page.mouse.move(1100, 850); await page.waitForTimeout(400);
  // what is on the screen at the middle of the face's picture: the plan's yellow, not the solid's grey
  const mid = await screenOf(R.picToWorld(onFace, 200, 90));
  const onScreen = await pc(([x, y]) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), g = v.renderer.getContext(), k = v.canvas.width / r.width, px = new Uint8Array(4); v.renderNow(); g.readPixels(Math.round((x - r.left) * k), Math.round(v.canvas.height - (y - r.top) * k), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return [...px]; }, mid);
  ok(onScreen[0] > 180 && onScreen[0] - onScreen[2] > 30, 'the picture is drawn on the face: ' + onScreen.join());
  await shot('refpic-6-face');

  console.log('\n== hide, lock, undo, paste');
  await page.click(row(onFace.id, 'hide')); await page.waitForTimeout(150);
  ok((await pics())[1].hidden && await pc((i) => !window.partcraft.refpics.group.children.find((m) => m.userData.refpic === i).visible, onFace.id), 'Hide: not drawn');
  await page.click(row(onFace.id, 'lock')); await page.waitForTimeout(150);
  ok(await page.locator(row(onFace.id, 'scale')).isDisabled() && await page.locator(row(onFace.id, 'delete')).isDisabled(), 'Lock: scale and delete are off');
  await page.click(row(onFace.id, 'lock')); await page.waitForTimeout(150);
  await page.click(row(onFace.id, 'delete')); await page.waitForTimeout(200);
  ok((await pics()).length === 1, 'the small x deletes it');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  ok((await pics()).length === 2, 'Ctrl+Z brings it back');
  await page.click(row(onFace.id, 'delete')); await page.waitForTimeout(200);
  await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE });
  await pc(async () => { const blob = await new Promise((done) => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 30, 40); c.toBlob(done, 'image/png'); }); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); });
  await page.mouse.click(5, 450);
  await page.locator('[data-gl]').focus().catch(() => {});
  await page.keyboard.press('Control+v'); await page.waitForTimeout(800);
  L = await pics();
  ok(L.length === 2 && L[1].iw === 60 && L[1].ih === 40, 'Ctrl+V adds the picture on the clipboard: ' + L.map((x) => x.name).join(', '));
  if (L.length === 2) { await page.click(row(L[1].id, 'delete')); await page.waitForTimeout(200); }

  console.log('\n== 4. straighten a slanted sheet by its four corners');
  await page.selectOption('[data-refpic-plane]', 'front');
  await addFile(photo);
  L = await pics();
  const ph = L[L.length - 1];
  await pc(() => { const v = window.partcraft.view; v.view('front'); v.camera.zoom = 0.35; v.camera.updateProjectionMatrix(); v.panBy(0.2, 0); v.render(); }); await page.waitForTimeout(300);
  await page.click(row(ph.id, 'scale')); await page.keyboard.press('Escape');
  ok(await pc(() => window.partcraft.refpics.picking === null), 'Esc stops a command waiting for clicks');
  await page.click(row(ph.id, 'move'));
  await pc(() => window.partcraft.run('fillet')); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.mode === 'pick' && window.partcraft.refpics.picking === null), 'starting another tool stops it too');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.keyboard.press('Control+z'); await built(); await page.waitForTimeout(200);
  await page.click(row(ph.id, 'width')); await page.fill(row(ph.id, 'width'), '120'); await page.press(row(ph.id, 'width'), 'Tab'); await page.waitForTimeout(250);
  const ph2 = (await pics()).find((q) => q.id === ph.id);
  ok(ph2.width === 120, 'typed width 120 mm');
  await shot('refpic-4-slanted');
  await page.click(row(ph.id, 'straighten'));
  const covered = await page.evaluate((pts) => pts.filter(([x, y]) => !document.elementFromPoint(x, y)?.matches('[data-gl]')).length, await Promise.all(quad.map(([x, y]) => screenOf(R.picToWorld(ph2, x, y)))));
  ok(covered === 0, 'all four corners are in the view, clear of the small panel');
  for (const [x, y] of quad) await clickAt(R.picToWorld(ph2, x, y));
  await typeIn({ w: '210', h: '297' });
  const st = (await pics()).find((q) => q.id === ph.id);
  ok(st.angle === 0 && !st.flipV, 'level with the plane');
  ok(st.width === 210 && Math.abs(R.heightOf(st) - 297) < 1e-9, `it is 210 x ${R.heightOf(st).toFixed(2)} mm now (${st.iw} x ${st.ih} px)`);
  const colours = await pc(async (i) => {
    const q = window.partcraft.refpics.pics().find((p) => p.id === i);
    const img = new Image(); img.src = q.data; await img.decode();
    const c = document.createElement('canvas'); c.width = q.iw; c.height = q.ih; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const at = (fx, fy) => [...g.getImageData(Math.floor(fx * (q.iw - 1)), Math.floor(fy * (q.ih - 1)), 1, 1).data].slice(0, 3);
    return { border: [[0.03, 0.02], [0.97, 0.02], [0.97, 0.98], [0.03, 0.98]].map(([x, y]) => at(x, y)), inside: [[0.12, 0.09], [0.88, 0.09], [0.88, 0.91], [0.12, 0.91]].map(([x, y]) => at(x, y)) };
  }, ph.id);
  ok(colours.border.every((c) => c[1] > 120 && c[0] < 100) && colours.inside.every((c) => c[0] > 200 && c[2] > 200), 'the corners are square: the sheet\'s border sits at all four and its white just inside');
  await pc(() => { const v = window.partcraft.view; v.view('front'); v.camera.zoom = 0.2; v.camera.updateProjectionMatrix(); v.panBy(0.2, 0); v.render(); }); await page.waitForTimeout(300);
  await shot('refpic-4-straightened');

  console.log('\n== 5. save, reload, export');
  const before = await pics();
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text).version >= 9, 'the file says version ' + JSON.parse(text).version);
  const stl = () => pc(async () => { await window.partcraft.built(); const b = window.partcraft.exportBytes('stl'); const u = new Uint8Array(b.buffer || b); let s = 0; for (let i = 84; i < u.length; i++) s = (s * 31 + u[i]) >>> 0; return [u.length, s]; });
  const withPics = await stl();
  await pc(() => { window.partcraft.view.fit(); });
  await h.open();
  await page.waitForTimeout(800);
  await page.locator('dialog[open]').getByRole('button', { name: 'Discard all' }).click({ timeout: 3000 }).catch(() => {});   // the autosave's offer to recover
  ok((await pics()).length === 0, 'a fresh page has no pictures');
  await pc((t) => window.partcraft.openText(t, 'Refpic.partcraft.json'), text);
  await built(); await page.waitForTimeout(600);
  ok(JSON.stringify(await pics()) === JSON.stringify(before), 'reopened: the same pictures, in the same place and size');
  await page.waitForFunction(() => window.partcraft.refpics.group.children.length === 2 && window.partcraft.refpics.group.children.every((m) => m.visible), null, { timeout: 20000 });
  ok(true, 'both are drawn');
  await shot('refpic-5-reopened');
  await pc((t) => { const j = JSON.parse(t); delete j.refpics; delete j.refpicData; return window.partcraft.openText(JSON.stringify(j), 'Plain.partcraft.json'); }, text);
  await built(); await page.waitForTimeout(400);
  const without = await stl();
  ok(withPics.join() === without.join(), `STL is byte for byte the same with and without pictures (${withPics[0]} bytes)`);
  ok(await pc(() => window.partcraft.refpics.group.children.length === 0), 'the part without pictures shows none');
  await pc((t) => window.partcraft.openText(t, 'Refpic.partcraft.json'), text);
  await built(); await page.waitForTimeout(400);
  await pc(() => window.partcraft.enterDrawing()); await page.waitForTimeout(1500);
  const sheet = await pc(() => { const s = document.querySelector('[data-sheet]'); return { mode: window.partcraft.mode, images: s.querySelectorAll('image, img').length, data: s.innerHTML.includes('data:image'), shown: window.partcraft.refpics.group.visible, paths: s.querySelectorAll('path, line, polyline').length }; });
  ok(sheet.mode === 'drawing' && sheet.paths > 0 && sheet.images === 0 && !sheet.data && !sheet.shown, 'the drawing sheet has the part and no picture');
  await shot('refpic-5-drawing');
  await pc(() => window.partcraft.leaveDrawing()); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.refpics.group.visible), 'back from the drawing: shown again');

  const away = await pc(() => { const w = window.partcraft; const went = w.setWorkspace('simulation'); return { went, ws: w.workspace }; });
  await page.waitForTimeout(500);
  ok(away.ws === 'simulation' && await pc(() => !window.partcraft.refpics.group.visible && (document.querySelector('[data-refpic-panel]')?.hidden ?? true)), 'another workspace (Simulation): no picture and no panel');
  await pc(() => window.partcraft.setWorkspace('design')); await page.waitForTimeout(500);
  ok(await pc(() => window.partcraft.refpics.group.visible), 'back in Design: shown');
  await shot('refpic-7-design-again');
  await page.locator('[data-gl]').focus().catch(() => {});
  await page.keyboard.press('Control+k'); await page.waitForSelector('[data-palette] input, dialog[open] input[type="search"], dialog[open] input', { timeout: 5000 });
  await page.keyboard.type('reference pict'); await page.waitForTimeout(600);
  await shot('refpic-7-search');
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  ok(await pc(() => window.partcraft.refpics.open && !!document.querySelector('[data-refpic-panel]:not([hidden]) [data-refpic-row]')), 'the command search finds Reference pictures and opens the panel');

  // ---- MW.546: more picture formats, the kind read from the first bytes. Fixtures: PC_PIC_DIR (plan.bmp, plan.gif, plan.avif, plan.heic, fake.png)
  console.log('\n== 8. BMP, GIF, AVIF, HEIC and a text file named .png');
  const PD = process.env.PC_PIC_DIR || path.join(REPO, 'tmp/mw546-pics');
  const have = (n) => fs.existsSync(path.join(PD, n));
  await pc(() => window.partcraft.setWorkspace('design')); await page.waitForTimeout(400);
  if (!await pc(() => window.partcraft.refpics.open)) await menu('view-refpics');
  for (const [n, kind] of [['plan.bmp', 'BMP'], ['plan.gif', 'GIF'], ['plan.avif', 'AVIF']]) {
    if (!have(n)) { console.log('  skip ' + n + ' (no fixture in ' + PD + ')'); continue; }
    const before = (await pics()).length;
    await page.setInputFiles('[data-refpic-file]', path.join(PD, n));
    await page.waitForFunction((b) => window.partcraft.refpics.pics().length === b + 1, before, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(400);
    const L8 = await pics();
    ok(L8.length === before + 1 && L8.at(-1).iw === 400 && L8.at(-1).ih === 300, `${kind} file is added (400 x 300 px)`);
    await shot('refpic-8-' + kind.toLowerCase());
  }
  if (have('fake.png')) {
    const before = (await pics()).length;
    await page.setInputFiles('[data-refpic-file]', path.join(PD, 'fake.png')); await page.waitForTimeout(800);
    ok((await pics()).length === before, 'a text file named .png adds nothing');
    ok(/not a picture this app can read/.test(await page.evaluate(() => document.body.innerText)), 'and says which formats work');
  }
  if (have('plan.heic')) {
    const before = (await pics()).length;
    await page.setInputFiles('[data-refpic-file]', path.join(PD, 'plan.heic')); await page.waitForTimeout(1200);
    const after = (await pics()).length, said = /Save it as JPEG on the phone or computer first/.test(await page.evaluate(() => document.body.innerText));
    ok(after === before + 1 || (after === before && said), after === before + 1 ? 'HEIC read by this browser: added' : 'HEIC not readable here: nothing added, message says to save as JPEG');
    console.log('  HEIC in this browser: ' + (after === before + 1 ? 'shown' : 'refused'));
    await shot('refpic-8-heic');
  }

  if (process.env.PC_ADDON === '1') ok(await pc(() => window.partcraft.useExact === true || !!document.querySelector('[data-kernel]')?.textContent), 'kernel chip: ' + await pc(() => document.querySelector('[data-kernel]')?.textContent));
  const errs = h.problems.filter((x) => !/status of 429/.test(x));   // the Library's own rate limit
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try {
    if (process.env.PC_ADDON === '1') {
      await h.pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
      await h.open();
    }
    await run(h);
  } catch (err) { await h.failed(err); }
  await h.finish();
}
