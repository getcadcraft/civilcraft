#!/usr/bin/env node
// lane: browser
// time-limit: 300
// gpu-with: tools/bimcraft-test/fixtures/painted-walls.ifc
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-looks-textures.mjs: MW.353 in /lab/bimcraft. A model with painted walls (brick-red paint, from `node bin/test-bimcraft.mjs --r47
 * --make-fixture`) shows its pictures in the Shaded look; the looks (Clay, Toon, Hidden line, Sketch, Line and wash, Watercolor) draw their
 * own surfaces, so the pictures go while a look is on and come back with Shaded; a look and the pictures do not fight on a sheet either:
 * the saved picture of the view (snapshot) of Clay differs from the picture of Shaded.
 *   tools/gpu-remote/run.sh --session mw353tex --lab -- tools/bimcraft-test/browser-looks-textures.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURE = path.join(REPO, 'tools/bimcraft-test/fixtures/painted-walls.ifc');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of (429|404)|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const meshes = () => page.evaluate(() => window.bimcraftLiveTex ? window.bimcraftLiveTex.info().meshes : -1);
const look = (l) => page.evaluate((n) => { document.querySelector('[data-canvas]').viewer.setLook(n); }, l);
const snap = () => page.evaluate(() => document.querySelector('[data-canvas]').viewer.snapshot());
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.liveTextures'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.setInputFiles('[data-file]', FIXTURE);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForFunction(() => window.bimcraftLiveTex && window.bimcraftLiveTex.info().meshes > 0, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  ok(await meshes() > 0, 'Shaded: the painted walls are drawn with their pictures', await meshes());
  const shaded = await snap();
  for (const l of ['clay', 'toon', 'hidden', 'sketch', 'wash', 'water']) {
    await look(l); await page.waitForTimeout(500);
    ok(await meshes() === 0, l + ': the pictures are off while the look is on', await meshes());
  }
  await look('clay'); await page.waitForTimeout(500);
  const clay = await snap();
  ok(clay !== shaded, 'the picture of the view in Clay is not the picture of Shaded');
  await look('shaded'); await page.waitForTimeout(800);
  ok(await meshes() > 0, 'back to Shaded: the pictures come back', await meshes());
  // a saved 3D view with a look, drawn for a sheet while the screen is Shaded with its pictures: the pictures stay off it (the picture is the
  // same as one drawn with the pictures hidden by hand), and are back on screen afterwards
  const sheetPics = await page.evaluate(async () => {
    const SH = await import('/assets/apps/bimcraft/dev/sheet-3d.js');
    const v = document.querySelector('[data-canvas]').viewer, c = v.camera, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const d = c.getWorldDirection(c.position.clone()), p = c.position;
    const view = { name: 'T', pos: [p.x, -p.z, p.y], dir: [d.x, -d.z, d.y], fov: c.fov || 50, look: 'clay', time: 12 };
    const make = () => SH.views3dSheet({ viewer: v, views: [view], C: I })[0].picture(200, 150)?.href || null;
    const live = () => { let n = 0; v.scene.traverse((o) => { if (o.userData?.liveTexture && o.visible) n++; }); return n; };
    const before = live(), a = make(), afterA = live();
    const hidden = []; v.scene.traverse((o) => { if (o.userData?.liveTexture) { hidden.push(o); o.visible = false; } });
    const b = make(); for (const o of hidden) o.visible = true;
    return { before, afterA, same: !!a && a === b, a: a ? a.length : 0 };
  });
  ok(sheetPics.before > 0 && sheetPics.afterA === sheetPics.before, 'the pictures are back on screen after the sheet picture is drawn', sheetPics);
  ok(sheetPics.same, 'a Clay view on a sheet has no painted pictures on it', sheetPics);
  ok(!problems.length, 'no console errors', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); } finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
