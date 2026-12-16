#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 420
/**
 * browser-blocks.mjs — 3D solids inside blocks on the lab's 3D tab (MW.770). A DWG with one solid in a block referenced
 * three times (turned, mirrored, nested): the 3D tab shows three; a moved reference moves its solid, an erased one takes it
 * away; a layer turned off hides; STL export; Save as DWG and reopen.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/acis/browser-blocks.mjs [--shots dir]     (root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { blockDrawing } from './fixtures.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CC = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/mw770');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

// the fixture DWG, made by the lab's own writer
const imp = (f) => import(pathToFileURL(path.join(CC, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(CC, 'lang/en.json'), 'utf8')) });
const { Doc } = await imp('doc.js');
const { saveDwg } = await imp('dwg-save.js');
const made = new Doc(); made.load(blockDrawing());
const FILE = path.join(SHOTS, 'block-solids.dwg');
fs.writeFileSync(FILE, saveDwg(made, { version: '2018' }).bytes);

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('cadcraft.cmdline'); } catch { /* private window */ } });
const problems = [];
let page;

async function open(file) {
  if (page) await page.close();
  page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.setInputFiles('[data-file]', file);
  const asked = await page.waitForSelector('[data-acis-open-quality]', { timeout: 30000 }).catch(() => null);
  ok(!!asked, 'opening asks how finely the curved faces are drawn (solids are in a block only)');
  if (asked) await page.click('dialog [data-key="go"]');
  await page.waitForFunction(() => window.cadcraft.doc.blocks.get('PART')?.solids?.length === 1, null, { timeout: 30000 });
}
const tab = async (name) => { await page.locator('[data-tabs] [role="tab"]', { hasText: name }).first().click(); await page.waitForTimeout(700); };
/** the meshes the 3D tab draws: their boxes in drawing units (mm) */
const drawn = () => page.evaluate(() => {
  const v = window.cadcraft.host.ws3d.view3d, p = v.solidGroup.position, out = [];
  for (const o of v.solidGroup.children) if (o.isMesh) {
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    out.push([b.min.x + p.x, b.min.y + p.y, b.min.z + p.z, b.max.x + p.x, b.max.y + p.y, b.max.z + p.z].map((n) => Math.round(n * 1000) + 0).join(','));
  }
  return out.sort();
});
async function to3d(n) {
  await tab('3D');
  await page.waitForFunction((n) => window.cadcraft.host.ws3d?.view3d?.solidGroup?.children.filter((o) => o.isMesh).length === n, n, { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => window.cadcraft.host.ws3d.fit());
  await page.waitForTimeout(700);
  return drawn();
}
const type = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
const clickAt = async (x, y) => {
  const p = await page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(200); await page.mouse.click(p.x, p.y); await page.waitForTimeout(300);
};
const zoom = async () => { await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -200, y: -500 }, { x: 4200, y: 1300 })); await page.waitForTimeout(500); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const same = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort());
const TURNED = '800,100,0,1000,500,150', MIRRORED = '1500,0,0,1900,200,150', NESTED = '3100,300,250,3500,500,400';
const MOVED = '1500,600,0,1900,800,150';

try {
  await open(FILE);
  await zoom();
  await shot('1-plan');
  let got = await to3d(3);
  ok(same(got, [TURNED, MIRRORED, NESTED]), '3D tab: three solids where the references put them', JSON.stringify(got));
  const said = await page.evaluate(() => document.body.innerText.match(/3D solids: \d+ drawn, \d+ faces\./)?.[0] || '');
  ok(said === '3D solids: 3 drawn, 18 faces.', 'the command line counts them', said);
  await shot('2-3d-three');

  await tab('Model');
  await zoom();
  await type('MOVE'); await clickAt(1500, 100); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  await type('0,0'); await type('0,600');
  got = await to3d(3);
  ok(same(got, [TURNED, MOVED, NESTED]), 'a reference moved in 2D: its solid moved', JSON.stringify(got));
  await shot('3-3d-moved');

  await tab('Model');
  await zoom();
  await type('ERASE'); await clickAt(1500, 700); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  got = await to3d(2);
  ok(same(got, [TURNED, NESTED]), 'the reference erased: its solid is gone', JSON.stringify(got));
  await shot('4-3d-erased');

  await tab('Model');
  await type('U');
  got = await to3d(3);
  ok(same(got, [TURNED, MOVED, NESTED]), 'undo brings it back', JSON.stringify(got));

  await tab('Model');
  await zoom();
  await type('LAYOFF'); await clickAt(1500, 700); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const off = await page.evaluate(() => [...window.cadcraft.doc.layers.values()].filter((l) => !l.on).map((l) => l.name));
  ok(off.join() === 'RED', 'LAYOFF on the reference turns its layer off', off.join());
  got = await to3d(2);
  ok(same(got, [TURNED, NESTED]), 'the layer off: its solid is hidden', JSON.stringify(got));
  await shot('5-3d-layer-off');
  await tab('Model');
  await type('LAYON');
  got = await to3d(3);
  ok(same(got, [TURNED, MOVED, NESTED]), 'the layer on again: shown', JSON.stringify(got));

  const [stl] = await Promise.all([page.waitForEvent('download'), type('STLOUT')]);
  const bytes = fs.readFileSync(await stl.path());
  ok(bytes.readUInt32LE(80) === 36, 'STL export holds the three copies once (36 triangles)', String(bytes.readUInt32LE(80)));

  await tab('Model');
  const [dl] = await Promise.all([page.waitForEvent('download'), type('SAVE')]);
  const SAVED = path.join(SHOTS, 'saved.dwg');
  await dl.saveAs(SAVED);
  await open(SAVED);
  got = await to3d(3);
  ok(same(got, [TURNED, MOVED, NESTED]), 'saved as DWG and reopened: the same picture', JSON.stringify(got));
  const kept = await page.evaluate(() => ({ top: window.cadcraft.doc.solids.length, part: window.cadcraft.doc.blocks.get('PART').solids.length, nest: window.cadcraft.doc.blocks.get('NEST')?.solids?.length || 0 }));
  ok(kept.top === 0 && kept.part === 1 && kept.nest === 0, 'no extra copies: one solid, still in its block', JSON.stringify(kept));
  await shot('6-reopened');
  ok(!problems.length, 'no page errors', problems.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e?.stack || e));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
