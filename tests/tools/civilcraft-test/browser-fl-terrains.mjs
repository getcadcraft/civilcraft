#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fl-terrains.mjs — CivilCraft 0.12, suggestions #2168 (SU.2168) and #2115 (SU.2115) in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft: the Feature line tool's curve mode (tangent curves by PI, the radius typed in the
 * curve bar and taken from a point, back to tangents with C), the radius changed and a curve taken out in Properties, a PI
 * dragged on the plan, a broken-back curve found and made tangent; then trim / extend / break / join / reverse, and terrains:
 * the explorer and its right-click menu, lines and boundaries added, the terrain laid into the proposed surface, drawing a
 * line straight into a terrain, empty and delete, save and reopen.
 * Run as root; minted session (tag sg2168).   node tools/civilcraft-test/browser-fl-terrains.mjs   Shots in tmp/shots/civilcraft-fl-terrains/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-fl-terrains');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'sg2168'], { encoding: 'utf8' }) || '{}');

const points = [];
{ let n = 1; for (let x = 0; x <= 400; x += 20) for (let y = 0; y <= 300; y += 20) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'sg2168', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });   // Properties shows every section; no "New here?" offer (it sits over the corner the explorer's menu opens in)
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'sg2168.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length > 50);
  await page.waitForTimeout(600);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }   // the "New here?" offer sits over the corner the explorer's menu opens in
  const near = (a, b, e = 1e-3) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const PX = 1e-3;   // a click lands on a whole pixel: a few millionths of a foot from the place asked for at this zoom
  const E = (fn, arg) => page.evaluate(fn, arg);
  // off the 20 ft point grid, so a click is not taken by a survey point
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y, opts) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y, opts); await page.waitForTimeout(120); };
  const feats = () => E(() => window.civilcraft.project.state.features.map((f) => ({ id: f.id, name: f.name, closed: f.closed, use: f.use, pts: f.pts })));
  const status = () => E(() => [...document.querySelectorAll('[data-status]')].map((x) => x.textContent).join(' | '));
  const sel = (id) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i ? { kind: 'feature', id: i } : null); }, id).then(() => page.waitForTimeout(300));
  const focusPlan = () => E(() => document.querySelector('[data-over]').focus());
  const type = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await page.waitForTimeout(400); };
  const tangent = (id) => E(async (i) => { const m = await import(new URL('featureline-pi.js', [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)) || location.origin + '/assets/apps/civilcraft/dev/civilcraft.js').href); const f = window.civilcraft.project.state.features.find((x) => x.id === i); return { bad: m.nonTangent(f).length, nodes: m.nodesOf(f).map((d) => ({ curve: d.curve, x: d.x, y: d.y, r: d.r })) }; }, id);

  console.log('\n#2168 — the Feature line tool: tangent curves by PI');
  await focusPlan();
  await page.keyboard.press('l');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-fl-curvebar]').isVisible(), 'the Feature line tool shows the curve bar (Curve, Radius, Radius from a point)');
  ok(await page.locator('[data-fl-curve-r]').isDisabled(), 'the radius box waits until the curve mode is on');
  await click(30, 30);                       // a plain start
  await page.keyboard.press('c');
  ok(await page.locator('[data-fl-curve-toggle]').getAttribute('aria-pressed') === 'true' && !(await page.locator('[data-fl-curve-r]').isDisabled()), 'C turns tangent curves on: the bar shows it, the radius box opens');
  ok(await page.locator('[data-fl-curve-r]').inputValue() === '100', 'the radius starts at 100 ft');
  await type(page.locator('[data-fl-curve-r]'), 50);
  await focusPlan();
  await click(130, 30);                      // PI 2: R 50
  await click(130, 130);                     // PI 3: R 50 (for now)
  await page.screenshot({ path: path.join(SHOTS, '01-drawing-curve.png') });
  await click(230, 130);                     // PI 4
  // the radius of the curve at PI 3 from a point: the click snaps to the survey point (140, 120); the curve tangent to both lines
  // through it has 2(r − 10)² = r², r = 10(2 + √2) = 34.1421
  await page.keyboard.press('r');
  ok(await page.locator('[data-fl-curve-pick]').getAttribute('aria-pressed') === 'true', 'R arms "Radius from a point"');
  await click(140, 120);
  ok(near(Number(await page.locator('[data-fl-curve-r]').inputValue()), 10 * (2 + Math.SQRT2), 1e-3), 'a point snapped to (140, 120) gives the radius of the tangent curve through it: 34.1421', await page.locator('[data-fl-curve-r]').inputValue());
  await page.keyboard.press('c');            // back to tangents
  ok(await page.locator('[data-fl-curve-toggle]').getAttribute('aria-pressed') === 'false', 'C again: back to straight tangents, in the same line');
  await click(230, 230);                     // a plain corner
  await page.screenshot({ path: path.join(SHOTS, '02-drawing-back-to-tangents.png') });
  await click(330, 230);
  await page.keyboard.press('Enter');   // straight after the click
  await page.waitForTimeout(500);
  let F = await feats();
  ok(F.length === 1 && F[0].pts.filter((p) => p.b).length === 3, 'Enter: one feature line with three arcs (PIs 2, 3 and 4 had the mode on)', F[0]?.pts.length);
  const id1 = F[0].id;
  let T = await tangent(id1);
  ok(T.bad === 0, 'every curve is tangent to the lines on both sides (no broken-back joint)', T);
  const cur = T.nodes.filter((d) => d.curve);
  ok(cur.length === 3 && near(cur[0].x, 130, PX) && near(cur[0].y, 30, PX) && near(cur[0].r, 50, 1e-9), 'the first curve: PI at the clicked vertex (130, 30), radius 50 as typed', cur[0]);
  ok(near(cur[1].x, 130, PX) && near(cur[1].y, 130, PX) && near(cur[1].r, 10 * (2 + Math.SQRT2), PX), 'the second: PI (130, 130), radius 34.1421 from the point clicked', cur[1]);
  ok(T.nodes.some((d) => !d.curve && near(d.x, 230, PX) && near(d.y, 230, PX)), 'the vertex placed after C is a plain corner: tangents again after the curves');
  ok(near(F[0].pts[1].x, 80, PX) && near(F[0].pts[1].y, 30, PX) && near(F[0].pts[2].x, 130, PX) && near(F[0].pts[2].y, 80, PX), 'PC (80, 30) and PT (130, 80): T = 50 each side of the PI');
  await page.screenshot({ path: path.join(SHOTS, '03-drawn-selected.png') });

  console.log('\n#2168 — after placing: Properties and the plan');
  ok(await page.locator('[data-fl-pi-table]').count() === 1 && await page.locator('[data-fl-pi-row]').count() === 4, 'Properties lists the PIs: three curves and the plain corner');
  ok(await page.locator('[data-fl-nontangent]').count() === 0, 'no warning: nothing is broken-back');
  const k0 = await page.locator('[data-fl-pi-row]').first().getAttribute('data-fl-pi-row');
  await type(page.locator(`[data-fl-pi-r="${k0}"]`), 20);
  F = await feats(); T = await tangent(id1);
  ok(T.bad === 0 && near(T.nodes.find((d) => d.curve).r, 20, 1e-9) && near(T.nodes.find((d) => d.curve).x, 130, PX) && near(F[0].pts[1].x, 110, PX), 'radius 20 typed for the first PI: still tangent, the PI stays, the PC slides to (110, 30)', F[0].pts[1]);
  await type(page.locator(`[data-fl-pi-r="${k0}"]`), 500);
  ok(/does not fit/.test(await status()) && near((await tangent(id1)).nodes.find((d) => d.curve).r, 20, 1e-9), 'radius 500 does not fit on the tangents: refused with the reason, nothing changed', await status());
  // the plain corner (230, 230) gets a curve by typing a radius; then it is taken out again
  const rowsK = await page.locator('[data-fl-pi-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-fl-pi-row')));
  const kc = rowsK[rowsK.length - 1];
  await type(page.locator(`[data-fl-pi-r="${kc}"]`), 25);
  T = await tangent(id1);
  ok(T.bad === 0 && T.nodes.filter((d) => d.curve).length === 4, 'a radius typed at the plain corner rounds it: four tangent curves');
  await type(page.locator(`[data-fl-pi-r="${kc}"]`), '');
  T = await tangent(id1);
  ok(T.nodes.filter((d) => d.curve).length === 3 && T.nodes.some((d) => !d.curve && near(d.x, 230, PX) && near(d.y, 230, PX)), 'the box emptied: the curve is out, the corner is back at its PI (230, 230)');
  // drag the first PI on the plan
  { const a = await at(130, 30), b = await at(150, 20);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.screenshot({ path: path.join(SHOTS, '04-dragging-pi.png') });
    await page.mouse.up(); await page.waitForTimeout(400); }
  T = await tangent(id1);
  { const c0 = T.nodes.find((d) => d.curve);
    ok(T.bad === 0 && near(c0.x, 150, 1.5) && near(c0.y, 20, 1.5) && near(c0.r, 20, 1e-6), 'the PI dragged on the plan: it is where it was dropped, radius kept, still tangent', c0); }
  await E(() => window.civilcraft.project.undo());
  await page.waitForTimeout(300);
  { const u = await tangent(id1); ok(near(u.nodes.find((d) => d.curve).x, 130, PX) && near(u.nodes.find((d) => d.curve).y, 30, PX), 'one undo puts the PI back', u.nodes); }
  // a broken-back curve (as the old tool drew): found, ringed, made tangent
  await E(() => { const p = window.civilcraft.project, id = p.nextId('f'); p.change('old arc', (s) => s.features.push({ id, name: 'Old arc', pts: [{ x: 40, y: 260, z: 100 }, { x: 140, y: 260, z: 100, b: -0.45 }, { x: 190, y: 220, z: 100 }, { x: 190, y: 160, z: 100 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 })); });
  F = await feats();
  const idOld = F.find((f) => f.name === 'Old arc').id;
  await sel(idOld);
  ok(await page.locator('[data-fl-nontangent]').count() === 1 && await page.locator('[data-fl-tangent]').count() === 1, 'a line with an arc that is not tangent: Properties warns and offers Make tangent');
  await page.screenshot({ path: path.join(SHOTS, '05-broken-back.png') });
  await page.click('[data-fl-tangent]'); await page.waitForTimeout(400);
  T = await tangent(idOld);
  ok(T.bad === 0 && T.nodes.filter((d) => d.curve).length === 1 && await page.locator('[data-fl-nontangent]').count() === 0, 'Make tangent: one PI curve, the warning is gone', T);

  console.log('\n#2115 — trim, extend, break, join, reverse');
  await E(() => { const p = window.civilcraft.project; p.change('lines', (s) => { for (const [name, pts] of [['Edge', [[250, 20, 101], [250, 110, 103]]], ['Cutter', [[210, 60, 100], [390, 60, 100]]], ['Wall', [[380, 10, 100], [380, 120, 100]]], ['Curb', [[260, 90, 102], [300, 90, 102.4]]]]) s.features.push({ id: p.nextId('f'), name, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }); }); });
  const byName = async (n) => (await feats()).find((f) => f.name === n);
  const edge = (await byName('Edge')).id, curb = (await byName('Curb')).id;
  await sel(edge);
  ok(await page.locator('[data-fl-edit] button').count() === 5, 'Properties has Trim, Extend, Break, Join and Reverse');
  await page.click('[data-fl-trim]'); await click(330, 60); await click(250, 30);     // against Cutter; take away the south part
  let e = await byName('Edge');
  ok(e.pts.length === 2 && near(e.pts[0].x, 250, 1e-9) && near(e.pts[0].y, 60, 1e-9) && near(e.pts[0].z, 101 + 2 * 40 / 90, 1e-9), 'Trim: Edge now starts on Cutter at (250, 60), at its own elevation there', e.pts[0]);
  await sel(curb);
  await page.click('[data-fl-extend]'); await click(380, 100);                         // to Wall
  let c = await byName('Curb');
  ok(near(c.pts[1].x, 380, 1e-9) && near(c.pts[1].y, 90, 1e-9) && near(c.pts[1].z, 102.4 + 0.01 * 80, 1e-9), 'Extend: Curb reaches Wall at (380, 90), its 1 % grade carried on', c.pts[1]);
  await page.click('[data-fl-break]'); await click(320, 90);
  F = await feats();
  ok(F.filter((f) => /^Curb/.test(f.name)).length === 2 && near((await byName('Curb')).pts[1].x, 320, 0.5), 'Break: Curb is two lines meeting where it was clicked', F.filter((f) => /^Curb/.test(f.name)).map((f) => f.pts.map((p) => p.x)));
  await sel(curb);
  await page.click('[data-fl-join]'); await click(350, 90);
  F = await feats();
  c = await byName('Curb');
  ok(F.filter((f) => /^Curb/.test(f.name)).length === 1 && c.pts.length === 3 && near(c.pts[2].x, 380, 1e-9), 'Join: one line again, from 260 to 380', c.pts.map((p) => p.x));
  await page.click('[data-fl-reverse]'); await page.waitForTimeout(300);
  c = await byName('Curb');
  ok(near(c.pts[0].x, 380, 1e-9) && near(c.pts[2].x, 260, 1e-9), 'Reverse: it runs the other way');
  await page.screenshot({ path: path.join(SHOTS, '06-edit-tools.png') });

  console.log('\n#2115 — terrains from feature lines');
  await E(() => { const p = window.civilcraft.project; p.change('pond', (s) => { const mk = (name, pts, closed) => s.features.push({ id: p.nextId('f'), name, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed, use: 'eg', daylight: false, cut: 2, fill: 3 });
    mk('Pond top', [[250, 150, 100], [370, 150, 100], [370, 270, 100], [250, 270, 100]], true); mk('Pond toe', [[270, 170, 94], [350, 170, 94], [350, 250, 94], [270, 250, 94]], true); mk('Island', [[300, 200, 94], [320, 200, 94], [320, 220, 94], [300, 220, 94]], true); mk('Low line', [[270, 170, 94], [350, 250, 94]], false); }); });
  const top = (await byName('Pond top')).id, toe = (await byName('Pond toe')).id, island = (await byName('Island')).id, low = (await byName('Low line')).id;
  await sel(null);
  await E(() => window.civilcraft.command('terrains'));
  await page.waitForSelector('[data-tn-explorer][open]');
  ok(await page.locator('[data-tn-empty]').count() === 1, 'Surface › More › Terrains… opens the explorer (not modal): no terrains yet');
  await page.click('[data-tn-new]'); await page.waitForTimeout(300);
  const tn = await E(() => window.civilcraft.project.state.terrains[0].id);
  ok(await page.locator(`[data-tn="${tn}"]`).count() === 1 && await page.locator(`[data-tn-stats="${tn}"][data-tn-problem]`).count() === 1, 'New terrain: it is listed, and says it has nothing to triangulate yet');
  // right-click → its menu
  await sel(top);
  await page.locator(`[data-tn="${tn}"] summary`).click({ button: 'right' });
  ok(await page.locator('[data-tn-popup] [data-tn-act]').count() >= 12, 'a right-click on the terrain opens its menu', await page.locator('[data-tn-popup] [data-tn-act]').count());
  await page.screenshot({ path: path.join(SHOTS, '07-explorer-menu.png') });
  await page.click('[data-tn-popup] [data-tn-act="boundary-sel"]'); await page.waitForTimeout(300);
  ok(await E((t) => window.civilcraft.project.state.terrains[0].boundary, tn) === top && (await byName('Pond top')).use === 'off', 'the selected closed line is its exterior boundary; the line stops being a breakline of the existing ground');
  await sel(toe);
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="add-sel"]'); await page.waitForTimeout(300);
  // add by clicking lines on the plan
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="add-pick"]');
  await click(310, 211); await page.waitForTimeout(200);   // Low line (its middle)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await E(() => document.querySelector('[data-over]').classList.contains('is-picking'))), 'Esc ends the picking, with the explorer open beside the plan');
  let st = await E(() => { const p = window.civilcraft.project, tn = p.state.terrains[0], B = p.terrainBuilt(tn); return { features: tn.features, stats: B.stats, problems: B.problems }; });
  ok(st.features.includes(toe) && st.features.includes(low) && st.problems.length === 0 && near(st.stats.area2d, 120 * 120, 1e-6) && near(st.stats.minZ, 94) && near(st.stats.maxZ, 100), 'two lines added (one from the menu, one by clicking it): 14,400 sq ft from 94 to 100', st);
  const zAt = (x, y) => E(([x, y]) => window.civilcraft.project.graded().surface?.elevationAt(x, y) ?? null, [x, y]);
  ok(near(await zAt(310, 180), 94, 1e-6) && near(await zAt(260, 210), 97, 1e-6) && near(await zAt(100, 100), 100, 1e-6), 'laid into the proposed surface: 94 on the bottom, 97 halfway down the side slope, the ground (100) elsewhere', [await zAt(310, 180), await zAt(260, 210), await zAt(100, 100)]);
  await sel(island);
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="hole-sel"]'); await page.waitForTimeout(300);
  st = await E(() => { const p = window.civilcraft.project, B = p.terrainBuilt(p.state.terrains[0]); return { area: B.stats.area2d, inHole: B.surface.elevationAt(310, 210) }; });
  ok(near(st.area, 14400 - 400, 1e-6) && st.inHole === null && near(await zAt(310, 210), 100, 1e-6), 'an interior boundary: 400 sq ft less, no terrain inside it, the ground shows through (100)', [st, await zAt(310, 210)]);
  ok(await page.locator(`[data-tn-member^="${tn}:boundary:"]`).count() === 1 && await page.locator(`[data-tn-member^="${tn}:hole:"]`).count() === 1 && await page.locator(`[data-tn-member^="${tn}:feature:"]`).count() === 2 && await page.locator(`[data-tn-member^="${tn}:feature:"]`).first().isVisible(), 'its row is open: the exterior boundary, the interior boundary and two lines are listed');
  await sel(null);
  await page.screenshot({ path: path.join(SHOTS, '08-explorer-terrain.png') });
  // a member's menu: remove
  await page.locator(`[data-tn-member="${tn}:feature:${low}"]`).click({ button: 'right' });
  await page.click('[data-tn-popup] [data-tn-act="m-remove"]'); await page.waitForTimeout(300);
  ok(!(await E(() => window.civilcraft.project.state.terrains[0].features)).includes(low), 'a right-click on a line in the terrain: Remove from the terrain');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok((await E(() => window.civilcraft.project.state.terrains[0].features)).includes(low), 'undo puts it back');
  // the feature line's own Properties: its terrains
  await sel(low);
  ok(await page.locator('[data-fl-terrains] li').count() === 1 && await page.locator('[data-fl-tn-add]').count() === 1, 'a feature line\'s Properties says which terrains it is in and offers "Add to a terrain"');
  // draw a new line straight into the terrain
  await page.click(`[data-tn-menu="${tn}"]`); await page.click('[data-tn-popup] [data-tn-act="draw"]'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.tool) === 'feature' && await page.locator(`[data-tn-active="${tn}"]`).count() === 1, '"Draw new lines into it" starts the Feature line tool; the terrain is tagged');
  const nBefore = (await feats()).length;
  await click(270, 250); await click(330, 170);   // snapped onto a corner and an edge of the pond toe (clear of the explorer): the line takes their elevation, 94
  await page.waitForTimeout(700);   // headless Chromium drops a key pressed straight after these clicks beside the open panel (no keydown reaches the page at all)
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  F = await feats();
  ok(F.length === nBefore + 1 && near(F[F.length - 1].pts[0].x, 270, PX) && near(F[F.length - 1].pts[0].z, 94, 1e-9) && near(F[F.length - 1].pts[1].z, 94, 1e-9) && await E(() => window.civilcraft.tool) === 'select', 'two clicks and Enter (the explorer still open): a new line from (270, 250) at the elevation of the toe, 94, the tool back on Select', [F.length, nBefore]);
  { const nl = F[F.length - 1];
    ok((await E(() => window.civilcraft.project.state.terrains[0].features)).includes(nl.id) && nl.use === 'off' && nl.pts.length === 2, 'the line just drawn is in the terrain (the same undo step), drawn only', nl); }
  // a second terrain; both in the proposed surface; switch one off
  await E(() => { const p = window.civilcraft.project; p.change('lot', (s) => { s.features.push({ id: p.nextId('f'), name: 'Lot edge', pts: [[30, 150, 102], [200, 150, 102], [200, 280, 103], [30, 280, 103]].map(([x, y, z]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 }); }); });
  const lot = (await byName('Lot edge')).id;
  await sel(lot);
  await page.click('[data-tn-new-sel]'); await page.waitForTimeout(300);
  const tn2 = await E(() => window.civilcraft.project.state.terrains[1].id);
  ok(JSON.stringify(await E(() => window.civilcraft.project.state.terrains[1].features)) === JSON.stringify([lot]), '"New terrain from" the line selected on the plan: the new terrain holds that line');
  await page.click(`[data-tn-menu="${tn2}"]`); await page.click('[data-tn-popup] [data-tn-act="boundary-sel"]'); await page.waitForTimeout(300);
  ok(near(await zAt(110, 215), 102.5, 1e-6) && near(await zAt(310, 180), 94, 1e-6), 'a second terrain (the lot, 102 to 103) beside the pond: both are in the one proposed surface', [await zAt(110, 215), await zAt(310, 180)]);
  await page.locator(`[data-tn-on="${tn2}"]`).click(); await page.waitForTimeout(300);
  ok(near(await zAt(110, 215), 100, 1e-6) && near(await zAt(310, 180), 94, 1e-6), 'unticked: the lot is out of the proposed surface, the pond stays');
  await page.locator(`[data-tn-on="${tn2}"]`).click(); await page.waitForTimeout(300);
  // rename, empty, delete from the menu
  await page.click(`[data-tn-menu="${tn2}"]`); await page.click('[data-tn-popup] [data-tn-act="rename"]');
  await page.locator('[data-tn-name-box]').fill('Parking lot'); await page.locator('[data-tn-name-box]').press('Enter'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.project.state.terrains[1].name) === 'Parking lot', 'Rename from the menu');
  await page.screenshot({ path: path.join(SHOTS, '09-two-terrains.png') });
  // save and reopen
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await page.click(`[data-tn-menu="${tn2}"]`); await page.click('[data-tn-popup] [data-tn-act="empty"]'); await page.waitForTimeout(300);
  ok(await E(() => { const t = window.civilcraft.project.state.terrains[1]; return t.features.length + t.holes.length + (t.boundary ? 1 : 0); }) === 0 && !!(await byName('Lot edge')), 'Empty: the terrain holds nothing, its line is still in the drawing');
  await page.click(`[data-tn-menu="${tn2}"]`); await page.click('[data-tn-popup] [data-tn-act="delete"]'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.project.state.terrains.length) === 1, 'Delete: one terrain left');
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'sg2168b.civilcraft.json'); }, json);
  await page.waitForFunction(() => (window.civilcraft.project.state.terrains || []).length === 2);
  await page.waitForTimeout(500);
  ok(near(await zAt(110, 215), 102.5, 1e-6) && near(await zAt(310, 180), 94, 1e-6) && await E(() => window.civilcraft.project.state.terrains[1].name) === 'Parking lot', 'the saved file opens with both terrains and the same proposed surface');
  T = await tangent(id1);
  ok(T.bad === 0 && T.nodes.filter((d) => d.curve).length === 3, 'and the feature line\'s tangent curves are as they were saved');
  // 3D: the proposed surface with the terrains
  await E(() => window.civilcraft.terrains.close());
  await page.click('[data-cmd="view3d"]');
  await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes?.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, '10-3d.png') });
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
