#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-open-stop.mjs — /lab/modelcraft: a large OBJ / STL / PLY import and a large .modelcraft open show the shared card with Stop.
 * Stop leaves the model and the undo steps as they were and starts no second import; letting it run gives one undo step; the last
 * step has no Stop and says why; small files show no card. The files are made here.
 * STEP, .3dm, DXF and DWG (0.16) the same; small ones of each kind are read in the worker; a .modelcraft is parsed off the page.
 *   tools/gpu-remote/run.sh --session mw1230 --lab --timeout 600 -- tools/modelcraft-test/browser-open-stop.mjs [cad]   (cad: only the CAD files and the project)
 */
// gpu-with: public_html/assets/apps/partcraft/dev tools/partcraft-test/open-stop-files.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import * as GEN from '../partcraft-test/open-stop-files.mjs';

const ONLY = process.argv[2] === 'cad';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1230-mc-'));
const N = 400;   // a wavy N x N grid: 320,000 triangles
const Z = (i, j) => Math.sin(i / 17) * Math.cos(j / 23) * 20;
const P = (i, j) => [i, j, Z(i, j)];
const tris = [];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { tris.push([[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]); }
const file = (name, data) => { const f = path.join(DIR, name); fs.writeFileSync(f, data); return f; };
{
  const v = [], f = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) v.push('v ' + P(i, j).map((x) => (x / 1000).toFixed(5)).join(' '));
  const id = ([i, j]) => j * (N + 1) + i + 1;
  for (const t of tris) f.push('f ' + t.map(id).join(' '));
  file('big.obj', v.join('\n') + '\n' + f.join('\n') + '\n');
  const stl = Buffer.alloc(84 + tris.length * 50); stl.writeUInt32LE(tris.length, 80);
  tris.forEach((t, k) => t.forEach((c, n) => P(...c).forEach((x, a) => stl.writeFloatLE(x, 84 + k * 50 + 12 + n * 12 + a * 4))));
  file('big.stl', stl);
  // PLY is the quickest to read: a bigger grid (980,000 triangles), so its read is long enough for the card to open
  const M = 700, pv = [], pf = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) pv.push(P(i, j).map((x) => (x / 1000).toFixed(6)).join(' '));
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const a = j * (M + 1) + i; pf.push(`3 ${a} ${a + 1} ${a + M + 2}`, `3 ${a} ${a + M + 2} ${a + M + 1}`); }
  file('big.ply', `ply\nformat ascii 1.0\nelement vertex ${pv.length}\nproperty float x\nproperty float y\nproperty float z\nelement face ${pf.length}\nproperty list uchar int vertex_indices\nend_header\n` + pv.join('\n') + '\n' + pf.join('\n') + '\n');
  file('small.stl', (() => { const b = Buffer.from(stl.subarray(0, 84 + 12 * 50)); b.writeUInt32LE(12, 80); return b; })());
  file('broken.stl', Buffer.alloc(20));
}

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block', locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
const page = await ctx.newPage();
const problems = [];
let readerAt = '';   // where the lab serves the reader: beside the modules the page loaded
page.on('request', (q) => { const u = q.url(); if (!readerAt && /\/file-open-ui\.js/.test(u)) readerAt = new URL('./open-read.js', u).href; });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (/import in the worker failed/.test(m.text())) problems.push(m.text()); if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push(m.text()); });
try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log('machine: ' + await machine(page));
  // watches the card: what it showed, and (when asked) presses its Stop while the stage says Reading
  await page.evaluate(() => {
    window.__w = { log: [], said: [], stopAt: false, frames: 0 };
    const look = () => {
      const c = document.querySelector('#shell-busy-stack')?.firstElementChild; if (!c) return;
      const stage = c.querySelector('.shell-busy-stage')?.textContent || '', b = c.querySelector('[data-shell-busy-stop]'), stop = !!b && !b.hidden && !b.disabled;
      const line = stage + ' | stop ' + stop;
      if (window.__w.log.at(-1) !== line) window.__w.log.push(line);
      window.__w.title = c.textContent.replace(/\s+/g, ' ');
      if (window.__w.stopAt && /Reading/.test(stage) && stop) { window.__w.stopAt = false; window.__w.stoppedAt = Date.now(); b.click(); }
    };
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    // the status line's words as they come: a later background note must not hide the one asked about
    const line = window.modelcraft.ui.msg;
    new MutationObserver(() => window.__w.said.push(line.textContent)).observe(line, { childList: true, characterData: true, subtree: true });
    const tick = () => { window.__w.frames++; requestAnimationFrame(tick); }; tick();
  });
  const state = () => page.evaluate(() => { const m = window.modelcraft.model; const meshes = [...m.defs.values()].filter((d) => d.mesh); return { msg: window.modelcraft.ui.msg.textContent, meshes: meshes.length, faces: meshes.reduce((n, d) => n + d.mesh.faceCount, 0), top: m.root.insts.size, undo: m.undoStack.length }; });
  const reset = (stopAt = false) => page.evaluate((s) => { window.__w.log = []; window.__w.said = []; window.__w.title = ''; window.__w.stopAt = s; window.__w.frames = 0; window.modelcraft.ui.msg.textContent = ''; }, stopAt);
  const cardUp = () => page.evaluate(() => !!document.querySelector('#shell-busy-stack')?.firstElementChild);
  const msg = (re, ms = 90000) => page.waitForFunction((s) => window.__w.said.some((x) => new RegExp(s).test(x)), re.source, { timeout: ms });
  const said = (re) => page.evaluate((s) => window.__w.said.find((x) => new RegExp(s).test(x)) || window.__w.said.join(' || '), re.source);
  const closeAsk = async () => { await page.waitForTimeout(700); if (await page.evaluate(() => !!document.querySelector('dialog[open]'))) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); } };
  const imp = (name) => page.setInputFiles('[data-file-import]', path.join(DIR, name));

  // ---------------------------------------------------------------- CAD files (0.16)
  const BIG = [['step', () => GEN.step(70)], ['3dm', () => GEN.threedm(20, 60)], ['dxf', () => GEN.dxf(130)], ['dwg', () => GEN.dwg(200)]];
  for (const [ext, make] of BIG) {
    const name = 'big.' + ext;
    file(name, make());
    console.log('== ' + ext + ' (' + (fs.statSync(path.join(DIR, name)).size / 1048576).toFixed(1) + ' MB): Stop while reading');
    const before = await state();
    await reset(true); await imp(name);
    await msg(/Stopped: big|Could not/, 60000).catch(() => {});
    await page.waitForTimeout(3000);
    const s = await state(), w = await page.evaluate(() => window.__w);
    const stopped = await said(/Stopped|Could not/);
    ok(stopped.includes('Stopped: ' + name + ' was not opened. The model has not changed'), ext + ': says it was not opened', stopped + ' ' + JSON.stringify(w.log));
    ok(s.faces === before.faces && s.top === before.top && s.undo === before.undo && !await cardUp() && !await page.evaluate(() => !!document.querySelector('dialog[open]')), ext + ': objects and undo steps as they were, nothing arrives later', JSON.stringify([before, s]));
    ok(w.title.includes('Opening ' + name), ext + ': the card said Opening <file>', w.title);
    console.log('== ' + ext + ': again, to the end');
    await reset(false); const t0 = Date.now(); await imp(name);
    await page.waitForFunction(([u]) => !!document.querySelector('[data-drawing-import], [data-acis-import-quality]') || window.modelcraft.model.undoStack.length > u, [before.undo], { timeout: 150000 }).catch(() => {});
    const w2 = await page.evaluate(() => window.__w);
    ok(await page.evaluate(([u]) => !!document.querySelector('[data-drawing-import]') || window.modelcraft.model.undoStack.length > u, [before.undo]), ext + ': it opens after a Stop', await said(/Could not|faces/));
    ok(w2.log.some((l) => /Reading the file.*stop true/.test(l)), ext + ': Stop offered while reading', JSON.stringify(w2.log));
    console.log('   ' + (Date.now() - t0) + ' ms, ' + w2.frames + ' frames; card: ' + w2.log.join(' / '));
    await closeAsk();
    await page.waitForTimeout(3000);
    if ((await state()).undo > before.undo) await page.evaluate(() => window.modelcraft.model.undo());
    await page.waitForTimeout(1000);
  }
  console.log('== Esc on a STEP');
  { const before = await state(); await reset(false); await imp('big.step');
    await page.waitForFunction(() => /Reading/.test(document.querySelector('#shell-busy-stack .shell-busy-stage')?.textContent || ''), null, { timeout: 30000 });
    await page.keyboard.press('Escape'); await msg(/Stopped: big.step/, 30000).catch(() => {}); await page.waitForTimeout(3000);
    const s = await state(); ok(s.top === before.top && s.undo === before.undo && !await cardUp(), 'Esc is Stop', JSON.stringify(s)); }
  console.log('== small files of every kind are read by the worker');
  {
    const DAE = '<?xml version="1.0"?><COLLADA version="1.4.1"><asset><up_axis>Z_UP</up_axis></asset></COLLADA>';
    const small = [['step', 'a.step', GEN.step(2)], ['3dm', 'a.3dm', GEN.threedm(1, 2)], ['dxf', 'a.dxf', GEN.dxf(2)], ['dwg', 'a.dwg', GEN.dwg(2)], ['nas', 'a.nas', GEN.nas(2)],
      ['dae', 'a.dae', Buffer.from(DAE)], ['scene', 'a.off', Buffer.from('OFF\n3 1 0\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n')], ['model', 'a.modelcraft', Buffer.from('{"format":"modelcraft","defs":[]}')]];
    for (const [kind, name, bytes] of small) {
      const r = await page.evaluate(async ([k, n, b, at]) => {
        const M = await import(at);
        let onPage = false;
        try { const out = await M.readInWorker(k, Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), n, { onPage: () => { onPage = true; } }); return { onPage, keys: Object.keys(out) }; }
        catch (e) { return { onPage, error: e.code || e.message }; }
      }, [kind, name, bytes.toString('base64'), readerAt]);
      ok(!r.error && !r.onPage, name + ': read in the worker', JSON.stringify(r));
    }
    file('small.step', GEN.step(2));
    const was = await state(); await reset(false); await imp('small.step');
    await page.waitForFunction(([u]) => window.modelcraft.model.undoStack.length > u, [was.undo], { timeout: 30000 }).catch(() => {});
    ok((await state()).undo > was.undo && (await page.evaluate(() => window.__w.log.length)) === 0, 'a small STEP comes in with no card', JSON.stringify(await page.evaluate(() => window.__w.log)));
    await closeAsk(); await page.waitForTimeout(2000);
    await page.evaluate(() => window.modelcraft.model.undo());
  }

  for (const ext of ONLY ? [] : ['obj', 'stl', 'ply']) {
    console.log('== ' + ext + ': Stop while reading');
    const before = await state();
    await reset(true); const t0 = Date.now();
    await imp('big.' + ext);
    await msg(/Stopped: big|Could not|faces/);
    await page.waitForTimeout(4000);   // a second import started by mistake would show up here
    const s = await state(), w = await page.evaluate(() => window.__w);
    s.msg = await said(/Stopped|Could not|faces/);
    ok(w.said.every((x) => !/faces|Could not/.test(x)) && /Stopped: big\.\w+ was not opened\. The model has not changed/.test(s.msg), ext + ': the status line says it was not opened', s.msg);
    ok(s.meshes === before.meshes && s.top === before.top && s.undo === before.undo, ext + ': same objects, undo steps untouched', JSON.stringify([before, s]));
    ok(!await cardUp() && w.log.length && /Opening big\./.test(w.title), ext + ': the card said Opening <file> and is gone', JSON.stringify(w.log) + ' ' + w.title);
    console.log('   ' + (Date.now() - t0) + ' ms; card: ' + w.log.join(' / '));

    console.log('== ' + ext + ': to the end');
    await reset(false); const t1 = Date.now();
    await imp('big.' + ext);
    await page.waitForSelector('#shell-busy-stack [data-shell-busy-stop]', { timeout: 30000 }).catch(() => {});
    if (ext === 'obj') {
      const cam = () => page.evaluate(() => JSON.stringify(window.modelcraft.cam));
      const c0 = await cam(), up0 = await cardUp();
      const r = await page.evaluate(() => { const b = [...document.querySelectorAll('canvas')].map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: b.x, y: b.y, w: b.width, h: b.height }; });
      await page.mouse.move(r.x + r.w * 0.25, r.y + r.h * 0.75); await page.mouse.down({ button: 'middle' }); await page.mouse.move(r.x + r.w * 0.4, r.y + r.h * 0.85, { steps: 5 }); await page.mouse.up({ button: 'middle' });
      const c1 = await cam();
      console.log('   canvas ' + JSON.stringify(r) + ', under the pointer: ' + await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + ' ' + e.className; }, [r.x + r.w * 0.25, r.y + r.h * 0.75]));
      ok(up0 && c0 !== c1, 'the view orbits while the card is up', c0 + ' ' + c1 + ' card ' + up0);
    }
    await msg(/faces|Could not/);
    const tRead = Date.now() - t1;
    await closeAsk();
    const s2 = await state(), w2 = await page.evaluate(() => window.__w);
    ok(s2.faces - s.faces >= (ext === 'ply' ? 980000 : tris.length) * 0.99, ext + ': every face is in', JSON.stringify(s2));
    ok(s2.undo === s.undo + 1, ext + ': one undo step', s.undo + ' → ' + s2.undo);
    ok(w2.log.some((l) => /Reading the file.*stop true/.test(l)), ext + ': Stop offered while reading', JSON.stringify(w2.log));
    ok(w2.log.some((l) => /cannot be stopped.*stop false/.test(l)), ext + ': placing has no Stop and says why', JSON.stringify(w2.log));
    ok(!await cardUp(), ext + ': the card is gone');
    console.log('   ' + tRead + ' ms, ' + w2.frames + ' frames drawn meanwhile');
    await page.evaluate(() => window.modelcraft.model.undo());
  }

  console.log('== Stop by Esc');
  if (!ONLY) { const before = await state(); await reset(false); await imp('big.obj');
    await page.waitForFunction(() => /Reading/.test(document.querySelector('#shell-busy-stack .shell-busy-stage')?.textContent || ''), null, { timeout: 30000 });
    await page.keyboard.press('Escape'); await msg(/Stopped: big/); await page.waitForTimeout(3000);
    const s = await state(); ok(s.top === before.top && s.undo === before.undo, 'Esc stops the read and nothing changes', JSON.stringify(s)); }

  console.log('== small and broken files');
  await page.waitForTimeout(6000);   // the simpler view copies of the heavy imports above are made in the same worker pool
  await reset(false); await imp('small.stl'); await msg(/faces/); await closeAsk();
  { const l = await page.evaluate(() => window.__w.log); ok(l.length === 0, 'a small file shows no card', JSON.stringify(l)); }
  await reset(false); await imp('broken.stl'); await msg(/Could not import/);
  ok(/Could not import broken\.stl: /.test(await said(/Could not/)) && !await cardUp(), 'a broken file gives the reader\'s own words', await said(/Could not/));

  console.log('== .modelcraft');
  await imp('big.stl'); await msg(/faces.*|Could not/); await page.waitForFunction(() => window.modelcraft.model.undoStack.length > 0 && !document.querySelector('#shell-busy-stack')?.firstElementChild, null, { timeout: 90000 }); await closeAsk();
  const own = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  file('big.modelcraft', own);
  console.log('   big.modelcraft: ' + (own.length / 1048576).toFixed(1) + ' MB');
  await page.evaluate(() => { window.modelcraft.model.undo(); });
  const open = async () => {
    await page.setInputFiles('[data-file-open]', path.join(DIR, 'big.modelcraft'));
  };
  const before = await state();
  const nameWas = await page.evaluate(() => document.title);
  await reset(true); await open(); await msg(/Stopped: big|Opened|Could not/);
  ok(await page.evaluate(() => document.title) === nameWas, 'the file name stays as it was after Stop', nameWas);
  await page.waitForTimeout(2000);
  let s = await state(), w = await page.evaluate(() => window.__w);
  s.msg = await said(/Stopped|Opened|Could not/);
  ok(/Stopped: big\.modelcraft was not opened/.test(s.msg) && s.faces === before.faces && s.top === before.top && s.undo === before.undo, 'Stop while the file is read leaves the open model as it was', JSON.stringify([s, before, w.log]));
  await reset(false); const t2 = Date.now(); await open(); await msg(/Opened|Could not/);
  s = await state(); w = await page.evaluate(() => window.__w);
  ok(s.faces >= tris.length * 0.99 && !await cardUp(), 'the file opens', JSON.stringify(s));
  ok(w.log.some((l) => /Putting the model in place.*stop false/.test(l)), 'putting the model in place has no Stop and says so', JSON.stringify(w.log));
  ok(w.frames > 5, 'frames were drawn while the project was read (' + w.frames + ')');
  console.log('   ' + (Date.now() - t2) + ' ms; card: ' + w.log.join(' / '));
  await page.screenshot({ path: 'tmp/mw1230-modelcraft.png' }).catch(() => {});
} catch (e) { ok(false, 'the run', e.stack); }
ok(!problems.length, 'no page errors', problems.slice(0, 5).join(' | '));
await browser.close();
fs.rmSync(DIR, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
