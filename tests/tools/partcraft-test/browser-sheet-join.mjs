/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-sheet-join.mjs — 0.15 MW.484: Join by bend in /lab/partcraft, a person's path (menu, clicks on two edges, the
 * panel, Lay flat, bend table, the radius edited, Undo, reopen, the refusal).
 *   tools/gpu-remote/run.sh --session mw484 --lab -- tools/partcraft-test/browser-sheet-join.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
const { quietInit } = await import('./browser-harness.mjs');
const OUT = path.join(REPO, 'tmp/mw484');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); localStorage.removeItem('cc-workspace'); } catch { /* no storage */ } });
await quietInit(ctx);
const page = await ctx.newPage();
const problems = [];
let n429 = 0;   // the shared lab's request limit is not a fault of the feature
page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) n429++; else problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => page.evaluate(() => window.partcraft.built());
const shot = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ ...f, status: window.partcraft.regen.results.get(f.id)?.status, message: window.partcraft.regen.results.get(f.id)?.message, info: window.partcraft.regen.results.get(f.id)?.info })));
const join = async () => (await feats()).find((f) => f.type === 'sheetjoin');
const stats = () => pc(() => ({ v: window.partcraft.regen.stats.volume, bodies: window.partcraft.regen.stats.bodies }));
const look = async (d) => { await pc((a) => { const v = window.partcraft.view, V = v.camera.position.constructor; v.lookAlong(new V(...a).normalize(), new V(0, 0, 1)); v.fit(); }, d); await page.waitForTimeout(700); };
const clickAt = async (p) => {
  const [x, y] = await pc((q0) => { const v = window.partcraft.view; const q = v.camera.position.clone().set(...q0).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  await page.mouse.click(x, y); await built();
};
/** Two walls: a flat one z 0…2, x 10…30, and an upright one x 0…2, z 10…40; both 50 along y. */
const two = () => pc(() => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Two walls');
  const wall = (plane, a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk }); P.addFeature(part, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44 }); };
  wall('front', [10, 0], [30, 50]);
  wall('right', [-40, 0], [-10, 50]);
  return P.toJSON ? P.toJSON(part) : JSON.stringify(part);
});
const openText = async (t) => { await pc((x) => window.partcraft.openText(x, 'TwoWalls.partcraft.json'), t); await built(); };
const flatFacts = async () => {
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg], [data-sheet-flat-block] .pc-msg', { timeout: 30000 });
  return (await page.textContent('[data-sheet-flat-block]')).replace(/\s+/g, ' ');
};
const save = async (sel, name) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const f = path.join(OUT, name); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); };
const radiusBox = () => page.locator('[data-props] label', { hasText: /radius/i }).locator('xpath=following-sibling::*[1]/descendant-or-self::input[@type!="checkbox"]').last();

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  console.log('url ' + page.url() + ' | ' + await machine(page));
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  if (await page.$('[data-workspace]')) { await page.selectOption('[data-workspace]', 'design'); await page.waitForFunction(() => window.partcraft.workspace === 'design'); }   // the Features menu is the Design workspace's
  await openText(await two());
  let s0 = await stats();
  ok((await feats()).every((f) => f.status === 'ok') && s0.bodies === 2, `two walls, ${s0.bodies} bodies`);

  // menu, then two clicks on edges in the view
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="sheetjoin"]'); await built();
  ok(!!(await join()), 'the menu adds Join by bend');
  await look([-0.45, -0.55, -0.7]);
  await clickAt([10, 25, 2]);
  await shot('01-first-edge');
  await clickAt([2, 25, 10]);
  let j = await join();
  ok(j.edges.length === 2 && j.status === 'ok', `two clicked edges: ${j.status} ${j.message || ''}`);
  const s1 = await stats();
  ok(s1.bodies === 1, 'one body');
  const card = async () => (await page.textContent('[data-props]')).replace(/\s+/g, ' ');
  ok(await page.textContent('[data-join-angle]') === '90°' && (await page.textContent('[data-join-wall="1"]')) === 'extended 6 mm' && (await page.textContent('[data-join-wall="2"]')) === 'extended 6 mm', 'card: 90°, extended 6 mm on both walls');
  await look([-0.5, -0.8, -0.35]); await shot('02-joined');

  const facts = await flatFacts();
  ok(/50 × 66\.524|66\.524 × 50/.test(facts) && /Bends ?1/.test(facts) && /Join/i.test(facts) && /allowance 4\.524/i.test(facts), 'flat 66.524 × 50, one bend, allowance 4.524: ' + facts.slice(0, 260));
  ok(await page.locator('[data-sheet-flat-svg] line.pc-flat-bend').count() === 1, 'one bend line in the preview');
  await shot('03-flat');
  const csv = await save('[data-props] [data-sheet-bend-table]', 'bends.csv');
  ok(/JoinBend1,.*90,2,4\.523893/.test(csv), 'bend table CSV: ' + csv.split(/\r?\n/)[1]);
  const dxf = await save('[data-props] [data-sheet-dxf]', 'flat.dxf');
  ok(/BEND/.test(dxf), 'DXF saved with a bend layer');

  // radius: own radius 5
  await page.getByLabel("Use the sheet's bend radius").uncheck(); await built();
  const box = radiusBox(); await box.fill('5'); await box.press('Enter'); await built();
  j = await join();
  ok(j.r === 5 && j.status === 'ok' && Math.abs(j.info.join.changes[0] - 3) < 1e-9, `radius 5 rebuilds: extend ${j.info?.join?.changes[0]}`);
  await shot('04-radius5');
  await page.keyboard.press('Control+z'); await built(); j = await join();
  ok(j.r === 2 && Math.abs(j.info.join.changes[0] - 6) < 1e-9, `Undo: radius ${j.r}`);

  // save and reopen
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await two()); await openText(text);
  j = await join(); const s2 = await stats();
  ok(j && j.status === 'ok' && s2.bodies === 1 && Math.abs(s2.v - (await stats()).v) < 1e-9 && JSON.parse(text).version === 120, `reopened: ${j?.status}, one body, file version ${JSON.parse(text).version}`);

  // a wall changed afterwards
  await pc(() => { const { part, P } = window.partcraft; void P; return part.features.length; });
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.filter((f) => f.type === 'sheetbase')[0].id));
  const depthless = await pc(() => { const t = JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)); const sk = t.features[0].sketch; for (const e of sk.entities) if (e.type === 'point' && Math.abs(e.x - 30) < 1e-9) e.x = 45; return JSON.stringify(t); });
  await openText(depthless); j = await join();
  ok(j.status === 'ok' && (await stats()).v > s2.v + 1400, 'wall one made 15 longer: the join follows');

  // Undo removes the join
  await openText(await two());
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="sheetjoin"]'); await built();
  await look([-0.45, -0.55, -0.7]);
  await clickAt([10, 25, 2]);
  await clickAt([2, 0, 25]);   // the upright wall's side edge: not parallel
  j = await join();
  ok(j.status !== 'ok' && /not parallel/.test(j.message || ''), 'edges not parallel are refused: ' + j.message);
  ok(/not parallel/.test(await card() + await page.textContent('[data-status]') + await page.textContent('body')), 'the refusal is shown');
  await shot('05-refused');
  await page.keyboard.press('Control+z'); await built(); await page.keyboard.press('Control+z'); await built();
  ok(!(await join()) && (await stats()).bodies === 2, 'Undo takes the join away, two bodies again');
  ok(!problems.length, `no console errors (${n429} lab request-limit 429s set aside): ` + problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await shot('zz-failure').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
