#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-export-threads.mjs — "Cut cosmetic threads in the file" in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel):
 * a block with a cosmetic M8 tapped hole and a shaft with a cosmetic M10 thread: STL off and on, the open part untouched, the file
 * opened again, clearance 0 and 0.2, 3MF, STEP, Export on every save, Scaled and Split for printing, Cancel, a part with no thread.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw831 --lab --timeout 900 -- tools/partcraft-test/browser-export-threads.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

// its own short start-up (the shared harness needs the whole app folder on the machine that runs it)
const out = 'tmp/shots/mw831';
fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel');
  const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; localStorage.setItem(k, JSON.stringify(p));
});
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(out, name + '.png') }); };
const settle = async () => { await page.waitForTimeout(200); await built(); await page.waitForTimeout(200); };
const status = () => pc(() => document.querySelector('[data-status]')?.textContent || '');
const closeAuto = () => pc(() => document.querySelector('[data-autosave-dialog]')?.close());

/** Block 40 × 40 × 10, tapped M8 holes, and (boss) a Ø10 × 20 shaft with a Thread feature. */
async function make({ boss = true, holes = [[10, 20]], tapped = true } = {}) {
  await pc(({ boss, holes, tapped }) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Block');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const top = { kind: 'face', feature: e.id, face: 'end' };
    const hs = S.newSketch(); for (const [x, y] of holes) S.addPoint(hs, x, y);
    const s2 = P.addFeature(part, 'sketch', { plane: top, sketch: hs });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: tapped ? 'tapped' : 'simple', d: tapped ? 8 : 6, size: 'M8', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 });
    if (boss) {
      const c = S.newSketch(); S.addCircle(c, [30, 20], 5);
      const s3 = P.addFeature(part, 'sketch', { plane: top, sketch: c });
      P.addFeature(part, 'extrude', { sketch: s3.id, depth: 20 });
    }
    return window.partcraft.openText(P.toJSON(part), 'Block.partcraft.json');
  }, { boss, holes, tapped });
  await settle();
  if (boss) {
    await pc(() => {
      const w = window.partcraft, f = w.regen.faces.find((x) => x.type === 'cylinder' && Math.abs(x.r - 5) < 1e-3);
      w.commit('Thread', () => w.P.addFeature(w.part, 'thread', { faces: [{ name: f.name, at: f.at }], size: 'M10' }));
    });
    await settle();
  }
  await closeAuto();
}
const snapshot = () => pc(() => { const w = window.partcraft; return { part: w.P.toJSON(w.part), undo: w.hist.undoStack.length, redo: w.hist.redoStack.length, dirty: !!w.dirty, title: document.title, file: document.querySelector('[data-file]')?.textContent, tris: w.regen.mesh.indices.length / 3, bad: [...w.regen.results.values()].filter((r) => r.status !== 'ok').map((r) => r.message) }; });
const menu = async (cmd) => { await page.click('[data-export-menu] > summary'); await page.click(`[data-export-menu] [data-cmd="${cmd}"]`); };
const stlOf = (buf) => {
  const n = buf.readUInt32LE(80), v = [];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) v.push([0, 1, 2].map((c) => buf.readFloatLE(84 + t * 50 + 12 + k * 12 + c * 4)));
  return { n, v };
};
/** Export through the menu. choice: null = no dialog expected; else { on, clearance } typed in the dialog. → { buf, name } */
async function exportAs(cmd, choice, name) {
  const dl = page.waitForEvent('download', { timeout: 90000 });
  await menu(cmd);
  if (choice) {
    await page.waitForSelector('dialog[open] [data-thread-cut]');
    await page.setChecked('dialog[open] [data-thread-cut-on]', choice.on);
    if (choice.on && choice.clearance !== undefined) await page.fill('dialog[open] [data-thread-cut-clearance]', String(choice.clearance));
    if (name) await shot('mw831-' + name);
    await page.click('dialog[open] button[data-key="go"]');
  }
  const d = await dl, file = path.join(out, 'mw831-' + (name || cmd) + '-' + d.suggestedFilename());
  await d.saveAs(file);
  return { buf: fs.readFileSync(file), name: d.suggestedFilename(), file };
}
/** The hole's axis in the STL (Z up): hole at (10, 20) on the top plane of a block 0…40. Found from the file: the block's height is along z. */
const holeR = (s, axis) => { let max = 0; for (const p of s.v) { const r = Math.hypot(p[0] - axis[0], p[1] - axis[1]); if (r < 5 && r > max) max = r; } return max; };

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built(); await page.waitForTimeout(800); await closeAuto();
  if (process.argv.includes('--step-open')) {
    // a thin small plate, so the faceted STEP is small enough to open again; opened with the developer's OpenCascade override
    console.log('== the threaded STEP opens again');
    await pc(() => {
      const w = window.partcraft, { P, S } = w, part = P.newPart('Nut');
      const sk = S.newSketch(); S.addRect(sk, [0, 0], [12, 12]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 1.5 });
      const hs = S.newSketch(); S.addPoint(hs, 6, 6);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
      P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size: 'M8', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 });
      return w.openText(P.toJSON(part), 'Nut.partcraft.json');
    });
    await settle(); await closeAuto();
    const drilled = await pc(() => window.partcraft.regen.stats.volume);
    const stp = await exportAs('export-step', { on: true }, 'nut');
    console.log(`  note ${stp.buf.length} bytes, ${(stp.buf.toString().match(/ADVANCED_FACE\(/g) || []).length} faces; drilled only ${drilled.toFixed(2)} mm3`);
    await ctx.addInitScript(() => localStorage.setItem('partcraft.exactKernel', '/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await pc(() => window.partcraft.exactReady()); await built(); await page.waitForTimeout(800); await closeAuto();
    await page.setInputFiles('[data-file]', stp.file);
    let came = false;
    for (let i = 0; i < 100 && !came; i++) {   // the exact kernel reads the file; a question may or may not come first
      await page.waitForTimeout(2000);
      came = await pc(() => {
        for (const k of ['discard', 'new']) { const b = document.querySelector('dialog[open] button[data-key="' + k + '"]'); if (b) { b.click(); return false; } }
        return window.partcraft.part.features.some((f) => f.type === 'import') && !!window.partcraft.regen?.mesh;
      });
    }
    if (!came) console.log('  note status: ' + await status() + ' | dialog: ' + await pc(() => document.querySelector('dialog[open]')?.textContent.slice(0, 200) || 'none'));
    ok(came, 'the exact kernel read the threaded STEP file');
    await settle(); await pc(() => window.partcraft.view.view('iso'));
    const got = await pc(() => ({ faces: window.partcraft.regen.faces.length, vol: window.partcraft.regen.stats.volume }));
    ok(got.faces > 500 && got.vol < drilled && got.vol > 0.7 * drilled, `the STEP opened: ${got.faces} faces, ${got.vol.toFixed(2)} mm3 against ${drilled.toFixed(2)} drilled only`);
    await shot('mw831-step-opened');
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  await make();
  const before = await snapshot();
  ok(!before.bad.length, `the part: tapped M8 hole and M10 thread, both cosmetic, ${before.tris} triangles ${before.bad}`);
  const axis = await pc(() => { const w = window.partcraft, id = w.part.features.find((f) => f.type === 'hole').id, o = w.regen.holeAxes.get(id)[0].o; return [o[0], -o[2]]; });
  await shot('mw831-1-part');

  console.log('\n== off: the same file as before');
  const off = stlOf((await exportAs('export-stl', { on: false }, 'off')).buf);
  ok(off.n === before.tris, `STL with the choice off: ${off.n} triangles, the part's ${before.tris}`);

  console.log('\n== on: threads in the file only');
  const on = await exportAs('export-stl', { on: true }, 'dialog-on');
  const s1 = stlOf(on.buf), said = await status();
  ok(s1.n > 4 * before.tris, `STL with the choice on: ${s1.n} triangles`);
  ok(/2 cosmetic threads are cut in the file \(clearance 0\.1 mm\)/.test(said), 'said: ' + said);
  const after = await snapshot();
  for (const k of Object.keys(before)) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) console.log('  note changed ' + k + ': ' + JSON.stringify(before[k]).slice(0, 200) + ' -> ' + JSON.stringify(after[k]).slice(0, 200));
  ok(after.part === before.part && after.undo === before.undo && after.redo === before.redo && after.dirty === before.dirty && after.file === before.file && after.tris === before.tris,
    `the open part is untouched: same data, undo ${after.undo}, unsaved mark ${after.dirty} as before, ${after.tris} triangles`);

  await pc(async () => { const w = window.partcraft; await w.openText(w.P.toJSON(w.part), 'Block.partcraft.json'); });
  await settle(); await closeAuto();
  const clean = await snapshot();
  await exportAs('export-stl', { on: true }, 'clean');
  const still = await snapshot();
  ok(still.dirty === clean.dirty && still.title === clean.title && still.undo === clean.undo && still.part === clean.part, `a reopened part: unsaved ${clean.dirty} → ${still.dirty}, title "${clean.title}" → "${still.title}", undo ${clean.undo} → ${still.undo}`);

  console.log('\n== the threads are helical');
  // at one angle round the hole the surface's radius changes with height; turned a half turn it is half a pitch further on
  const helix = (s, ax, major, pitch) => {
    const segs = [];
    const at = (ang, z) => { let best = null; const d = [Math.cos(ang), Math.sin(ang)];
      for (let i = 0; i < s.v.length; i += 3) {   // the ray from the axis at height z
        const [a, b, c] = [s.v[i], s.v[i + 1], s.v[i + 2]];
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], dir = [d[0], d[1], 0];
        const p = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        if (Math.abs(det) < 1e-12) continue;
        const tv = [ax[0] - a[0], ax[1] - a[1], z - a[2]], u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) / det;
        if (u < 0 || u > 1) continue;
        const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]], v = (dir[0] * q[0] + dir[1] * q[1]) / det;
        if (v < 0 || u + v > 1) continue;
        const r = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        if (r > 0.5 && r < major + 0.6 && (best === null || r < best)) best = r;
      }
      return best; };
    for (let k = 0; k < 12; k++) segs.push(at(0.1, ax[2] + k * pitch / 12));
    const turned = []; for (let k = 0; k < 12; k++) turned.push(at(0.1 + Math.PI, ax[2] + k * pitch / 12));
    const next = []; for (let k = 0; k < 12; k++) next.push(at(0.1, ax[2] + pitch + k * pitch / 12));
    const diff = (a, b) => Math.max(...a.map((x, i) => Math.abs((x ?? 99) - (b[i] ?? 99))));
    const half = turned.map((_, i) => turned[(i + 6) % 12]);
    return { range: Math.max(...segs) - Math.min(...segs), repeat: diff(segs, next), turnedSame: diff(segs, turned), halfTurn: diff(segs, half) };
  };
  const zLo = s1.v.reduce((a, p) => Math.min(a, p[2]), Infinity);
  const hh = helix(s1, [axis[0], axis[1], zLo + 3], 4.1, 1.25);
  ok(hh.range > 0.4 && hh.repeat < 0.1 && hh.turnedSame > 0.3 && hh.halfTurn < 0.1, `M8 hole: the radius swings ${hh.range.toFixed(3)} mm, repeats every 1.25 (${hh.repeat.toFixed(3)}), a half turn is half a pitch on (${hh.halfTurn.toFixed(3)}; unshifted ${hh.turnedSame.toFixed(3)})`);
  const boss = [axis[0] + 20, axis[1], zLo + 15];
  const hs = helix(s1, boss, 5, 1.5);
  ok(hs.range > 0.5 && hs.repeat < 0.1 && hs.turnedSame > 0.3 && hs.halfTurn < 0.1, `M10 shaft: the radius swings ${hs.range.toFixed(3)} mm, repeats every 1.5 (${hs.repeat.toFixed(3)}), a half turn is half a pitch on (${hs.halfTurn.toFixed(3)}; unshifted ${hs.turnedSame.toFixed(3)})`);

  console.log('\n== clearance');
  const c0 = stlOf((await exportAs('export-stl', { on: true, clearance: 0 }, 'clear0')).buf);
  const c2 = stlOf((await exportAs('export-stl', { on: true, clearance: 0.2 }, 'clear02')).buf);
  const r0 = holeR(c0, axis), r2 = holeR(c2, axis);
  ok(Math.abs(r0 - 4) < 0.01 && Math.abs(r2 - r0 - 0.2) < 0.01, `hole thread radius ${r0.toFixed(4)} at 0, ${r2.toFixed(4)} at 0.2: wider by ${(r2 - r0).toFixed(4)}`);

  console.log('\n== 3MF and STEP');
  const m0 = await exportAs('export-3mf', { on: false }, '3mf-off'), m1 = await exportAs('export-3mf', { on: true, clearance: 0.1 }, '3mf-on');
  ok(m1.buf.length > 3 * m0.buf.length, `3MF: ${m0.buf.length} bytes off, ${m1.buf.length} on`);
  const p0 = await exportAs('export-step', { on: false }, 'step-off'), p1 = await exportAs('export-step', { on: true }, 'step-on');
  const faces = (b) => (b.toString().match(/ADVANCED_FACE\(/g) || []).length;
  ok(faces(p1.buf) > 10 * faces(p0.buf), `STEP: ${faces(p0.buf)} faces off, ${faces(p1.buf)} with the threads as facets`);
  ok((await snapshot()).part === before.part, 'still untouched after every export');

  console.log('\n== Scaled and Split for printing');
  for (const [cmd, ext] of [['export-scaled', 'stl'], ['export-split', 'zip']]) {
    const dl = page.waitForEvent('download', { timeout: 90000 });
    await menu(cmd);
    await page.waitForSelector('dialog[open] [data-thread-cut]');
    await page.setChecked('dialog[open] [data-thread-cut-on]', true);
    if (cmd === 'export-scaled') await shot('mw831-scaled');
    await page.click('dialog[open] button[data-key="save"]');
    const d = await dl, file = path.join(out, 'mw831-' + d.suggestedFilename()); await d.saveAs(file);
    const size = fs.statSync(file).size;
    ok(d.suggestedFilename().endsWith(ext) && size > 3 * (84 + 50 * before.tris), `${cmd}: ${d.suggestedFilename()}, ${size} bytes (threaded)`);
  }

  console.log('\n== Export on every save keeps the choice');
  await pc(async () => { const root = await navigator.storage.getDirectory(); for await (const [n] of root.entries()) await root.removeEntry(n, { recursive: true }); window.showDirectoryPicker = async () => root; });
  await pc(() => { window.partcraft.exportOnSave.open(); });
  await page.waitForSelector('dialog[open] [data-export-on-save]');
  await page.setChecked('dialog[open] [data-eos-on]', true);
  for (const f of ['step', 'stl', '3mf', 'pdf', 'dxf']) await page.setChecked(`dialog[open] [data-eos-format="${f}"]`, ['step', 'stl', '3mf'].includes(f));
  await page.setChecked('dialog[open] [data-thread-cut-on]', true);
  await page.fill('dialog[open] [data-thread-cut-clearance]', '0.15');
  await shot('mw831-on-save');
  await page.click('dialog[open] button[data-key="save"]');
  await page.waitForTimeout(500);
  const kept = await pc(() => JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)).exportOnSave);
  ok(kept.cutThreads === true && kept.threadClearance === 0.15, 'the part file keeps it: ' + JSON.stringify(kept));
  await pc(() => window.partcraft.exportOnSave.afterSave({ ok: true }));
  await page.waitForTimeout(500);
  const wrote = await pc(async () => { const root = await navigator.storage.getDirectory(), o = {}; for await (const [n, hd] of root.entries()) { const f = await hd.getFile(); const b = new Uint8Array(await f.arrayBuffer()); o[n] = { size: b.length, tris: n.endsWith('.stl') ? new DataView(b.buffer).getUint32(80, true) : null }; } return o; });
  const line = await pc(() => document.querySelector('[data-export-on-save-text]')?.textContent || '');
  ok(wrote['Block.stl']?.tris > 4 * before.tris && wrote['Block.3mf'] && wrote['Block.step']?.size > 3 * p0.buf.length, `written beside the part: ${JSON.stringify(wrote)} — "${line}"`);

  console.log('\n== Cancel, and many threads');
  const many = []; for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) many.push([3 + i * 5.6, 3 + j * 5.6]);
  await make({ boss: false, holes: many });
  const big = await snapshot();
  let got = 0; const count = () => { got++; }; page.on('download', count);
  await menu('export-stl');
  await page.waitForSelector('dialog[open] [data-thread-cut]');
  await page.setChecked('dialog[open] [data-thread-cut-on]', true);
  ok(await page.locator('dialog[open] [data-thread-cut-many]').count() === 1 && await page.getAttribute('dialog[open] [data-thread-cut-count]', 'data-thread-cut-count') === '49', '49 threads: counted and warned');
  await shot('mw831-many');
  await page.click('dialog[open] button[data-key="go"]');
  await page.click('dialog[open] [data-thread-cut-cancel]', { timeout: 10000 });
  await page.waitForTimeout(1500);
  ok(got === 0 && /canceled: no file was written/.test(await status()) && await page.locator('dialog[open]').count() === 0, 'Cancel: no file, said: ' + await status());
  ok((await snapshot()).part === big.part, 'and the part is as it was');
  page.off('download', count);
  const t0 = Date.now();
  const all = stlOf((await exportAs('export-stl', { on: true }, 'many')).buf);
  ok(all.n > big.tris, `49 threads cut: ${all.n} triangles in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  console.log('\n== a part with no cosmetic thread');
  await make({ boss: false, tapped: false });
  const plain = await snapshot();
  await menu('export-cut-threads');
  await page.waitForSelector('dialog[open] [data-thread-cut]');
  ok(await page.isDisabled('dialog[open] [data-thread-cut-on]') && /no cosmetic thread/.test(await page.textContent('dialog[open] [data-thread-cut-none]')), 'the choice is greyed and says there is none');
  await shot('mw831-none');
  await page.click('dialog[open] button[data-key="cancel"]');
  const pl = stlOf((await exportAs('export-stl', null)).buf);
  ok(pl.n === plain.tris, 'STL goes out with no question');
  ok(!problems.length, 'no console errors ' + problems.join(' | '));

  console.log('\n== the written STL opens in PartCraft as a mesh');
  await make({ boss: false, tapped: false, holes: [[10, 20]] });
  await page.setInputFiles('[data-file]', on.file);
  await page.waitForSelector('[data-mesh-import], dialog[open]', { timeout: 30000 });
  if (await page.locator('dialog[open] button[data-key="discard"]').count()) { await page.click('dialog[open] button[data-key="discard"]'); await page.waitForSelector('[data-mesh-import]', { timeout: 30000 }); }
  await shot('mw831-import-report');
  console.log('  note import buttons: ' + await pc(() => [...document.querySelectorAll('dialog[open] button[data-key]')].map((b) => b.dataset.key + ':' + b.textContent).join(' | ')));
  await page.click('dialog[open] button[data-key="new"]');
  await page.waitForTimeout(800);
  if (await page.locator('dialog[open] button[data-key="discard"]').count()) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await page.waitForTimeout(1500); await closeAuto();
  await pc(() => window.partcraft.view.view('iso'));
  const opened = await pc(() => ({ tris: window.partcraft.regen.mesh?.indices.length / 3 || 0, types: window.partcraft.part.features.map((f) => f.type) }));
  ok(opened.types.join() === 'import' && opened.tris === s1.n, `opened again as a new part: ${opened.types.join()}, ${opened.tris} triangles (the file has ${s1.n})`);
  await shot('mw831-imported');
} catch (err) {
  fail++; console.log('  FAIL ' + (err && err.stack ? err.stack : err));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
