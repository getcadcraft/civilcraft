#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/partcraft-test fixtures/step lib/nurbs public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d
/**
 * browser-open-exact.mjs — MW.1210 on the lab pages: an IGES or STEP file opened with exact surfaces.
 *   PartCraft (Goal 1 to 7): Open block-hole.igs (a block 100 x 60 x 40 with a hole of diameter 30, written as IGES by the conversion engine from
 *   our own STEP) -> the dialog offers "With exact surfaces" and its note -> the Surfaces workspace holds 7 faces (6 planes, 1 cylinder of radius 15),
 *   the status line says "1 solid, 7 faces" and "Left out: nothing", the Open report has the line "Read with exact surfaces: 7 faces, 0 left out" ->
 *   Subtract with a second solid -> Export STEP (CYLINDRICAL_SURFACE in the text) and Export IGES (read back: the same faces) -> Undo takes the whole
 *   import back -> block-hole.step the same -> Surfaces panel > Import with the IGES file (no "holds no B-spline curve or surface") -> a file the exact
 *   reader cannot take whole (one face of a kind it does not know) -> its count left out, in the Open report -> garbage IGES: the refusal as today.
 *   ModelCraft (Goal 8): the panel's Import takes the same IGES and STEP; Export > IGES of the model is looked at once.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1210 --lab --timeout 600 -- tools/partcraft-test/browser-open-exact.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const FX = (n) => path.join(HERE, 'fixtures', n);
const N = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/nurbs/index.js')).href);
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc } = h;
await h.ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; try { localStorage.setItem('cc-fit', 'never'); } catch { /* no storage */ } });
const TMP = path.join(out, 'open-exact'); fs.mkdirSync(TMP, { recursive: true });

const status = async () => ((await h.statusText()) || '').trim();
const waitStatus = (re, p = page) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]').textContent), re.source, { timeout: 120000 }).catch(async (e) => {
  console.log('    waiting for ' + re + ' failed; seen: ' + JSON.stringify(await p.evaluate(() => ({ status: document.querySelector('[data-status]')?.textContent, error: document.querySelector('[data-nurbs-error]')?.textContent, notes: [...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((n) => n.textContent).join(' ').slice(0, 300), dialog: document.querySelector('.pc-dialog')?.textContent?.slice(0, 200) }))) + ' ' + h.problems.join(' | '));
  throw e;
});
const step = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (e) { console.log('  FAIL ' + name + ': ' + String(e && e.message).split('\n')[0]); ok(false, name + ' stopped'); } };
const snap = () => pc(() => { const d = window.partcraft.surfaces.snapshot(); return d && { surfaces: d.items.filter((i) => i.kind === 'surface').length, trimmed: d.items.filter((i) => i.trim).length, solids: (d.solids || []).length, kinds: (d.solids || []).map((b) => (b.brep ? b.brep.surfaces.map((s) => s.kind + (s.r ? ':' + s.r : '')) : null)), ws: window.partcraft.workspace || null }; });
const download = async (selector) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(selector)]); return fs.readFileSync(await dl.path(), 'utf8'); };
const dialogText = async () => ((await page.textContent('.pc-dialog')) || '').replace(/\s+/g, ' ');

try {
  console.log('\n== PartCraft: File > Open block-hole.igs');
  await h.open('/lab/partcraft');
  await page.setInputFiles('[data-file]', FX('block-hole.igs'));
  await page.waitForSelector('.pc-dialog button[data-key="exact"]', { timeout: 150000 });
  const dlg = await dialogText();
  ok(/With exact surfaces/.test(dlg) && /IGES or STEP file/.test(dlg) && /Open as a body|Open/.test(dlg), 'the dialog still shows what it showed and now offers With exact surfaces + its note: ' + dlg.slice(0, 200));
  ok(await page.locator('.pc-dialog [data-mesh-closed="1"]').count() === 1, 'the triangle body is still offered (it closes)');
  await h.shot('mw1210-1-dialog');
  await page.click('.pc-dialog button[data-key="exact"]');
  await waitStatus(/From block-hole\.igs/);
  const st1 = await status();
  ok(/1 solid, 7 faces/.test(st1) && /Left out: nothing/.test(st1), 'status line: ' + st1);
  let s = await snap();
  ok(s.surfaces === 7 && s.solids === 1 && s.trimmed === 2, 'the Surfaces workspace holds ' + JSON.stringify(s));
  const kinds = (s.kinds[0] || []);
  ok(kinds.filter((k) => k === 'plane').length === 6 && kinds.filter((k) => /^cylinder:/.test(k)).length === 1, '6 planes and 1 cylinder: ' + kinds.join(', '));
  const r = Number((kinds.find((k) => /^cylinder:/.test(k)) || '').split(':')[1]);
  ok(Math.abs(r - 15) < 1e-9, 'the hole is a true cylinder of radius ' + r + ' (diameter 30), not facets');
  ok(await page.locator('[data-nurbs-solid]').count() === 1 && await page.locator('[data-nurbs-panel]').count() === 1, 'the Surfaces panel lists the solid');
  await h.shot('mw1210-2-surfaces');
  const rep = await pc(() => { const r = window.partcraft.part.openReport; return r && { format: r.format, items: r.items.map((i) => i.text), counts: r.counts }; });
  ok(rep && rep.items.some((x) => /Read with exact surfaces: 7 faces, 0 left out\./.test(x)), 'the Open report has the line: ' + JSON.stringify(rep));
  // the one undo step is the Surfaces panel's own: checked at the end of this part

  console.log('\n== Subtract with a second solid, Export STEP / IGES');
  let d2 = N.doc.newDoc(); d2 = N.solid.cylinder(d2, { base: [20, 30, -10], radius: 5, height: 60 }).doc;
  await pc((json) => window.partcraft.surfaces.receive(json, 'Import'), JSON.parse(N.doc.toJSON(d2)));
  ok((await snap()).solids === 2, 'a second solid is in the set');
  await page.click('[data-nurbs-start="solid.subtract"]');
  await page.click('[data-nurbs-pick="b1"]'); await page.click('[data-nurbs-pick="b2"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.surfaces.snapshot().solids.length === 1, null, { timeout: 120000 });
  s = await snap();
  ok(s.solids === 1 && s.surfaces === 8, 'Subtract: one solid of 8 faces ' + JSON.stringify(s));
  const step = await download('[data-nurbs-export="step"]');
  ok(/CYLINDRICAL_SURFACE/.test(step) && (step.match(/ADVANCED_FACE\(/g) || []).length === 8 && /MANIFOLD_SOLID_BREP/.test(step), 'Export STEP: CYLINDRICAL_SURFACE, 8 advanced faces, one solid (' + (step.match(/CYLINDRICAL_SURFACE/g) || []).length + ' cylinders)');
  const igs = await download('[data-nurbs-export="iges"]');
  const back = N.iges.readIges(igs);
  ok(back.items.length === 8 && N.solid.solids(back).length === 1, 'Export IGES read back: ' + back.items.length + ' faces, ' + N.solid.solids(back).length + ' solid');
  await page.click('[data-nurbs-undo]');   // the subtract
  ok((await snap()).solids === 2, 'Undo takes the Subtract back');
  await page.click('[data-nurbs-undo]');   // the second solid
  await page.click('[data-nurbs-undo]');   // the whole IGES import, in one step
  ok((await snap()).surfaces === 0, 'One Undo takes the whole import back (0 faces left)');

  console.log('\n== Make it part of the part (Bake), Export > STEP of the part');
  await page.setInputFiles('[data-file]', FX('block-hole.igs'));
  await page.waitForSelector('.pc-dialog button[data-key="exact"]', { timeout: 150000 });
  await page.click('.pc-dialog button[data-key="exact"]');
  await waitStatus(/From block-hole\.igs/);
  await page.click('[data-nurbs-bake]');
  await page.waitForSelector('[data-bake-dialog]');
  await page.click('.pc-dialog button[data-key="bake"]');
  await page.waitForFunction(() => window.partcraft.part.features.length >= 1, null, { timeout: 60000 });
  await h.built();
  const vol = await pc(() => window.partcraft.regen.stats.volume);
  ok(Math.abs(vol - (100 * 60 * 40 - Math.PI * 225 * 40)) / 211725.67 < 5e-3, 'the solid is a feature of the part: ' + vol.toFixed(1) + ' mm3');
  await page.selectOption('[data-workspace]', 'model').catch(() => {});
  // File > Export > STEP of the part that now holds the baked solid (a mesh body): logged, what it writes
  await pc(() => { const b = document.querySelector('[data-cmd="export-step"]'); b.closest('[role=menu]')?.removeAttribute('hidden'); });
  const [pdl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), pc(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const pstep = fs.readFileSync(await pdl.path(), 'utf8');
  console.log('    part Export > STEP of the baked body: ' + (pstep.match(/ADVANCED_FACE\(/g) || []).length + ' advanced faces, ' + (pstep.match(/CYLINDRICAL_SURFACE\(/g) || []).length + ' CYLINDRICAL_SURFACE, ' + (pstep.match(/MANIFOLD_SOLID_BREP/g) || []).length + ' solids, ' + pstep.length + ' chars');
  await h.shot('mw1210-3-part');

  console.log('\n== STEP: the same');
  await h.open('/lab/partcraft');
  await page.setInputFiles('[data-file]', FX('block-hole.step'));
  await page.waitForSelector('.pc-dialog button[data-key="exact"]', { timeout: 150000 });
  await page.click('.pc-dialog button[data-key="exact"]');
  await waitStatus(/From block-hole\.step/);
  s = await snap();
  ok(/1 solid, 7 faces/.test(await status()) && s.surfaces === 7 && s.solids === 1, 'block-hole.step: ' + await status());

  console.log('\n== Surfaces panel > Import… with the IGES file');
  try {
  await h.open('/lab/partcraft');
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-import]', { timeout: 60000 });
  page.on('dialog', (d) => { console.log('    js dialog: ' + d.type()); d.accept().catch(() => {}); });
  const chooserP = page.waitForEvent('filechooser', { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-nurbs-import]').click());
  const chooser = await chooserP.catch(async (e) => {
    console.log('    no filechooser: ' + JSON.stringify(await pc(() => ({ fp: typeof window.showOpenFilePicker, inputs: [...document.querySelectorAll('input[type=file]')].map((i) => i.outerHTML.slice(0, 100)), dlg: document.querySelector('.pc-dialog')?.textContent?.slice(0, 160), err: document.querySelector('[data-nurbs-error]')?.textContent, status: document.querySelector('[data-status]')?.textContent }))));
    throw e;
  });
  await chooser.setFiles(FX('block-hole.igs'));
  await waitStatus(/From block-hole\.igs/);
  s = await snap();
  ok(s.surfaces === 7 && s.solids === 1 && !(await page.locator('[data-nurbs-error]').count()), 'Import: ' + await status());
  ok(!/holds no B-spline/.test(await page.textContent('[data-nurbs-panel]')), 'no "holds no B-spline curve (126) or surface (128)"');
  await h.shot('mw1210-4-import');

  } catch (e) { console.log('  FAIL ' + String(e && e.message).split('\n')[0]); ok(false, 'section stopped: ' + String(e && e.message).split('\n')[0]); }
  console.log('\n== A file that cannot be read whole');
  try {
  const t = fs.readFileSync(FX('block-hole.step'), 'utf8');
  const m = /(#\d+)\s*=\s*PLANE\(/.exec(t);
  fs.writeFileSync(path.join(TMP, 'odd-face.step'), t.replace(m[0], m[1] + ' = SURFACE_OF_REVOLUTION('));
  await h.open('/lab/partcraft');
  await page.setInputFiles('[data-file]', path.join(TMP, 'odd-face.step'));
  await page.waitForSelector('.pc-dialog button[data-key="exact"]', { timeout: 150000 });
  await page.click('.pc-dialog button[data-key="exact"]');
  await page.waitForSelector('.pc-dialog', { timeout: 60000 });   // the Open report window opens by itself: it holds a warning
  const rtext = await dialogText();
  ok(/Read with exact surfaces: 6 faces, 1 left out\./.test(rtext), 'the Open report says: ' + rtext.slice(0, 260));
  await h.shot('mw1210-5-report');
  await page.click('.pc-dialog button');
  s = await snap();
  ok(s.surfaces === 6 && s.solids === 0, 'what can be read came in as separate exact faces: ' + JSON.stringify(s));
  ok(/Faces on a surface of revolution surface, a kind not read: 1/.test(await status()) && /6 faces/.test(await status()), 'the status line counts what was left out: ' + await status());

  } catch (e) { console.log('  FAIL ' + String(e && e.message).split('\n')[0]); ok(false, 'section stopped: ' + String(e && e.message).split('\n')[0]); }
  console.log('\n== A file that cannot be read at all');
  try {
  await h.open('/lab/partcraft');
  fs.writeFileSync(path.join(TMP, 'not-iges.igs'), 'this is not an IGES file, just words\n');
  await page.setInputFiles('[data-file]', path.join(TMP, 'not-iges.igs'));
  await page.waitForSelector('.pc-dialog', { timeout: 150000 });
  ok(/Cannot open not-iges\.igs/.test(await dialogText()), 'the dialog says so, as today: ' + (await dialogText()).slice(0, 120));
  await page.click('.pc-dialog button');

  ok(h.problems.filter((p) => !/\b429\b/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));

  } catch (e) { console.log('  FAIL ' + String(e && e.message).split('\n')[0]); ok(false, 'section stopped: ' + String(e && e.message).split('\n')[0]); }
  console.log('\n== ModelCraft: the surface import takes the same files');
  try {
  const mc = await h.ctx.newPage();
  mc.on('pageerror', (e) => h.problems.push('mc pageerror: ' + e.message));
  mc.on('console', (m2) => { if (m2.type() === 'error' && !/status of 429|WebGL|GPU stall|GL_/.test(m2.text())) h.problems.push('mc console: ' + m2.text()); });
  await mc.goto(h.BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
  if (await mc.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await mc.click('#mc-nurbs-h');
  await mc.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await mc.click('[data-nurbs-open]');
  await mc.waitForSelector('[data-nurbs-import]', { timeout: 60000 });
  for (const f of ['block-hole.igs', 'block-hole.step']) {
    await mc.evaluate(() => window.modelcraft.surfaces.session.load(null));
    const [ch] = await Promise.all([mc.waitForEvent('filechooser', { timeout: 30000 }), mc.click('[data-nurbs-import]')]);
    await ch.setFiles(FX(f));
    await mc.waitForFunction((n) => new RegExp('(From ' + n.replace('.', '\\.') + '|Added .* from ' + n.replace('.', '\\.') + ')').test(document.querySelector('[data-nurbs-panel]').textContent), f, { timeout: 150000 });   // an IGES comes through the engine (From ...), a STEP our own reader takes whole (Added ... from ...)
    const g = await mc.evaluate(() => { const d = window.modelcraft.surfaces.session.doc; return { surfaces: d.items.filter((i) => i.kind === 'surface').length, solids: (d.solids || []).length, cyl: (d.solids?.[0]?.brep?.surfaces || []).filter((x) => x.kind === 'cylinder').length, note: [...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ').slice(0, 200) }; });
    ok(g.surfaces === 7 && g.solids === 1 && g.cyl === 1, 'ModelCraft Surfaces > Import ' + f + ': ' + JSON.stringify(g));
  }
  await mc.screenshot({ path: path.join(out, 'mw1210-6-modelcraft.png') });
  // Export > IGES of ModelCraft, looked at once
  const mcMenu = await mc.evaluate(() => { const b = document.querySelector('[data-export="iges"]'); return b ? { text: b.textContent.trim(), title: b.title } : null; });
  console.log('    ModelCraft Export > IGES entry: ' + JSON.stringify(mcMenu));
  await mc.evaluate(() => { const b = document.querySelector('[data-export="iges"]'); b.closest('[hidden]')?.removeAttribute('hidden'); b.click(); });
  await mc.waitForTimeout(4000);
  console.log('    ModelCraft Export > IGES on the empty model says: ' + JSON.stringify(await mc.evaluate(() => window.modelcraft.ui.msg.textContent.slice(0, 200))));
  ok(!!mcMenu, 'ModelCraft has Export > IGES (written through the conversion engine, read back and checked)');
  ok(h.problems.filter((p) => !/\b429\b/.test(p)).length === 0, 'no console errors on either page' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
  } catch (e) { console.log('  FAIL ' + String(e && e.message).split('\n')[0]); ok(false, 'section stopped: ' + String(e && e.message).split('\n')[0]); }
} catch (e) { await h.failed(e); }
await h.finish();
