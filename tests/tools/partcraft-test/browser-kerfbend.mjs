#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-kerfbend.mjs — 0.14 MW.184 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Kerf bend: a 400 x 100 x 12 board, its top face clicked, the command from Features > More; zone from 150, radius 80, 90°, cut 3,
 * skin 1.5 (read-out against numbers worked here), radius 10 and 0.1, skin 2, through slots on a 3 mm sheet, Show bent (STL stays
 * flat, an edit switches the picture off), a picked edge, save and reopen.
 *   node tools/partcraft-test/browser-kerfbend.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw184/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const info = (id) => pc((i) => { const r = window.partcraft.regen.results.get(i); return r ? { status: r.status, message: r.message, warning: r.warning, info: r.info ? JSON.parse(JSON.stringify(r.info)) : null } : null; }, id);
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${c}"]`); await settle(); };
const field = async (name, v) => { const i = page.locator(`[data-props] [data-kerf="${name}"]`).first(); const inp = (await i.evaluate((e) => e.tagName)) === 'INPUT' ? i : i.locator('input').first(); await inp.fill(String(v)); await inp.press('Enter'); await settle(); };
const choose = async (name, v) => { await page.selectOption(`[data-props] select[data-kerf="${name}"]`, v); await settle(); };
const props = () => page.textContent('[data-props]').catch(() => '');
const status = () => h.statusText();
const mark = (c) => console.log('\n== ' + c);
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const clickAt = async (w) => { const [x, y] = await toPage(w); await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(350); };
const boardJson = (W, H, T) => pc(async ([w, hh, t]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Board'); const s = S.newSketch(); S.addRect(s, [0, 0], [w, hh]);
  const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
  P.addFeature(part, 'extrude', { sketch: a.id, depth: t });
  return P.toJSON(part);
}, [W, H, T]);
const openBoard = async (W, H, T) => { const j = await boardJson(W, H, T); await pc((x) => window.partcraft.openText(x, 'board.partcraft.json'), j); await settle(); await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(600); };
/** The STL's size along x, y, z, sorted. */
const stlSize = () => pc(() => {
  const buf = window.partcraft.exportBytes('stl'), dv = new DataView(buf.buffer ?? buf, buf.byteOffset ?? 0), n = dv.getUint32(80, true);
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = dv.getFloat32(84 + t * 50 + 12 + k * 12 + c * 4, true); mn[c] = Math.min(mn[c], v); mx[c] = Math.max(mx[c], v); }
  return { tris: n, size: mx.map((v, i) => +(v - mn[i]).toFixed(3)).sort((a, b) => a - b) };
});
const overlay = () => pc(() => { const o = window.partcraft.view.overlays.get('kerfbend-bent'); return { up: !!o, partVisible: window.partcraft.view.partVisible, ...(o ? o.userData.bent : {}) }; });

try {
  mark('1. a 400 x 100 x 12 board, saw cuts');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await openBoard(400, 100, 12);
  const V0 = 400 * 100 * 12;
  ok(near(await vol(), V0, 1e-3), 'board volume ' + (await vol()));
  await cmd('kerfbend');
  ok(/Select the flat face/.test(await status()), 'with nothing selected it says what to select: ' + (await status()));
  await clickAt([60, 50, 12]);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.ref?.name || k.info?.name } : null; });
  ok(pk?.kind === 'face' && /\.end$/.test(pk.name || ''), 'a click picks the top face: ' + JSON.stringify(pk));
  await cmd('kerfbend');
  const id = await pc(() => window.partcraft.part.features.at(-1).id);
  let f = await feat(id), r = await info(id);
  ok(f.type === 'kerfbend' && f.radius === 80 && f.bendAngle === 90 && f.kerf === 3 && f.skin === 1.5 && r.status === 'ok', 'added with radius 80, 90°, cut 3, skin 1.5: ' + r.status + ' ' + (r.message || ''));
  await field('start', 150);
  r = await info(id); f = await feat(id);
  const A = Math.PI / 2, per = 2 * Math.atan(3 / 21), n = Math.ceil(A / per), L = (80 + 10.5 + 0.75) * A;
  ok(f.start === 150 && r.info.cuts === n && n === 6 && near(r.info.spacing, L / n, 1e-9) && near(r.info.perCut, per * 180 / Math.PI, 1e-9), `zone from 150: ${r.info.cuts} cuts, ${r.info.spacing.toFixed(4)} apart, ${r.info.perCut.toFixed(4)}° each`);
  ok(near(V0 - await vol(), 6 * 3 * 10.5 * 100, 0.1), 'removed ' + (V0 - await vol()).toFixed(2) + ' (6 x 3 x 10.5 x 100)');
  let txt = await props();
  ok(txt.includes('Cuts: 6, 23.89 mm apart center to center. Each closes 16.26°.') && txt.includes('Zone 143.34 mm long from 150 mm') && txt.includes('Smallest radius: 0.21 mm.'), 'read-out: ' + (txt.match(/Cuts:.*?Smallest radius: [^T]*/) || [''])[0]);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw184-1-saw');

  mark('2. small radius');
  await field('radius', 10);
  r = await info(id);
  ok(r.status === 'ok' && !r.warning && r.info.cuts === 6 && near(r.info.spacing, 21.25 * A / 6, 1e-9), `radius 10 builds: spacing ${r.info.spacing.toFixed(3)} (cut 3, so inside the limit of 0.21)`);
  await field('radius', 3);
  r = await info(id);
  ok(r.status === 'ok' && /may break/.test(r.warning || '') && /may break/.test(await props()), 'radius 3: warned, ' + r.warning);
  await field('radius', 0.1);
  r = await info(id);
  ok(r.status === 'error' && /below the smallest these cuts allow \(0\.209156 mm\)/.test(r.message) && near(await vol(), V0, 1e-3), 'radius 0.1 refused in words: ' + r.message);
  await shot('mw184-2-refused');
  await field('radius', 80);

  mark('3. skin 2');
  await field('skin', 2);
  r = await info(id);
  const n2 = Math.ceil(A / (2 * Math.atan(3 / 20)));
  ok(r.info.depth === 10 && r.info.cuts === n2 && near(V0 - await vol(), n2 * 3 * 10 * 100, 0.1), `skin 2: depth ${r.info.depth}, ${r.info.cuts} cuts`);
  await field('skin', 5);
  r = await info(id);
  ok(r.info.depth === 7 && r.info.cuts === 4, `skin 5: depth ${r.info.depth}, the count changes to ${r.info.cuts}`);
  await field('skin', 1.5);

  mark('5. Show bent');
  const flat = await stlSize();
  ok(flat.size.join() === '12,100,400', 'STL of the part: ' + flat.size.join(' x '));
  await page.click('[data-props] [data-kerf="bent"]'); await page.waitForTimeout(500);
  let o = await overlay();
  const rise = o.up ? o.max[2] - o.min[2] : 0;
  // by hand: past the zone 400 - 150 - 143.34 = 106.66 stands upright over the 80 mm radius, its cut face at x = 150 + 80
  ok(o.up && !o.partVisible && near(o.max[2], 12 + 80 + (400 - 150 - L), 0.05) && near(o.max[0], 150 + 80 + 12, 0.05), `drawn bent: reaches x ${o.max?.[0].toFixed(2)}, z ${o.max?.[2].toFixed(2)} (rise ${rise.toFixed(2)})`);
  ok(/part itself is flat/.test(await status()), 'the status line says the part is flat: ' + (await status()));
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  await shot('mw184-5-bent-top');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  await shot('mw184-5-bent-iso');
  const during = await stlSize();
  ok(during.size.join() === '12,100,400' && during.tris === flat.tris, 'Export STL while bent is still the flat part: ' + during.size.join(' x '));
  ok(near(await vol(), V0 - 18900, 0.1), 'volume unchanged by the picture');
  await field('radius', 90);
  o = await overlay();
  ok(!o.up && o.partVisible, 'an edit switches the picture off');
  await page.click('[data-props] [data-kerf="bent"]'); await page.waitForTimeout(300);
  await page.click('[data-props] [data-kerf="bent"]'); await page.waitForTimeout(300);
  o = await overlay();
  ok(!o.up && o.partVisible, 'the button switches it on and off again');
  await field('radius', 80);

  mark('a picked edge');
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  await clickAt([0, 50, 12]);
  const ek = await pc(() => window.partcraft.pick?.kind || null);
  const opts = await page.$$eval('[data-props] select[data-kerf="along"] option', (x) => x.map((q) => q.value)).catch(() => []);
  ok(ek === 'edge' && opts.includes('pick'), 'a click on the short end edge offers it: ' + ek + ' ' + opts.join());
  if (opts.includes('pick')) {
    await choose('along', 'pick');
    r = await info(id);
    ok(r.status === 'error' && /does not fit/.test(r.message), 'along the 100 mm edge the 143 mm zone from 150 does not fit, said: ' + r.message);
    await choose('along', 'long');
    ok((await info(id)).status === 'ok', 'back to the longest edge');
  }

  mark('6. save and reopen');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const v1 = await vol();
  await openBoard(10, 10, 1);
  await pc((x) => window.partcraft.openText(x, 'kerf.partcraft.json'), saved); await settle();
  f = await feat(id);
  ok(f.type === 'kerfbend' && f.start === 150 && f.radius === 80 && f.kerf === 3 && f.skin === 1.5 && near(await vol(), v1, 1e-3) && (await bad()).length === 0, `reopened: start ${f.start}, radius ${f.radius}, volume ${(await vol()).toFixed(1)}, file version ${JSON.parse(saved).version}`);
  await page.keyboard.press('Escape');

  mark('4. slots on a 3 mm sheet');
  await openBoard(200, 100, 3);
  await clickAt([20, 50, 3]);
  await cmd('kerfbend');
  const s = await pc(() => window.partcraft.part.features.at(-1).id);
  await choose('kind', 'slots');
  await field('length', 60); await field('slotLength', 30); await field('gap', 5); await field('rowSpacing', 6); await field('slotKerf', 1);
  r = await info(s);
  // by hand: 10 rows; even rows 3 slots (25 + 30 + 25 = 80 mm), odd rows 4 (7.5 + 30 + 30 + 7.5 = 75 mm): 5 x 3 + 5 x 4 = 35 slots, 775 mm of 1 mm slot
  ok(r.status === 'ok' && r.info.rows === 10 && r.info.slots === 35 && near(r.info.open, 100 * 775 / 6000, 1e-3), `rows ${r.info?.rows}, slots ${r.info?.slots}, open ${r.info?.open} % ${r.message || ''}`);
  ok(near(200 * 100 * 3 - await vol(), 775 * 3, 0.1), 'cut right through: removed ' + (200 * 100 * 3 - await vol()).toFixed(2));
  txt = await props();
  ok(txt.includes('Rows: 10. Slots: 35. Open share of the zone: 12.92 %.') && /depends on the material/.test(txt), 'read-out: ' + (txt.match(/Rows:.*?mm\./) || [''])[0]);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  await shot('mw184-4-slots');
  await page.click('[data-props] [data-kerf="bent"]'); await page.waitForTimeout(500);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  await shot('mw184-4-slots-bent');
  ok((await overlay()).up, 'the slotted sheet can be shown bent');
  await page.keyboard.press('Control+z'); await settle();
  ok(!(await overlay()).up, 'undo switches the picture off');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
