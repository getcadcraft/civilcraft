#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-profiles-1206.mjs — FX.846 (s-2488): alignment Properties, snapping on alignments, larger profile / sections panels, alignments as crossings
 * in the profile, the Roadway switch and several named profiles, in headless Chromium at https://getcadcraft.com/lab/civilcraft (test admin, tag cp1206).
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-profiles-1206.mjs
 * Shots in tmp/shots/msg1206-civil-profiles/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1206-civil-profiles'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cp1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100 + x / 50, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cp1206', units: 'ft', points, seq: 900,
  alignments: [
    { id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 80, y: 120, r: 60 }, { x: 110, y: 60, r: 40 }, { x: 190, y: 60, r: 0 }], pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 100, z: 104, L: 0 }, { sta: 200, z: 101, L: 0 }], design: { speed: 40, unit: 'mph' } },
    { id: 'a2', name: 'Wall', start: 0, pis: [{ x: 60, y: 140, r: 0 }, { x: 60, y: 20, r: 0 }], pvis: [{ sta: 0, z: 110, L: 0 }, { sta: 120, z: 100, L: 0 }], roadway: false },
    { id: 'a3', name: 'Ditch', start: 0, pis: [{ x: 140, y: 20, r: 0 }, { x: 150, y: 110, r: 0 }], pvis: [] }],
  features: [{ id: 'f1', name: 'Swale', pts: [{ x: 20, y: 140, z: 103 }, { x: 56, y: 92, z: 103 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });
admin('up'); const sess = admin('session');
const t0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  // 429 on /api/v1/hardware: the hardware report's own 30-an-hour limit after many page loads, not this lane
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() === 429) console.log('   (429 from ' + r.url().replace(/\?.*/, '') + ')'); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const openFile = async () => { await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cp1206.civilcraft.json'); }, FILE); await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(600); if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); } };
  await openFile();
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
  const selectAl = async (id) => { await E((i) => { window.civilcraft.select(null); window.civilcraft.select({ kind: 'alignment', id: i }); }, id); await page.waitForTimeout(500); };
  const al = (i) => E((id) => window.civilcraft.project.state.alignments.find((a) => a.id === id), i);

  console.log('\n1. Alignment Properties: all columns of the PI table, rename');
  await selectAl('a1');
  const fit = await E(() => { const t = document.querySelector('[data-pi-table]'), w = t.closest('.cv-table-wrap'), pr = document.querySelector('[data-props]').getBoundingClientRect(); const x = t.querySelector('.cv-x[aria-label]'); const r = x.getBoundingClientRect(); return { sw: w.scrollWidth, cw: w.clientWidth, xr: Math.round(r.right), pr: Math.round(pr.right), cols: t.querySelectorAll('thead tr:first-child th').length, w: innerWidth }; });
  ok(fit.sw <= fit.cw + 8 && fit.xr <= fit.pr + 1, 'the PI table fits the Properties panel (no hidden columns): remove button inside the panel', fit);
  await E(() => document.querySelector('[data-pi-table]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  await shot('b1-pi-table.png');
  const nm = page.locator('[data-props] [data-pg-row="name"]').first();
  await nm.click(); await page.keyboard.press('Control+a'); await page.keyboard.type('Main Street'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok((await al('a1')).name === 'Main Street', 'the name box takes typing and Enter');
  await E(() => window.civilcraft.project.change('r', (s) => { s.alignments[0].name = 'Main St'; }));

  console.log('\n2. Snapping on alignments');
  await E(() => window.civilcraft.select(null)); await E(() => window.civilcraft.command('alignment')); await page.waitForTimeout(300);
  const over = await E(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { l: r.left, t: r.top }; });
  const moveTo = async (x, y, shotName) => { const s = await E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]); await page.mouse.move(s.x, s.y, { steps: 2 }); await page.mouse.move(s.x + 3, s.y + 3, { steps: 2 }); await page.waitForTimeout(250); const h = await E(() => window.civilcraft.snap && { ...window.civilcraft.snap }); if (shotName) await shot(shotName); return h; };
  const geom = await E(() => { const p = window.civilcraft.project, a = p.state.alignments[0], al = p.alignment(a); const arcs = al.elements.filter((e) => e.type === 'arc'); return { pc: arcs[0].p0, pt: arcs[0].p1, c: arcs[0].c, r: arcs[0].r, mid: al.pointAt(al.start + 13) }; });
  let h = await moveTo(geom.pc.x, geom.pc.y, 'b2-curveend.png');
  ok(h && h.kind === 'curveend' && Math.hypot(h.x - geom.pc.x, h.y - geom.pc.y) < 1e-6, 'a curve end (PC) is an end point snap', h);
  h = await moveTo(geom.mid.x + 2.5, geom.mid.y + 0.4);   // 13 along the first tangent, near it
  const onLine = h && await E(([x, y]) => { const p = window.civilcraft.project, al = p.alignment(p.state.alignments[0]); const so = al.stationOffset(x, y); return Math.abs(so.off); }, [h.x, h.y]);
  ok(h && (h.kind === 'near' || h.kind === 'perp') && onLine < 1e-6, 'near the alignment: it lands on the alignment itself (nearest)', { h, onLine });
  // the point on the curve, exactly on the circle
  const a45 = { x: geom.c.x + geom.r * Math.cos(-Math.PI / 4 + 3.2), y: geom.c.y + geom.r * Math.sin(-Math.PI / 4 + 3.2) };
  const onCurve = await E(() => { const p = window.civilcraft.project, al = p.alignment(p.state.alignments[0]); const e = al.elements.find((x) => x.type === 'arc'); const q = al.pointAt(e.sta + e.len / 2); return { x: q.x, y: q.y, c: e.c, r: e.r }; });
  h = await moveTo(onCurve.x + 0.5, onCurve.y + 0.5, 'b2-nearest-curve.png');
  ok(h && Math.abs(Math.hypot(h.x - onCurve.c.x, h.y - onCurve.c.y) - onCurve.r) < 1e-6, 'on a curve the snap lies exactly on the circle', { h, onCurve });
  // intersection of the alignment and the feature line: tangent 1 of a1 is y=120 from x=10..., the swale runs (100,130)-(150,40): meets alignment 2nd tangent; find via the snap engine around the crossing
  const cross = { x: 35, y: 120 };
  h = await moveTo(cross.x, cross.y, 'b2-cross.png');
  ok(h && h.kind === 'cross' && Math.hypot(h.x - cross.x, h.y - cross.y) < 0.2, 'where a feature line crosses the alignment: intersection', { h, cross });
  // perpendicular: place a first point of a new alignment, then hover near an alignment: the foot of the perpendicular from that first point
  await E(() => window.civilcraft.select(null));
  const s0 = await E(() => window.civilcraft.toScreen(15, 30)); await page.mouse.click(s0.x, s0.y); await page.waitForTimeout(200);
  h = await moveTo(15.4, 119, 'b2-perp.png');
  ok(h && h.kind === 'perp' && Math.abs(h.x - 15) < 1e-3 && Math.abs(h.y - 120) < 1e-6, 'after a first point: perpendicular to the alignment (15,120)', h);
  await page.keyboard.press('Escape'); await E(() => window.civilcraft.setTool('select'));
  // the command list: each tool hovered near the curve (the Point list in the log)
  await page.keyboard.press('Escape'); await E(() => window.civilcraft.setTool('select'));
  const toolRes = {};
  for (const tool of ['feature', 'pad', 'parcel', 'mass', 'measure', 'boundary', 'catchment', 'design-point', 'free-section', 'ramp', 'util-run', 'ls-plant', 'ls-bed', 'pl-line', 'wm-junction', 'eg-route', 'river-xs', 'breakline', 'pipe']) {
    await E((tl) => window.civilcraft.setTool(tl), tool); await page.waitForTimeout(80);
    if (await E(() => window.civilcraft.tool) !== tool) { toolRes[tool] = 'not set'; continue; }
    const q = await E(([x, y]) => window.civilcraft.toScreen(x, y), [onCurve.x, onCurve.y]);
    await page.mouse.move(q.x + 40, q.y + 40); await page.mouse.move(q.x + 2, q.y + 2, { steps: 3 }); await page.waitForTimeout(120);
    const sh = await E(() => window.civilcraft.snap && window.civilcraft.snap.kind);
    toolRes[tool] = sh || 'no snap';
  }
  await E(() => window.civilcraft.setTool('select'));
  console.log('  tools hovered near an alignment curve ->', JSON.stringify(toolRes));
  ok(['feature', 'pad', 'parcel', 'mass', 'measure', 'boundary', 'catchment', 'design-point', 'free-section', 'ramp', 'util-run', 'ls-plant', 'ls-bed', 'pl-line', 'wm-junction', 'eg-route', 'river-xs'].every((k) => toolRes[k] === 'near' || toolRes[k] === 'not set'), 'every point-taking tool snaps to an alignment (the nearest place)', toolRes);
  ok(toolRes.breakline === 'no snap' && toolRes.pipe === 'no snap', 'Breakline (survey points only) and Pipe (structures only) keep to their own kinds of target', toolRes);
  // Alt = free; a PI drag snaps to the alignment (grip of the ditch's second PI near the Main St line)
  await selectAl('a3');
  const g = await E(() => window.civilcraft.toScreen(150, 110));
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  const target = await E(() => window.civilcraft.toScreen(140, 119.2));
  await page.mouse.move(target.x, target.y, { steps: 6 }); await page.waitForTimeout(200);
  const hd = await E(() => window.civilcraft.snap && { ...window.civilcraft.snap });
  await shot('b2-grip-drag.png');
  await page.mouse.up(); await page.waitForTimeout(300);
  const pi2 = (await al('a3')).pis[1];
  ok(hd && hd.kind && Math.abs(pi2.y - 120) < 1e-6, 'dragging a PI of another alignment snaps onto Main St (y 120)', { hd, pi2 });
  await E(() => window.civilcraft.project.undo());

  console.log('\n3. Profile and Cross sections can be made larger');
  await selectAl('a1');
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(700);
  const rects = () => E(() => { const p = document.querySelector('[data-profile-panel]').getBoundingClientRect(), s = document.querySelector('[data-stage]').getBoundingClientRect(); return { ph: Math.round(p.height), pw: Math.round(p.width), sh: Math.round(s.height), sw: Math.round(s.width), pt: Math.round(p.top - s.top) }; });
  const r0 = await rects();
  await shot('b3-profile-normal.png');
  await page.click('[data-panel-max="profile"]'); await page.waitForTimeout(500);
  const r1 = await rects();
  ok(r1.ph >= r1.sh - 2 && r1.pw >= r1.sw - 2 && r1.ph > r0.ph, 'Make larger: the profile fills the drawing area', { r0, r1 });
  await shot('b3-profile-max.png');
  const cv = await E(() => { const c = document.querySelector('[data-prof]').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height) }; });
  ok(cv.h > r0.ph * 1.5, 'the profile canvas itself grew', cv);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const r2 = await rects();
  ok(Math.abs(r2.ph - r0.ph) <= 2, 'Esc restores the usual size', { r0, r2 });
  await page.click('[data-panel-max="profile"]'); await page.waitForTimeout(300); await page.click('[data-panel-max="profile"]'); await page.waitForTimeout(300);
  ok(Math.abs((await rects()).ph - r0.ph) <= 2, 'the button again restores it');
  // free resizing: drag the edge up
  const sp = await E(() => { const r = document.querySelector('[data-panel-split="profile"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(sp.x, sp.y); await page.mouse.down(); await page.mouse.move(sp.x, sp.y - 180, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400);
  const r3 = await rects();
  ok(r3.ph > r0.ph + 120, 'dragging the top edge makes it taller', { r0, r3 });
  const saved = await E(() => localStorage.getItem('cc-cv-panel:profile'));
  ok(saved && Number(saved) > 0.3, 'the size is kept', saved);
  await shot('b3-profile-dragged.png');
  await page.focus('[data-panel-split="profile"]'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);
  ok((await rects()).ph < r3.ph, 'the Down arrow on the edge makes it shorter');
  await page.dblclick('[data-panel-split="profile"]'); await page.waitForTimeout(300);
  ok(Math.abs((await rects()).ph - r0.ph) <= 2, 'a double click on the edge goes back to the usual size');
  // cross sections
  await E(() => window.civilcraft.command('sections')); await page.waitForTimeout(700);
  const hasSec = await page.$('[data-panel-max="sections"]');
  ok(!!hasSec && await E(() => document.querySelector('[data-profile-panel]').hidden), 'the sections panel opens (one at a time) and has the button');
  if (hasSec) {
    const sr = () => E(() => { const p = document.querySelector('[data-sections-panel]').getBoundingClientRect(), s = document.querySelector('[data-stage]').getBoundingClientRect(); return { ph: Math.round(p.height), sh: Math.round(s.height) }; });
    const s0 = await sr(); await page.click('[data-panel-max="sections"]'); await page.waitForTimeout(400); const s1 = await sr();
    ok(s1.ph >= s1.sh - 2 && s1.ph > s0.ph, 'Make larger works on Cross sections', { s0, s1 }); await shot('b3-sections-max.png');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(Math.abs((await sr()).ph - s0.ph) <= 2, 'Esc restores the cross sections');
    await page.click('[data-sec-close]'); await page.waitForTimeout(200);
  }
  await E(() => localStorage.removeItem('cc-cv-panel:profile'));

  console.log('\n4. Alignments as crossings in the profile');
  await selectAl('a1');
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(500);
  const feat = await E(() => window.civilcraft.project.state.display.profFeatures);
  if (!feat) { await page.click('[data-prof-fl]'); await page.waitForTimeout(400); }
  const cr = await E(() => (window.civilcraft.pview.data?.alignments || []).map((f) => [f.name, f.crossings.map((c) => [Math.round(c.sta * 100) / 100, c.z === null ? null : Math.round(c.z * 100) / 100])]));
  ok(cr.length === 2, 'the Wall and the Ditch cross Main St', cr);
  const wall = cr.find((q) => q[0] === 'Wall'), ditch = cr.find((q) => q[0] === 'Ditch');
  ok(wall && wall[1].length === 1 && wall[1][0][1] !== null && ditch && ditch[1].length >= 1 && ditch[1][0][1] === null, 'the Wall (has a profile) gives an elevation, the Ditch (none) does not', cr);
  await shot('b4-crossings.png');
  const mark = await E(() => { const pv = window.civilcraft.pview, f = pv.data.alignments.find((q) => q.name === 'Wall'), c = f.crossings[0], r = document.querySelector('[data-prof]').getBoundingClientRect(), s = pv.toScreen(c.sta, c.z); return { x: r.left + s.x, y: r.top + s.y }; });
  await page.mouse.click(mark.x, mark.y); await page.waitForTimeout(400);
  ok((await E(() => window.civilcraft.sel))?.id === 'a2', 'a click on the crossing mark selects that alignment');
  await page.click('[data-prof-fl]'); await page.waitForTimeout(300);
  ok(await E(() => (window.civilcraft.pview.data?.alignments || []).length === 0), 'the Feature lines button off takes them away again');
  await page.click('[data-prof-fl]'); await page.waitForTimeout(300);

  console.log('\n5. Roadway');
  await selectAl('a2');
  ok(await page.locator('[data-al-roadway]').count() === 1 && !(await page.locator('[data-al-roadway]').isChecked()) && await page.locator('#cv-al-speed').count() === 0 && await page.locator('[data-rdstd-std]').count() === 0, 'a wall: "This alignment is a roadway" is off and no speed or standard shows');
  await shot('b5-wall-off.png');
  await selectAl('a1');
  ok(await page.locator('[data-al-roadway]').isChecked() && await page.locator('#cv-al-speed').count() === 1 && await page.locator('[data-rdstd-std]').count() === 1, 'Main St has a design speed: it opens as a roadway, speed and standard show');
  await selectAl('a3');
  ok(!(await page.locator('[data-al-roadway]').isChecked()), 'the Ditch (nothing set) is not a roadway');
  await page.check('[data-al-roadway]'); await page.waitForTimeout(400);
  ok((await al('a3')).roadway === true && await page.locator('#cv-al-speed').count() === 1 && await page.locator('[data-rdstd-std]').count() === 1, 'turning it on shows the speed and the standard');
  await E(() => document.querySelector('[data-al-roadway-h]').scrollIntoView({ block: 'start' })); await page.waitForTimeout(200); await shot('b5-roadway-on.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(!('roadway' in (await al('a3'))) , 'one undo step takes it back');
  // save and reopen
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'x.civilcraft.json'); }, json); await page.waitForTimeout(800);
  ok((await al('a2')).roadway === false && !('roadway' in (await al('a1'))), 'the choice survives Save and reopen, an old alignment gets no key');

  console.log('\n6. Several named profiles');
  await selectAl('a1');
  await E(() => document.querySelector('[data-al-profiles-h]').scrollIntoView({ block: 'start' })); await page.waitForTimeout(200);
  ok(await page.locator('[data-prof-row]').count() === 1 && await page.locator('[data-prof-name]').first().inputValue() === 'Finished grade' && await page.locator('[data-prof-active="p1"]').getAttribute('aria-pressed') === 'true', 'one profile, active, named Finished grade');
  ok(await page.locator('[data-prof-delete]').first().isDisabled(), 'the only profile cannot be deleted');
  await page.click('[data-prof-add]'); await page.waitForTimeout(400);
  ok(await page.locator('[data-prof-row]').count() === 2, 'Add profile adds a row');
  let a1 = await al('a1');
  ok(a1.profiles?.length === 1 && a1.profiles[0].name === 'Profile' && a1.profId === undefined, 'a second profile, named Profile, not active', a1.profiles);
  const n2 = page.locator('[data-prof-name="p2"]'); await n2.click(); await page.keyboard.press('Control+a'); await page.keyboard.type('Ditch invert'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok((await al('a1')).profiles[0].name === 'Ditch invert', 'rename');
  await page.locator('[data-prof-name="p2"]').click(); await page.keyboard.press('Control+a'); await page.keyboard.type('finished GRADE'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok((await al('a1')).profiles[0].name === 'Ditch invert', 'a name another profile has is refused');
  await page.selectOption('[data-prof-color="p2"]', 'blue'); await page.waitForTimeout(300);
  ok((await al('a1')).profiles[0].color === 'blue', 'color');
  // edit the second profile: make it active, then change a PVI
  await page.click('[data-prof-active="p2"]'); await page.waitForTimeout(500);
  a1 = await al('a1');
  ok(a1.profId === 'p2' && a1.profName === 'Ditch invert' && a1.profColor === 'blue' && a1.profiles[0].id === 'p1' && a1.profiles[0].name === 'Finished grade', 'set active swaps them', a1);
  ok(await E(() => window.civilcraft.project.designProfile(window.civilcraft.project.state.alignments[0]).pvis.length === 3), 'the design profile (corridors, sections, reports) is now the active one');
  await E(() => window.civilcraft.project.change('lower', (s) => { s.alignments[0].pvis.forEach((v) => { v.z -= 4; }); }));
  await page.waitForTimeout(300);
  ok(await page.locator('[data-prof-row].is-active [data-prof-name]').inputValue() === 'Ditch invert' && await page.locator('[data-prof-row]').count() === 2, 'the list shows which one is active');
  await shot('b6-profiles-list.png');
  // the profile view: both lines, chips, names
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(300);
  if (await E(() => document.querySelector('[data-profile-panel]').hidden)) await E(() => window.civilcraft.command('profile'));
  await page.waitForTimeout(600);
  const chips = await page.locator('[data-prof-chip]').allTextContents();
  ok(chips.length === 2 && chips.some((c) => c.includes('Ditch invert')) && chips.some((c) => c.includes('Finished grade')), 'the profile view bar has a chip per profile', chips);
  ok(await E(() => window.civilcraft.pview.data.profiles.length === 2 && window.civilcraft.pview.data.profiles.filter((p) => p.active).length === 1), 'the profile view draws both');
  await shot('b6-profile-view.png');
  // right-click on the inactive (Finished grade) line
  const lineAt = await E(() => { const pv = window.civilcraft.pview, f = pv.data.profiles.find((p) => !p.active), r = document.querySelector('[data-prof]').getBoundingClientRect(), s = pv.toScreen(50, f.profile.elevationAt(50)); return { x: r.left + s.x, y: r.top + s.y }; });
  await page.mouse.click(lineAt.x, lineAt.y, { button: 'right' }); await page.waitForTimeout(400);
  ok(await page.locator('[data-prof-menu="p1"]').count() === 1, 'a right click on a profile line opens its menu');
  const menuBox = await E(() => { const r = document.querySelector('[data-prof-menu]').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; });
  ok(menuBox.l >= 0 && menuBox.t >= 0 && menuBox.r <= menuBox.w && menuBox.b <= menuBox.h, 'the menu stays inside the window', menuBox);
  await shot('b6-menu.png');
  await page.click('[data-prof-menu] [data-prof-act="active"]'); await page.waitForTimeout(500);
  ok((await al('a1')).profId === undefined && (await al('a1')).profName === 'Finished grade' && (await al('a1')).profiles[0].id === 'p2', 'Set as active profile from the line');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok((await al('a1')).profId === 'p2', 'that was one undo step');
  // right click then Rename
  const lineB = await E(() => { const pv = window.civilcraft.pview, f = pv.data.profiles.find((p) => !p.active), r = document.querySelector('[data-prof]').getBoundingClientRect(), s = pv.toScreen(50, f.profile.elevationAt(50)); return { x: r.left + s.x, y: r.top + s.y }; });
  await page.mouse.click(lineB.x, lineB.y, { button: 'right' }); await page.waitForTimeout(300);
  await page.click('[data-prof-menu] [data-prof-act="rename"]'); await page.waitForTimeout(500);
  ok(await E(() => document.activeElement?.getAttribute('data-prof-name') === 'p1'), 'Rename puts the cursor in that profile\'s name box');
  await page.keyboard.press('Control+a'); await page.keyboard.type('Top of wall'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok((await al('a1')).profiles.find((p) => p.id === 'p1').name === 'Top of wall', 'renamed from the menu');
  // chip click and a right-drag still pans
  await page.click('[data-prof-chip="p1"]'); await page.waitForTimeout(400);
  ok((await al('a1')).profName === 'Top of wall', 'a chip sets the active profile');
  const pan0 = await E(() => [window.civilcraft.pview.s0, window.civilcraft.pview.s1]);
  const cc = await E(() => { const r = document.querySelector('[data-prof]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(cc.x, cc.y); await page.mouse.down({ button: 'right' }); await page.mouse.move(cc.x + 60, cc.y, { steps: 5 }); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(300);
  const pan1 = await E(() => [window.civilcraft.pview.s0, window.civilcraft.pview.s1]);
  ok(Math.abs(pan1[0] - pan0[0]) > 1 && await page.locator('[data-prof-menu]').count() === 0, 'a right-drag still pans the view (no menu)', { pan0, pan1 });
  // delete
  await page.click('[data-prof-chip="p2"]'); await page.waitForTimeout(300);
  await selectAl('a1'); await E(() => document.querySelector('[data-al-profiles-h]').scrollIntoView({ block: 'start' }));
  await page.click('[data-prof-delete="p1"]'); await page.waitForTimeout(400);
  a1 = await al('a1');
  ok(a1.profiles === undefined && (a1.profId || 'p1') === 'p2' && a1.profName === 'Ditch invert', 'delete: back to one profile, still active');
  // add two and save/reopen
  await page.click('[data-prof-add]'); await page.waitForTimeout(300); await page.click('[data-prof-add]'); await page.waitForTimeout(300);
  const j2 = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'y.civilcraft.json'); }, j2); await page.waitForTimeout(800);
  a1 = await al('a1');
  ok(a1.profiles?.length === 2 && a1.profId === 'p2' && a1.profName === 'Ditch invert' && a1.profColor === 'blue', 'saved and reopened: three profiles, the same one active, colors', a1.profiles);
  // old project: no keys: one profile Finished grade
  await openFile(); await selectAl('a1'); await E(() => document.querySelector('[data-al-profiles-h]').scrollIntoView({ block: 'start' }));
  ok(await page.locator('[data-prof-row]').count() === 1 && await page.locator('[data-prof-name]').first().inputValue() === 'Finished grade', 'an old project opens with its one profile, active, Finished grade');
  // exports use the active profile: IFC/LandXML text carries all profile names
  const xml = await E(() => { const p = window.civilcraft.project; return typeof window.civilcraft.exportSet?.landxml === 'function' ? 'has' : 'no'; });
  console.log('  (landxml export hook: ' + xml + ')');
  await shot('b6-final.png');
  console.log('\n7. Other layouts');
  for (const ws of ['docked', 'pro-cad1', 'duncan']) {
    await openFile(); await E((w) => window.ccShellWorkspace.set(w), ws); await page.waitForTimeout(1500);
    if (await page.$('dialog[open].shell-fit')) { await E(() => document.querySelector('dialog[open].shell-fit')?.close()); }
    await selectAl('a1');
    const fit2 = await E(() => { const tb = document.querySelector('[data-pi-table]'); if (!tb) return null; const w = tb.closest('.cv-table-wrap'), pr = document.querySelector('[data-props]').getBoundingClientRect(); const x = tb.querySelector('.cv-x[aria-label]').getBoundingClientRect(); return { sw: w.scrollWidth, cw: w.clientWidth, xr: Math.round(x.right), pr: Math.round(pr.right) }; });
    ok(fit2 && (ws === 'duncan' ? fit2.sw <= fit2.cw + 80 : fit2.sw <= fit2.cw + 12), ws + ': the PI table fits the Properties panel (a thin scroll bar shows when it cannot)', fit2);
    await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(600);
    if (await E(() => document.querySelector('[data-profile-panel]').hidden)) await E(() => window.civilcraft.command('profile'));
    await page.waitForTimeout(500);
    const g0 = await E(() => { const p = document.querySelector('[data-profile-panel]').getBoundingClientRect(); return Math.round(p.height); });
    await page.click('[data-panel-max="profile"]'); await page.waitForTimeout(500);
    const g1 = await E(() => { const p = document.querySelector('[data-profile-panel]').getBoundingClientRect(), s = document.querySelector('[data-stage]').getBoundingClientRect(); return { h: Math.round(p.height), sh: Math.round(s.height), inside: p.top >= s.top - 1 && p.bottom <= s.bottom + 1 && p.left >= s.left - 1 && p.right <= s.right + 1 }; });
    ok(g1.h > g0 && g1.inside, ws + ': Make larger fills the drawing area and stays inside it', { g0, g1 });
    if (ws === 'docked') await shot('b7-docked-max.png');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(await E(() => !document.querySelector('[data-profile-panel]').classList.contains('is-max')), ws + ': Esc restores');
    await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(300);
  }
  console.log('\n8. No empty Properties panel in any layout');
  const emptyRight = [];
  for (const ws of ['standard', 'docked', 'toolbox', 'autorev', 'duncan', 'vector', 'sketch', 'rhino', 'pro-cad1', 'pro-cad2', 'pro-cad3', 'pro-cad4', 'drafting', 'simple']) {
    await E((w) => window.ccShellWorkspace.set(w), ws); await page.waitForTimeout(900);
    if (await page.$('dialog[open].shell-fit')) { await E(() => document.querySelector('dialog[open].shell-fit')?.close()); }
    await selectAl('a1');
    const st = await E(() => { const r = document.querySelector('.cv-right'), p = document.querySelector('[data-props]'); const q = r.getBoundingClientRect(); const pv = p.getBoundingClientRect(); return { rightShown: getComputedStyle(r).display !== 'none' && q.width > 30 && q.height > 30, propsInRight: r.contains(p), propsShown: pv.width > 30 && pv.height > 30 }; });
    if (st.rightShown && !st.propsInRight) emptyRight.push(ws);
    if (!st.propsShown && ws !== 'pro-cad3') emptyRight.push(ws + ' (Properties not shown)');   // pro-cad3: an icon rail, Properties is one of its tabs
  }
  ok(emptyRight.length === 0, 'no layout leaves the right panel on screen empty while the Properties are elsewhere, and Properties show in each', emptyRight);
  await E((w) => window.ccShellWorkspace.set(w), 'standard'); await page.waitForTimeout(600);
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} finally {
  await browser.close(); admin('down');
  console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  process.exit(fail ? 1 : 0);
}
