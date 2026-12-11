#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lipgroove.mjs — 0.14 MW.148 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * An 80 x 50 x 20 box with 4 mm corner rounds, shelled to 2.4: a real click on the rim, Features > More > Lip and groove, the lip's sizes and
 * read-out, the section view, the refusals, a longer box, taper and chamfer, Copy sizes into a groove on a second part, Paste sizes,
 * the two halves rim to rim in an assembly (Check), Save and open again.
 *   PC_EXACT=0 node tools/partcraft-test/browser-lipgroove.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw148/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.type === 'lipgroove') || null)));
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const props = () => page.textContent('[data-props]');
const note = () => pc(() => { const n = document.querySelector('[data-props] [data-lip-wall]'); return n ? { ...n.dataset, text: n.textContent } : null; });
const setField = async (key, v) => { const i = page.locator(`input[data-param-key$=".${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const choose = async (attr, v) => { await page.locator(`[data-props] select[data-${attr}]`).selectOption(v); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
/** |x - cx| of the vertices at height z on the straight end walls: [least, most]. */
const reach = (z, cx = 40) => pc(([z, cx]) => {
  const P = window.partcraft.regen.mesh.positions; let lo = 1e9, hi = -1e9;
  for (let i = 0; i < P.length; i += 3) { if (Math.abs(P[i + 2] - z) > 2e-3 || Math.abs(P[i + 1] - 25) > 21.1 || Math.abs(P[i] - cx) < cx - 6) continue; const d = Math.abs(P[i] - cx); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return [lo, hi];
}, [z, cx]);

const boxJson = (name) => pc(async (name) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const L = 80, W = 50, r = 4, s = S.newSketch();
  S.addLine(s, [r, 0], [L - r, 0]); S.addArc(s, [L - r, r], [L - r, 0], [L, r]);
  S.addLine(s, [L, r], [L, W - r]); S.addArc(s, [L - r, W - r], [L, W - r], [L - r, W]);
  S.addLine(s, [L - r, W], [r, W]); S.addArc(s, [r, W - r], [r, W], [0, W - r]);
  S.addLine(s, [0, W - r], [0, r]); S.addArc(s, [r, r], [0, r], [r, 0]);
  const part = P.newPart(name);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
  P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end' }], t: 2.4 });
  return P.toJSON(part);
}, name);
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await settle(); };
/** A real click on the rim seen from the front (the box's open top faces +z), then Features > More > Lip and groove. */
const addOnRim = async () => {
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  const [x, y] = await toPage([78.8, 25, 20]);
  await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, flat: k.flat, name: k.ref?.name || k.info?.name } : null; });
  ok(pk?.kind === 'face' && !!pk.name, 'a click on the rim picks a face: ' + JSON.stringify(pk));
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="lipgroove"]'); await settle();
};

try {
  console.log('\n== MW.148 lip and groove');
  await pc(() => localStorage.removeItem('partcraft.lipgroove.sizes'));
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  const bottom = await boxJson('Bottom'), top = await boxJson('Top');
  await open(bottom, 'Bottom.partcraft.json');
  const v0 = await vol();

  // 1. a lip on the inner side
  await addOnRim();
  let f = await feat(), n = await note();
  ok(f && f.mode === 'lip' && f.side === 'inner' && f.width === 1.2 && f.height === 1.5 && f.gap === 0.2 && (await bad()).length === 0, `Lip and groove added (${f?.name}), lip, inner, 1.2 x 1.5, Normal ${(await bad()).join()}`);
  let [lo, hi] = await reach(21.5);
  ok(near(lo, 37.6, 2e-3) && near(hi, 38.8, 2e-3), `the lip runs from ${lo.toFixed(3)} to ${hi.toFixed(3)} off centre: 1.2 wide on the inner side, 1.5 up`);
  ok(n && /Rim left outside it: 1\.2 mm/.test(n.text), 'the panel says: ' + n?.text);
  const added = (await vol()) - v0;
  ok(added > 420 && added < 445, `volume added ${added.toFixed(2)} (band round the opening x 1.5)`);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw148-1-lip');
  // section through the long walls
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await page.selectOption('[data-section-plane]', 'right');
  await pc(() => { window.partcraft.view.view('right'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  ok(await page.isVisible('[data-section]'), 'Section view across the lip');
  await shot('mw148-2-lip-section');
  await page.keyboard.press('x'); await page.waitForTimeout(200);

  // 4. refusals
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  await setField('width', 3);
  let msg = (await bad()).join();
  ok(/more than the wall, which is 2\.4 mm/.test(msg) && near(await vol(), v0, 1e-6) && /2\.4/.test(await props()), 'width 3 refused in words, part as it was: ' + msg);
  await setField('width', 1.2);

  // 6. Copy sizes (with a taper and chamfer first: 5), then the groove half
  await setField('taper', 3); await setField('chamfer', 0.3);
  ok((await bad()).length === 0, 'taper 3, chamfer 0.3 build');
  [lo, hi] = await reach(21.5);
  const tan = Math.tan(3 * Math.PI / 180);
  ok(near(lo, 37.6 + 1.5 * tan + 0.3, 3e-3) && near(hi, 38.8 - 1.5 * tan - 0.3, 3e-3), `the tip is ${(hi - lo).toFixed(3)} wide (1.2 - 2 x (1.5 tan 3 + 0.3))`);
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await page.selectOption('[data-section-plane]', 'right');
  await pc(() => { window.partcraft.view.view('right'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw148-3-taper-section');
  await pc(() => {   // look closely at one wall's lip (the camera is orthographic)
    const v = window.partcraft.view, c = v.camera, t = v.controls.target;
    const to = new c.position.constructor(40, 1.8, 20.2), d = to.clone().sub(t);
    c.position.add(d); t.add(d); c.zoom *= 12; c.updateProjectionMatrix(); v.controls.update(); v.render?.(); v.requestRender?.();
  });
  await page.waitForTimeout(600);
  await shot('mw148-3b-taper-section-close');
  await page.keyboard.press('x'); await page.waitForTimeout(200);
  await setField('taper', 0); await setField('chamfer', 0);
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  await page.click('[data-props] [data-lip-copy]'); await page.waitForTimeout(200);
  ok(/Copied the sizes of LipGroove1/.test(await h.statusText()), 'Copy sizes: ' + (await h.statusText()));

  // 5. the box made 100 long: the lip follows
  const longer = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const p = P.readPart(P.toJSON(window.partcraft.part)), s = p.features[0].sketch;
    for (const e of s.entities) if (e.type === 'point' && e.x > 40) e.x += 20;
    return P.toJSON(p);
  });
  const lipped = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await open(longer, 'Longer.partcraft.json');
  const box = await pc(() => { const b = window.partcraft.regen.stats.bbox; return [b.max[0] - b.min[0], b.max[2]]; });
  [lo, hi] = await reach(21.5, 50);
  ok((await bad()).length === 0 && near(box[0], 100, 1e-3) && near(box[1], 21.5, 1e-3) && near(lo, 47.6, 2e-3) && near(hi, 48.8, 2e-3), `box 100 long: the lip follows (${lo.toFixed(3)} to ${hi.toFixed(3)}) ${(await bad()).join()}`);

  // 7. save and open again
  const saved = JSON.parse(lipped);
  ok(saved.version >= 13 && saved.features.some((x) => x.type === 'lipgroove'), `saved as file version ${saved.version}`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 }); await settle();
  await open(lipped, 'Bottom.partcraft.json');
  f = await feat();
  ok(f?.width === 1.2 && f.side === 'inner' && (await bad()).length === 0 && near((await vol()) - v0, added, 1e-3), 'reload and open again: kept');

  // 2 and 6. the groove on the second half; Paste sizes
  await open(top, 'Top.partcraft.json');
  await addOnRim();
  f = await feat();
  await choose('lip-mode', 'groove');
  await setField('width', 0.9); await setField('height', 1);
  await choose('lip-fit', 'loose');
  await page.click('[data-props] [data-lip-paste]'); await settle();
  f = await feat(); n = await note();
  ok(f.mode === 'groove' && f.side === 'inner' && f.width === 1.2 && f.height === 1.5 && f.gap === 0.2 && f.taper === 0 && f.chamfer === 0, 'Paste sizes: 1.2, 1.5, gap 0.2 arrive in the groove of the other part');
  ok(near(Number(n?.lipWidth), 1.6, 1e-9) && near(Number(n?.lipDepth), 1.7, 1e-9) && /Rim left outside it: 1 mm/.test(n.text) && /same side, width, height/.test(await props()), 'the panel says: ' + n?.text);
  [lo, hi] = await reach(18.3);
  ok((await bad()).length === 0 && near(lo, 37.6, 2e-3) && near(hi, 39.0, 2e-3), `groove floor 1.7 down, from the wall face ${lo.toFixed(3)} to ${hi.toFixed(3)}: a step 1.4 into the wall (cut 1.6 wide)`);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw148-4-groove');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await page.selectOption('[data-section-plane]', 'right');
  await pc(() => { window.partcraft.view.view('right'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw148-5-groove-section');
  await page.keyboard.press('x'); await page.waitForTimeout(200);
  const grooved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  await setField('height', 30);
  msg = (await bad()).join();
  ok(/deeper than the wall is tall: 20/.test(msg), 'depth 30 on the 20 box refused: ' + msg);
  await setField('height', 1.5);
  await choose('lip-side', 'middle'); n = await note();
  ok((await bad()).length === 0 && /0\.4 mm inside, 0\.4 mm outside/.test(n?.text || ''), 'middle side: a true groove, ' + n?.text);

  // 3. the two halves rim to rim in an assembly
  const asm = await pc(async ([a, b]) => {
    const A = await import('/assets/apps/partcraft/dev/assembly.js'), P = await import('/assets/apps/partcraft/dev/part.js');
    const asm = A.newAssembly('Case');
    A.insertPart(asm, P.readPart(a));
    A.insertPart(asm, P.readPart(b), { place: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 50, 40, 1] });   // turned over onto the rim
    return A.toJSON(asm);
  }, [lipped, grooved]);
  await pc((t) => window.partcraft.openText(t, 'Case.partcraft-asm.json'), asm);
  await pc(() => window.partcraft.asmBuilt());
  await h.tool('asm-check');
  await page.waitForTimeout(1500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-clashes] li')].map((li) => li.dataset.clashKind + ': ' + li.textContent.trim().slice(0, 90)));
  ok(!rows.some((x) => /^overlap/.test(x)), 'Check assembly: no overlap between the halves; ' + (rows.join(' | ') || 'nothing listed') + ' / ' + (await h.statusText()));
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw148-6-assembly');

  const help = await pc(async () => { const r = await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' }); return (await r.text()).includes('lip-and-groove'); });
  ok(help, 'the help bundle holds the Lip and groove topic');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
