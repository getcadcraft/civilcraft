#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw649.mjs — 0.15 MW.649 on https://getcadcraft.com/lab/partcraft (the mesh kernel), on the workstation:
 * a box, click its top face, Seating pad, pick the 12.7 × 3.5 rubber foot, Printed pad (a second body; the STL holds it); click a side wall,
 * Hole here, 20 mm, Print shape Automatic (teardrop), 10 mm (round), Flat roof; Tapped with a print shape (refused in words); save, reload, open.
 *   tools/gpu-remote/run.sh --session mw649 --lab -- tools/partcraft-test/browser-mw649.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw649/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
// the test account's library sign-in calls are rate limited when the page is loaded again: not part of this check
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/(library|account)\//.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const load = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await settle(); await noRecover(); };
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const shot = async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { f: JSON.parse(JSON.stringify(f)), status: r?.status, message: r?.message || '' }; });
const bounds = () => pc(() => { const p = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); } return { lo, hi }; });
const clickPoint = async (p) => {
  const at = await pc((p) => { const v = new window.partcraft.host.THREE.Vector3(...p).project(window.partcraft.view.camera), r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, p);
  await page.mouse.click(at.x, at.y); await page.waitForTimeout(300);
  return pc(() => ({ kind: window.partcraft.pick?.kind, point: window.partcraft.pick?.point }));
};
const field = async (k, v) => { const id = (await last()).f.id, i = page.locator(`[data-props] input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const typeIn = async (sel, v) => { const i = page.locator(sel).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const pickIn = async (sel, v) => { await page.locator(sel).first().selectOption(v); await settle(); };
const data = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [data-${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const box = () => pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('Box'); P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 40, height: 40 }); window.partcraft.openText(P.toJSON(part), 'Box.partcraft.json'); });
/** The hole's vertices on the wall it was drilled in (z = the wall), within 15 mm of its centre: how far up and down they reach from it. */
const reach = (c, zw, R) => pc(({ c, zw, R }) => { const p = window.partcraft.regen.mesh.positions; let up = 0, down = 0, topW = [1e9, -1e9]; const near = []; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - zw) < 1e-4 && Math.hypot(p[i] - c[0], p[i + 1] - c[1]) < R) near.push([p[i] - c[0], p[i + 1] - c[1]]); for (const [, y] of near) { up = Math.max(up, y); down = Math.min(down, y); } for (const [x, y] of near) if (Math.abs(y - up) < 1e-4) { topW = [Math.min(topW[0], x), Math.max(topW[1], x)]; } return { up, down, flat: topW[1] - topW[0] }; }, { c, zw, R });
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t;

try {
  await load();
  console.log('\n== MW.649 rubber foot seat and printed pad');
  await box(); await settle(); await noRecover();
  let b = await bounds();
  const picked = await clickPoint([(b.lo[0] + b.hi[0]) / 2, b.hi[1], (b.lo[2] + b.hi[2]) / 2]);
  ok(picked.kind === 'face' && near(picked.point[1], b.hi[1], 1e-3), 'the top face is picked');
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="hardware-seatpad"]'); await settle();
  await pickIn('[data-props] select[data-seat-bumper]', 'r12.7x3.5');
  let s = await last(); const note = await data('bumper-depth');
  ok(s.status === 'ok' && s.f.bumper === 'r12.7x3.5', 'the size is kept on the pad: ' + s.message);
  ok(note && +note.bumperDepth === 2.5 && +note.bumperProud === 1 && +note.bumperWide === 13.1, 'the panel reads it: ' + note?.text);
  await page.locator('[data-props] label', { hasText: 'Printed pad' }).first().click(); await settle();
  s = await last();
  const bodies = await pc(() => window.partcraft.regen.stats.bodies), foot = await data('bumper-foot');
  ok(s.f.printedPad === true && bodies === 2 && foot, 'Printed pad: two bodies, ' + foot?.text);
  await shot('1-seat-and-foot');
  const b2 = await bounds();
  ok(near(b2.hi[0] - b.hi[0], 5 + 12.7, 0.1) && near(b2.lo[1], b.lo[1], 1e-4), `the foot lies beside the box on its bed level (+${(b2.hi[0] - b.hi[0]).toFixed(3)} mm in x)`);
  await page.click('.pc-tools details:has([data-cmd="export-stl"]) > summary');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('.pc-tools [data-cmd="export-stl"]')]);
  const stl = fs.readFileSync(await dl.path()); let mx = -1e9, footTris = 0, footTop = -1e9;
  for (let t = 0; t < stl.readUInt32LE(80); t++) { const o = 84 + t * 50 + 12; let all = true; for (let v = 0; v < 3; v++) { const x = stl.readFloatLE(o + v * 12); mx = Math.max(mx, x); if (x < b.hi[0] + 4.9) all = false; } if (all) { footTris++; for (let v = 0; v < 3; v++) footTop = Math.max(footTop, stl.readFloatLE(o + v * 12 + 8)); } }
  ok(footTris > 30 && near(mx, b2.hi[0], 1e-3) && near(footTop - b.lo[1], 3.5, 1e-3), `the STL has the foot: ${footTris} triangles, ${(footTop - b.lo[1]).toFixed(3)} high (Z up)`);

  console.log('\n== MW.649 sideways hole');
  await box(); await settle(); await noRecover();
  b = await bounds();
  const zw = b.hi[2], c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2];
  const wall = await clickPoint([c[0], c[1], zw]);
  ok(wall.kind === 'face' && near(wall.point[2], zw, 1e-3), 'the side wall is picked');
  await page.locator('[data-props] button', { hasText: 'Hole here' }).first().click(); await settle();
  const h = [wall.point[0], wall.point[1]];
  await field('d', 20);
  await pickIn('[data-props] select[data-hole-shape]', 'auto');
  let n = await data('hole-shape-note'), r = await reach(h, zw, 15), q = await last();
  ok(q.status === 'ok' && q.f.printShape === 'auto' && n?.holeShapeNote === 'teardrop', '20 mm, Automatic: teardrop. ' + n?.text + ' ' + q.message);
  ok(near(r.up, 10 * Math.SQRT2) && near(r.down, -10), `the point is up: ${r.up.toFixed(3)} above, ${(-r.down).toFixed(3)} below the centre`);
  await pc(() => window.partcraft.view.canvas && null);
  const front = async (name) => { await page.click('.pc-tools details:has([data-cmd="view-front"]) > summary').catch(() => {}); await page.click('.pc-tools [data-cmd="view-front"]').catch(() => {}); await page.waitForTimeout(500); await shot(name); };
  await front('2-teardrop');
  await field('d', 10);
  n = await data('hole-shape-note'); r = await reach(h, zw, 10);
  ok(n?.holeShapeNote === 'round' || n?.holeShapeNote === 'small', '10 mm: round. ' + n?.text);
  ok(near(r.up, 5) && near(r.down, -5), `round: ${r.up.toFixed(3)} above`);
  await field('d', 20);
  await pickIn('[data-props] select[data-hole-shape]', 'flatroof');
  r = await reach(h, zw, 15); n = await data('hole-shape-note');
  ok((await last()).status === 'ok' && near(r.up, 10) && near(r.flat, 20 * (Math.SQRT2 - 1)), `Flat roof: top ${r.up.toFixed(3)} above the centre, ${r.flat.toFixed(3)} wide. ${n?.text}`);
  await front('3-flatroof');
  await pickIn('[data-props] select[data-hole-shape]', 'teardrop');
  await pickIn('[data-props] select:has(option[value="tapped"])', 'tapped');
  q = await last();
  ok(q.status === 'error' && /simple hole only/.test(q.message), 'Tapped with a teardrop is refused in words: ' + q.message);
  ok(/simple hole only/.test(await page.textContent('body')), 'the words are on the page');
  await shot('4-tapped-refused');
  await pickIn('[data-props] select:has(option[value="tapped"])', 'simple');

  console.log('\n== MW.649 save, reload');
  await pickIn('[data-props] select[data-hole-shape]', 'auto');
  await typeIn('[data-props] input[data-hole-round-up-to]', 12);
  await typeIn('[data-props] input[data-hole-roof-tip]', 100);
  ok((await last()).f.roundUpTo === 12 && (await last()).f.roofTip === 100, 'typed Round up to 12 and roof angle 100 are kept on the hole');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await box(); await settle();
  b = await bounds();
  await clickPoint([0.5 * (b.lo[0] + b.hi[0]), b.hi[1], 0.5 * (b.lo[2] + b.hi[2])]);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="hardware-seatpad"]'); await settle();
  await pickIn('[data-props] select[data-seat-bumper]', 's10x3'); await typeIn('[data-props] input[data-seat-proud]', 0.5);
  const half = await data('bumper-depth');
  ok(+half?.bumperDepth === 2.5 && +half?.bumperProud === 0.5, 'typed 0.5 proud: ' + half?.text);
  const saved2 = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await load();
  await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), saved); await settle(); await noRecover();
  q = await last();
  ok(JSON.parse(saved).version >= 57 && q.f.printShape === 'auto' && q.f.roundUpTo === 12 && q.f.roofTip === 100 && q.status === 'ok', 'after a reload the hole keeps Print shape and Round up to: version ' + JSON.parse(saved).version + ' ' + JSON.stringify(q).slice(0, 300));
  await pc((t) => window.partcraft.openText(t, 'y.partcraft.json'), saved2); await settle(); await noRecover();
  q = await last();
  ok(q.f.bumper === 's10x3' && q.f.proud === 0.5 && q.status === 'ok', 'and the pad keeps its foot size and how proud it stands ' + JSON.stringify(q).slice(0, 300));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ').slice(0, 500) : ''));
} catch (e) {
  ok(false, 'the run threw: ' + (e && e.stack || e));
  await shot('zz-failure').catch(() => {});
}
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
