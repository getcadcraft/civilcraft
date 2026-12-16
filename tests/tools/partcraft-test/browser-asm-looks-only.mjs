#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-asm-looks-only.mjs: 0.15 MW.881 on the lab page. An assembly keeps a part's solid when a new version differs in looks or names only.
 *   1. a linked part (two copies) joined to a base: the file has a face colored and a body named; Update → the status says nothing was rebuilt,
 *      the build in hand is the same object, both copies are drawn with the color (pixels counted), joints hold, one Undo returns the old look
 *   2. a hole of another size in the file; Update → built again, the hole changes, no "rebuilt" words
 *   3. Edit part, a color only, Back → no rebuild, color shown; a length changed → rebuilt
 *   4. save and reopen: the same look; no console errors
 * Run on each kernel the page offers (mesh first, then the exact one when it comes up).
 *   gpu-run: --with public_html/assets/apps/partcraft/dev --with tools/partcraft-test/mw181-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { fixtures } from './mw181-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const url = (f) => pathToFileURL(DEV + f).href;
(await import(url('i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(url('assembly.js')), P = await import(url('part.js')), L = await import(url('asm-links.js'));
const F = await fixtures(pathToFileURL(DEV).href);
const out = process.env.CC_OUT || path.join(REPO, 'tmp'); fs.mkdirSync(out, { recursive: true });

const FILE = 'block.partcraft.json';
const mk = (o = {}) => P.readPart(JSON.parse(P.toJSON(F.bracket({ name: 'Block', ...o }))));
const v1 = mk();
const asm = A.newAssembly('Looks');
const g = A.insertPart(asm, F.base());
const b1 = L.insertLinkedPart(asm, mk(), { file: FILE }), b2 = L.insertLinkedPart(asm, mk(), { file: FILE });
const baseTop = { kind: 'face', feature: F.base().features[1].id, face: 'end' }, under = { kind: 'face', feature: v1.features[1].id, face: 'start' };
[b1, b2].forEach((b, n) => A.addJoint(asm, 'rigid', { inst: g.id, plane: baseTop, at: [n ? 60 : -60, 10, 0] }, { inst: b.id, plane: under }));
const pid = b1.part, bodyId = v1.features[1].id;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } delete window.showOpenFilePicker; delete Window.prototype.showOpenFilePicker; });
const page = await ctx.newPage();
const problems = [];
let limited = 0;
page.on('console', (m) => { if (m.type() === 'error') { if (/429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) console.log('    http ' + r.status() + ' ' + r.url()); });
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.asmBuilt());
const ready = async () => { await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await pc(() => window.partcraft.built()); };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'looks.partcraft-asm.json'), text); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built(); };
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
const status = async () => ((await page.locator('[data-status], .pc-status, #pc-status').first().textContent({ timeout: 2000 }).catch(() => '')) || '').trim();
const update = async (part, relink = false) => {   // Update reads the kept copy of the file again only on a focus check, which a test page cannot make: a change of the file goes in through Relink (the same take-in)
  const n = await page.locator(`[data-link-update="${FILE}"]`).count();
  if (!n) {
    console.log('   no Update button; rows: ' + JSON.stringify(await pc(() => [...document.querySelectorAll('[data-link-row]')].map((e) => e.dataset.linkState))) + ' sel: ' + (await pc(() => String(window.partcraft.asmSel ?? null))));
    await shot('mw881-noupdate');
    await page.locator('[data-link-check]').first().click({ timeout: 3000 }).catch(() => {});
  }
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.click(relink ? `[data-link-relink="${FILE}"]` : `[data-link-update="${FILE}"]`);
  await (await chooser).setFiles({ name: FILE, mimeType: 'application/json', buffer: Buffer.from(P.toJSON(part)) });
  await page.waitForTimeout(1500); await built();
};
/** The build object the assembly holds for the part, kept to tell later whether it is the same one. */
const keep = () => pc((p) => { window.__kept = window.partcraft.asmBuilds.get(p); return !!window.__kept; }, pid);
const same = () => pc((p) => window.partcraft.asmBuilds.get(p) === window.__kept, pid);
const sameMesh = () => pc((p) => window.partcraft.asmBuilds.get(p).mesh === window.__kept.mesh, pid);
const partOf = (fn) => pc(`(() => { const p = window.partcraft.asm.parts['${pid}'].part; return (${fn})(p); })()`);
/** Pixels of one color in the 3D view (a screenshot drawn on a canvas inside the page). */
const pixels = async (rgb) => {
  const box = await page.locator('[data-stage]').first().boundingBox();   // the 3D view only: the panels have red words of their own
  const b64 = (await page.screenshot({ clip: box })).toString('base64');
  return pc(async ({ b64, rgb }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
    const k = rgb.indexOf(Math.max(...rgb));   // shaded: the color's own channel leads, the others stay low
    for (let i = 0; i < d.length; i += 4) { const c = d[i + k]; if (c >= 90 && [0, 1, 2].every((j) => j === k || d[i + j] < c * 0.45)) n++; }
    return n;
  }, { b64, rgb });
};
const paints = () => pc(() => (window.partcraft.view3d.batches || []).filter((b) => b.paint).map((b) => b.paint.count));
const worlds = () => pc(() => JSON.stringify(window.partcraft.asm.instances.map((i) => [...window.partcraft.asmPlace.world.get(i.id)])));
const problemsNow = () => pc(() => window.partcraft.asmPlace.problems.filter((x) => !x.free).length);
const faceName = () => pc((p) => window.partcraft.asmBuilds.get(p).faces.map((f) => f.name).filter(Boolean).sort((a, b) => /\.end$/.test(b) - /\.end$/.test(a))[0], pid);   // the top (end) face: the start face lies on the base and is never seen

async function run(label) {
  console.log(`\n== ${label}`);
  await open(A.toJSON(asm));
  const kernel = await pc(() => window.partcraft.useExact);
  console.log('   kernel: ' + (kernel ? 'exact' : 'mesh'));
  await keep();
  const w0 = await worlds();
  const name = await faceName();
  ok(!!name, 'the build has named faces: ' + name);

  console.log('-- 1 looks only');
  const base = await pixels([255, 0, 0]);   // reddish pixels of the window as it is (icons, the Staff mark ...)
  const red = mk(); red.faceColors = [{ name, color: '#ff0000' }]; red.bodyInfo = { [bodyId]: { name: 'Lid' } };
  await update(red);
  const said = await status();
  ok(/nothing was rebuilt/.test(said), `status: "${said}"`);
  ok(await same() && await sameMesh(), 'the build in hand is the same object (nothing built)');
  ok(await partOf((p) => p.faceColors?.[0]?.color === '#ff0000' && Object.values(p.bodyInfo || {})[0]?.name === 'Lid'), 'the assembly part holds the new color and body name');
  ok((await paints()).join() === '2', `both copies carry the colored face: paint counts ${await paints()}`);
  const seen = await pixels([255, 0, 0]);
  ok(seen > base + 40, `red pixels in the view: ${seen} (${base} before)`);
  await shot('mw881-1-colored');
  ok(await worlds() === w0 && await problemsNow() === 0, 'copies stay where they were; joints hold');
  await pc(() => window.partcraft.undoRedo(true)); await built();
  ok(await partOf((p) => !p.faceColors && !p.bodyInfo) && (await paints()).length === 0 && await same(), 'one Undo: the old look is back (no color, no name), still no build');
  await page.waitForTimeout(800);
  const after = await pixels([255, 0, 0]); await shot('mw881-1-undone');
  ok(after <= base + 10, `and the red is gone from the view (${after}, ${base} before)`);

  console.log('-- 2 a hole size');
  await keep();
  await update(mk({ d: 8 }), true);
  const said2 = await status();
  ok(!/nothing was rebuilt/.test(said2), `status: "${said2}"`);
  ok(!(await same()) && await partOf((p) => p.features.filter((f) => f.type === 'hole').every((f) => f.d === 8)), 'built again, and the holes are 8 mm');
  ok(await problemsNow() === 0, 'joints hold');

  console.log('-- 3 Edit part');
  await open(A.toJSON(asm));
  await keep();
  await pc((id) => window.partcraft.asmSelect('inst', id), b1.id); await page.waitForTimeout(300);
  await page.click('button[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model'); await pc(() => window.partcraft.built());
  await pc((n) => window.partcraft.commitView('Color a face', () => { window.partcraft.part.faceColors = [{ name: n, color: '#00aa00' }]; }), name);
  await page.click('button[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built();
  const said3 = await status();
  ok(/nothing was rebuilt/.test(said3), `back from a color: "${said3}"`);
  ok(await same() && await partOf((p) => p.faceColors?.[0]?.color === '#00aa00'), 'same build, the color is in the part');
  ok((await paints()).join() === '2', `colored on both copies: ${await paints()}`);
  ok(await pixels([0, 170, 0]) > 40, 'green pixels in the view');
  await shot('mw881-3-edit-color');
  await pc((id) => window.partcraft.asmSelect('inst', id), b1.id); await page.waitForTimeout(300);
  await page.click('button[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model'); await pc(() => window.partcraft.built());
  await pc(() => window.partcraft.commit('Longer', () => { const e = window.partcraft.part.features.find((f) => f.type === 'extrude'); e.depth += 3; }));
  await pc(() => window.partcraft.built());
  await page.click('button[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built();
  ok(!(await same()) && !/nothing was rebuilt/.test(await status()), 'a length changed: built again');

  console.log('-- 4 save and reopen');
  const text = await pc(() => window.partcraft.asmText());
  await open(text);
  ok(await partOf((p) => p.faceColors?.[0]?.color === '#00aa00'), 'the reopened assembly has the color');
  ok((await paints()).join() === '2' && await pixels([0, 170, 0]) > 40, 'and draws it on both copies');
  return kernel;
}

try {
  const load = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 90000 }); await ready(); };
  try { await load(); } catch (e) { console.log('  .. the lab page did not load, one more try in 60 s: ' + e.message.split('\n')[0]); await page.waitForTimeout(60000); problems.length = 0; await load(); }
  const first = await run('first kernel');
  if (!first) {
    const exact = await pc(() => window.partcraft.exactReady().then(() => window.partcraft.useExact).catch(() => false));
    if (exact) await run('exact kernel'); else console.log('   (the exact kernel did not come up: only the mesh kernel was seen)');
  }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : '') + (limited ? ` (${limited} lines of 429 set aside)` : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('mw881-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
