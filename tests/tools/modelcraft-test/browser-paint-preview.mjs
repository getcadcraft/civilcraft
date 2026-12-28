#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-paint-preview.mjs — a color shown on the selection by resting on its swatch (0.16) on /lab/modelcraft: real pointer
 * and keys; pixels of the selected faces read after a draw; the file text and the undo stack compared before and after.
 *   tools/gpu-remote/run.sh --session mw1461 --lab --timeout 600 -- tools/modelcraft-test/browser-paint-preview.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/paint-preview');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const problems = [];
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); delete window.showSaveFilePicker; } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft);
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  return page;
};

try {
  const page = await open();
  console.log(await machine(page));
  const wait = (ms = 350) => page.waitForTimeout(ms);
  // a 20 m box as six loose faces, then (later) a component of one face placed twice
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k));
    const M = await import(key ? map[key] : '/assets/apps/modelcraft/dev/model.js');
    window.__M = M;
    const mc = window.modelcraft, S = 4;
    const P = (x, y, z) => [x * S, y * S, z * S];
    mc.model.change('box', (m) => {
      for (const q of [[[0,0,0],[0,1,0],[1,1,0],[1,0,0]], [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], [[1,1,0],[0,1,0],[0,1,1],[1,1,1]], [[0,1,0],[0,0,0],[0,0,1],[0,1,1]]]) M.addPolygon(m.root, q.map((p) => P(...p)));
      // every face turned outward (a paint shows on the front of a face)
      for (const f of m.root.faces.values()) {
        const pts = f.loops[0].map((v) => m.root.verts.get(v)), c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length), n = M.faceNormal(m.root, f);
        if (n.reduce((a, x, k) => a + x * (c[k] - 2), 0) < 0) for (const l of f.loops) l.reverse();
      }
    });
    mc.afterHistory();
  });
  await page.click('button:has-text("Extents")'); await wait(600);
  // the faces one can see from the view's eye, with a point in the middle of each
  const faces = await page.evaluate(() => {
    const mc = window.modelcraft, d = mc.model.root, eye = mc.cam.eye, out = [];
    for (const [id, f] of d.faces) {
      const pts = f.loops[0].map((v) => d.verts.get(v)), c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
      const mid = [2, 2, 2], n = c.map((x, k) => x - mid[k]);
      out.push({ id, c, seen: n.reduce((a, x, k) => a + x * (eye[k] - c[k]), 0) > 0 });
    }
    return out;
  });
  const seen = faces.filter((f) => f.seen);
  ok(faces.length === 6 && seen.length === 3, `a box of 6 faces, ${seen.length} seen`);
  const select = (ids) => page.evaluate((ids) => { window.modelcraft.host.setSel(ids.map((x) => ({ t: x[0], id: x[1] }))); }, ids);
  /** The pixel drawn at a world point. view.draw() in the same task, so a preview that is on is in it. */
  const pix = (p) => page.evaluate((p) => {
    const mc = window.modelcraft, gl = mc.ui.gl;
    mc.view.draw();
    const s = mc.cam.project(p), k = gl.width / gl.clientWidth;
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const g = c.getContext('2d'); g.drawImage(gl, Math.round(s[0] * k), Math.round(s[1] * k), 1, 1, 0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, p);
  const reddish = (c) => c[0] > c[1] * 1.6 && c[0] > c[2] * 1.6;
  const bluish = (c) => c[2] > c[0] * 1.6 && c[2] > c[1] * 1.2;
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 4);
  const on = () => page.evaluate(() => !!window.modelcraft.view.paintPv?.on);
  const snap = () => page.evaluate(() => { const mc = window.modelcraft, m = mc.model; return { file: JSON.stringify(mc.file()), undo: m.undoStack.length, redo: m.redoStack.length, label: m.undoStack.at(-1)?.label ?? null, dirty: m.dirty, title: document.title, btn: [...document.querySelectorAll('[data-act="undo"]')].map((b) => b.disabled).join() }; });
  const sw = (c) => `[data-palette] [data-paint="${c}"]`;
  const RED = '#c0392b', BLUE = '#2b5fbd';
  const colors = () => page.evaluate(() => [...window.modelcraft.model.root.faces.values()].map((f) => f.color || null));
  const away = () => page.mouse.move(400, 500);

  /** Open whatever folds the panel section a control is in, the way a person does: its heading button. */
  const reveal = async (sel) => {
    const info = await page.evaluate((s) => {
      const b = document.querySelector(s);
      if (!b) return 'missing';
      if (b.getClientRects().length) { b.scrollIntoView({ block: 'center' }); return 'shown'; }
      const chain = [];
      for (let e = b; e && chain.length < 9; e = e.parentElement) chain.push(e.tagName + '#' + e.id + '.' + e.className + (e.hidden ? '[hidden]' : '') + (getComputedStyle(e).display === 'none' ? '[none]' : ''));
      return chain.join(' < ');
    }, sel);
    if (info !== 'shown') console.log('  panel: ' + info);
    return info === 'shown';
  };
  if (!(await reveal('[data-palette] [data-paint="#c0392b"]'))) {
    const heads = await page.evaluate(() => [...document.querySelectorAll('[aria-expanded="false"], summary')].filter((e) => /colors|materials/i.test(e.textContent)).map((e) => { e.click(); return e.textContent.trim(); }));
    console.log('  opened: ' + heads.join(', '));
    await page.waitForTimeout(500);
    await reveal('[data-palette] [data-paint="#c0392b"]');
  }
  // 6. nothing selected: hovering shows the name only
  await select([]); await away(); await wait();
  const plain = await Promise.all(seen.map((f) => pix(f.c)));
  await page.hover(sw(RED)); await wait();
  ok(!(await on()), '6. nothing selected: no preview');
  ok(same(await pix(seen[0].c), plain[0]), '6. nothing selected: the view does not change');
  const name = await page.evaluate((s) => { const b = document.querySelector(s); return [b.getAttribute('aria-label'), b.title, b.dataset.tip || b.dataset.title || ''].join('|'); }, sw(RED));
  ok(name.split('|').includes('Red'), '6. the swatch names itself (' + name + ')');
  await away();

  // 1-3. two of the three seen faces selected
  await select([['f', seen[0].id], ['f', seen[1].id]]); await wait();
  const before = await snap(), tinted = await Promise.all(seen.map((f) => pix(f.c)));
  await page.hover(sw(RED)); await wait();
  const red = await Promise.all(seen.map((f) => pix(f.c)));
  await page.screenshot({ path: path.join(OUT, '01-red.png') });
  ok(await on() && reddish(red[0]) && reddish(red[1]), `1. the selected faces show red (${red[0]} / ${red[1]})`);
  ok(same(red[2], tinted[2]), `1. the third face does not change (${red[2]})`);
  const status = await page.evaluate(() => document.body.innerText.includes('Showing Red on the selection. Click to paint.'));
  ok(status, '1. the status line says what is shown');
  await page.hover(sw(BLUE)); await wait();
  const blue = await Promise.all(seen.map((f) => pix(f.c)));
  await page.screenshot({ path: path.join(OUT, '02-blue.png') });
  ok(bluish(blue[0]) && bluish(blue[1]) && same(blue[2], tinted[2]), `2. blue on the selected faces (${blue[0]})`);
  await away(); await wait();
  const back = await Promise.all(seen.map((f) => pix(f.c)));
  ok(!(await on()) && back.every((c, i) => same(c, tinted[i])), '2. off the palette: the box looks as before');
  const after = await snap();
  ok(after.file === before.file && after.undo === before.undo && after.redo === before.redo && after.label === before.label && after.dirty === before.dirty && after.title === before.title && after.btn === before.btn, `3. file text, undo (${after.undo} "${after.label}"), dirty (${after.dirty}) and title unchanged by hovering`);

  // 4. click paints; one undo takes it off and nothing else
  await page.hover(sw(BLUE)); await wait(); await page.click(sw(BLUE)); await wait();
  let cs = await colors();
  ok(!(await on()) && cs.filter((c) => c === BLUE).length === 2, `4. click: two faces are blue (${cs.filter(Boolean).length} painted)`);
  ok((await snap()).undo === before.undo + 1, '4. one undo step');
  await page.evaluate(() => { window.modelcraft.ui.over.focus(); });
  await page.keyboard.press('Control+z'); await wait();
  ok((await colors()).every((c) => !c) && (await snap()).undo === before.undo, '4. one Undo takes the paint off and nothing else');

  // 8. Ctrl+Z, a change of selection and a change of tool while a preview shows
  await select([['f', seen[0].id]]); await page.click(sw(RED)); await wait();
  await away(); await page.hover(sw(BLUE)); await wait();
  ok(await on(), '8. a preview is on');
  await page.keyboard.press('Control+z'); await wait();
  ok(!(await on()) && (await colors()).every((c) => !c), '8. Ctrl+Z: the preview is gone and the paint is undone');
  await select([['f', seen[0].id]]); await away(); await page.hover(sw(BLUE)); await wait();
  await select([['f', seen[1].id]]); await wait();
  const s8 = [await on(), await pix(seen[0].c), await pix(seen[1].c), await colors(), await page.evaluate(() => window.modelcraft.host.sel.map((x) => x.id).join())];
  ok(!s8[0] && !bluish(s8[1]) && !bluish(s8[2]), '8. changing the selection ends the preview ' + JSON.stringify(s8));
  await away(); await page.hover(sw(BLUE)); await wait();
  await page.evaluate(() => window.modelcraft.tools.set('line')); await wait();
  ok(!(await on()) && (await colors()).every((c) => !c), '8. switching tools ends the preview');
  await page.evaluate(() => window.modelcraft.tools.set('select'));

  // 5. keyboard: focus by Tab previews, Tab moves it, Esc clears and keeps the selection
  await select([['f', seen[0].id]]); await away(); await wait();
  await page.focus(sw(RED));
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await wait();
  ok(await on() && reddish(await pix(seen[0].c)), '5. focus by key shows the color');
  await page.keyboard.press('Tab'); await wait();
  const nextName = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  const c2 = await pix(seen[0].c);
  ok(await on() && !same(c2, red[0]), `5. Tab to ${nextName}: the preview follows (${c2})`);
  await page.keyboard.press('Escape'); await wait();
  const selN = await page.evaluate(() => window.modelcraft.host.sel.length);
  ok(!(await on()) && selN === 1, `5. Esc clears the preview and keeps the selection (${selN})`);

  // 7. a material swatch
  await away();
  const matSel = '[data-matlib] [data-paint="mat:brick-red"], [data-matlib] [data-paint^="mat:brick"]';
  await page.evaluate((s) => { const b = document.querySelector(s); for (let e = b; e; e = e.parentElement) { if (e.tagName === 'DETAILS') e.open = true; if (e.hidden) e.hidden = false; } const sec = b?.closest('section'); const h = sec?.querySelector('[aria-expanded="false"]'); if (h) h.click(); b?.scrollIntoView({ block: 'center' }); }, matSel);
  await wait();
  const brick = page.locator(matSel).first();
  const m0 = await pix(seen[0].c);
  await brick.hover(); await wait(1200);
  const m1 = await pix(seen[0].c);
  await page.screenshot({ path: path.join(OUT, '03-brick.png') });
  ok(await on() && !same(m0, m1), `7. ${await brick.getAttribute('data-paint')} shows on the selection (${m0} → ${m1})`);
  await away(); await wait();

  // the default (no color) swatch on a painted face; My colors go through the same swatch()
  await select([['f', seen[0].id]]); await page.click(sw(RED)); await wait(); await away();
  await page.hover('[data-palette] [data-paint="default"]'); await wait();
  ok(await on() && !reddish(await pix(seen[0].c)) && (await colors()).includes(RED), 'Default previews no color; the face keeps its paint in the model');
  await away(); await wait();
  ok(reddish(await pix(seen[0].c)) || (await colors()).includes(RED), 'and is red again after');

  // 9. Ctrl+S while hovering: the saved file has no preview color
  await page.hover(sw(BLUE)); await wait();
  ok(await on(), '9. a preview is on');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  ok(!text.toLowerCase().includes(BLUE) && text.toLowerCase().includes(RED), `9. ${dl.suggestedFilename()}: the painted red, no preview blue`);
  const p2 = await open();
  const got = await p2.evaluate((f) => { const mc = window.modelcraft; mc.model.load(JSON.parse(f)); return [...mc.model.root.faces.values()].map((x) => x.color || null).filter(Boolean); }, text);
  ok(got.length === 1 && got[0] === RED, `9. reloaded: ${JSON.stringify(got)}`);
  await p2.close();

  // a component placed twice: only the selected copy shows it
  const two = await page.evaluate(() => {
    const mc = window.modelcraft, M = window.__M, at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, -6, 0, 1];
    let ids, def;
    mc.model.change('two copies', (m) => { def = m.newDef('component', 'plate'); M.addPolygon(def, [[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0]]); ids = [m.place(m.root, def.id, at(0)), m.place(m.root, def.id, at(5))]; });
    mc.afterHistory();
    return ids;
  });
  await page.click('button:has-text("Extents")'); await wait(600);
  await select([['i', two[0]]]); await away(); await wait();
  const A = [1.5, -4.5, 0], B = [6.5, -4.5, 0], a0 = await pix(A), b0 = await pix(B), s2 = await snap();
  await page.hover(sw(RED)); await wait();
  const a1 = await pix(A), b1 = await pix(B);
  await page.screenshot({ path: path.join(OUT, '04-copy.png') });
  ok(reddish(a1) && !same(a0, a1) && same(b0, b1), `a component copy: the selected one shows red (${a1}), the other does not (${b1})`);
  ok((await snap()).file === s2.file, 'the component is unchanged in the file');
  await away(); await wait();

  // size: the time to build a preview, and the limit
  const times = await page.evaluate(async () => {
    const mc = window.modelcraft, M = window.__M, map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = (n) => { const k = Object.keys(map).find((x) => new RegExp('/modelcraft/dev/' + n + '\\.js').test(x)); return k ? map[k] : '/assets/apps/modelcraft/dev/' + n + '.js'; };
    const { paintPreviewPlan } = await import(url('paint-preview-plan'));
    const { Mesh } = await import(url('mesh'));
    const out = [];
    const mesh = (nx, ny) => {
      const pts = [], fs = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push([i / 50, j / 50 + 10, 0]);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; fs.push([a, a + 1, a + nx + 2, a + nx + 1]); }
      return Mesh.fromLists(pts, fs);
    };
    const run = (name, make) => {
      let iid;
      mc.model.change(name, (m) => { const def = make(m); iid = m.place(m.root, def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
      mc.host.setSel([{ t: 'i', id: iid }]); mc.view.draw();
      const t0 = performance.now(), plan = paintPreviewPlan(mc.model, [], mc.host.sel, '#c0392b');
      const started = mc.view.paintPv.start(plan, () => true);
      const built = performance.now() - t0; mc.view.draw();
      out.push({ name, faces: plan.n ?? plan.over, over: !!plan.over, started, ms: Math.round(built) });
      mc.view.paintPv.drop();
    };
    run('mesh 19,900', (m) => m.newMeshDef(mesh(199, 100), 'a'));
    run('mesh 20,200', (m) => m.newMeshDef(mesh(202, 100), 'b'));
    run('faces 2,000', (m) => { const d = m.newDef('group', 'c'); for (let i = 0; i < 2000; i++) M.addPolygon(d, [[i % 50, Math.floor(i / 50) + 20, 0], [i % 50 + 0.8, Math.floor(i / 50) + 20, 0], [i % 50 + 0.8, Math.floor(i / 50) + 20.8, 0]]); return d; });
    return out;
  });
  console.log('  timing ' + JSON.stringify(times));
  ok(times[0].started && !times[0].over, `19,900 faces previews (${times[0].ms} ms)`);
  ok(times[1].over && !times[1].started, '20,200 faces: no preview');
  ok(times[2].started, `2,000 modeled faces preview (${times[2].ms} ms)`);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  console.log(e.stack || e);
  fail++;
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
