#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 300
/**
 * browser-survey-s2732.mjs — s-2732 (a land surveyor) on the real page at 1280 x 800: bearing and azimuth labels on lines (tied to the line: a moved line
 * moves its label), the inverse between survey points (picked, chained, typed, placed as a label), and the best fit of points to a line and a curve (the
 * residuals, the worst point, a point left out, a line, an arc and an alignment made from the fit). Headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag civsy2732). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-survey-s2732.mjs [shots dir]
 * Shots in the folder named (default tmp/shots/s2732-survey/).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : path.join(REPO, 'tmp/shots/s2732-survey'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civsy2732'], { encoding: 'utf8' }) || '{}');

// ---- the survey: a control pair, a line of 11 points (one 1.5 ft off), a curve of 10 points, a feature line and an alignment
const DEG = Math.PI / 180;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
const pts = [['41', 100, 100, 100, 'CP'], ['42', 130, 140, 98, 'CP']];
const AZ = 60 * DEG;   // the line runs along azimuth 60 through (300, 100)
for (let k = 0; k < 11; k++) { const s = -60 + 12 * k, n = k === 6 ? 1.5 : 0.04 * rnd(); pts.push([String(k + 1), 300 + Math.sin(AZ) * s + Math.cos(AZ) * n, 100 + Math.cos(AZ) * s - Math.sin(AZ) * n, 101 + 0.01 * s, 'TP']); }
for (let k = 0; k < 10; k++) { const a = (20 + (80 * k) / 9) * DEG, r = 100 + 0.04 * rnd(); pts.push([String(21 + k), 450 + r * Math.cos(a), 250 + r * Math.sin(a), 102, 'EP']); }
const F1 = { id: 'f1', name: 'Fence', pts: [{ x: 100, y: 20, z: 0 }, { x: 250, y: 20, z: 0 }, { x: 250, y: 60, z: 0 }], closed: false, use: 'off', construction: true, shape: 'polyline', daylight: false };
const A1 = { id: 'a1', name: 'Main St', start: 0, pis: [{ x: 50, y: 300, r: 0 }, { x: 250, y: 300, r: 30 }, { x: 250, y: 400, r: 0 }], pvis: [] };
const F3 = { id: 'f3', name: 'Arc', pts: [{ x: 100, y: 150, z: 0, b: Math.tan(Math.PI / 8) }, { x: 160, y: 210, z: 0 }], closed: false, use: 'off', construction: true, shape: 'arc', daylight: false };   // a 90° arc to the left, radius 60
const PAR = { id: 'r1', name: 'Lot 7', pts: [{ x: 150, y: -40, b: -0.2 }, { x: 250, y: -40 }, { x: 250, y: -100 }, { x: 150, y: -100 }] };   // the first course is a curve to the right, radius 130
const text = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civsy2732', units: 'ft', points: pts, seq: 900, alignments: [A1], pads: [], features: [F1, F3], parcels: [PAR] });

admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 's2732.civilcraft.json'); }, text);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 23); await page.waitForTimeout(500);
  for (const sel of ['.nh-offer [data-k="no"]', '[data-nh] [data-close]']) if (await page.$(sel)) { await page.click(sel).catch(() => {}); await page.waitForTimeout(200); }
  await E(() => window.civilcraft.setTool('select'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
  const S = (x, y) => E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]);
  const click = async (x, y) => { const q = await S(x, y); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(300); };
  const labels = () => E(() => (window.civilcraft.project.state.labels || []).map((l) => ({ ...l })));
  const feats = () => E(() => (window.civilcraft.project.state.features || []).map((f) => ({ id: f.id, name: f.name, shape: f.shape, pts: f.pts })));
  // a command from the toolbar: the View group's More menu, as a person opens it
  const run = async (cmd) => {
    const b = await page.$('.cv-tools [data-cmd="' + cmd + '"]'), group = await b.evaluateHandle((x) => x.closest('details'));
    await group.evaluate((d) => { d.open = true; });
    await b.evaluate((x) => x.click()); await page.waitForTimeout(300);   // the Labels window can lie over the menu: click the button itself
    await group.evaluate((d) => { d.open = false; });
  };
  const v = (key) => page.locator('[data-sy-v="' + key + '"]').first().textContent();

  console.log('\nThe commands are in the View menu and have words and drawings');
  for (const cmd of ['label-bearing', 'inverse', 'best-fit']) ok(await page.$('[data-tb-key="View"] [data-cmd="' + cmd + '"]') !== null, cmd + ' is a toolbar command');
  const ids = await E(async () => { const m = await import(new URL('input-civilcraft.js', document.querySelector('script[type=module][src*="civilcraft.js"]')?.src || location.href).href).catch(() => null); return m ? m.COMMANDS.filter((c) => /label-bearing|survey\./.test(c.id)).map((c) => c.id) : null; });
  ok(!ids || ids.length === 3, 'the registry has the three commands', ids);

  console.log('\nBearing labels');
  await run('label-bearing');
  await page.waitForSelector('[data-mt-dialog="cv-mt-labels"]');
  ok(await page.locator('[data-mt-opt="bmode"]').inputValue() === 'bearing' && await page.locator('[data-mt-opt="bdist"]').isChecked(), 'the Labels window offers Bearing and the distance, both on');
  const closeWin = async () => { await page.click('[data-mt-done]'); await page.waitForTimeout(200); };
  await closeWin();   // the window covers the plan: the tool keeps waiting for clicks
  await click(175, 20);   // the first piece of the fence
  let L = await labels();
  ok(L.length === 1 && L[0].kind === 'bearing' && L[0].ref?.id === 'f1' && L[0].seg === 0 && L[0].mode === 'bearing' && L[0].dist === true, 'one click: one bearing label tied to the fence, piece 0', L);
  const txt = async () => { await run('labels'); await page.waitForSelector('[data-mt-dialog="cv-mt-labels"]'); const r = await page.locator('[data-mt-table] [data-mt-zoom]').allTextContents(); await closeWin(); return r; };
  let t1 = await txt();
  ok(t1.length === 1 && /^(N|S) 90°00'00" E {2}150\.00'$/.test(t1[0]), 'it reads the bearing and the distance: ' + t1[0]);
  await run('label-bearing'); await page.check('[data-mt-opt="ball"]'); await closeWin();
  await click(250, 40);   // the second piece, with "label every piece" on: the first has its label already
  L = await labels();
  ok(L.length === 2 && L.some((l) => l.seg === 1), 'every piece of the line is labeled, the first not twice', L.map((l) => l.seg));
  await run('label-bearing'); await page.uncheck('[data-mt-opt="ball"]');
  await page.selectOption('[data-mt-opt="bmode"]', 'azimuth'); await page.uncheck('[data-mt-opt="bdist"]'); await closeWin();
  await click(150, 300);   // the alignment's first tangent
  L = await labels();
  const al = L.find((l) => l.ref?.kind === 'alignment');
  ok(!!al && al.mode === 'azimuth' && al.dist === false, 'an alignment tangent takes an azimuth label with no distance', al);
  t1 = await txt();
  ok(t1.includes('Az 90°00\'00"'), 'it reads Az 90°00\'00": ' + t1.join(' | '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await click(250, 350);   // a curve is not a straight piece: no label, a word says so
  ok((await labels()).length === 3, 'a click on a curve adds nothing');
  await shot('01-bearing-labels.png');

  console.log('\nThe label follows the line');
  const before = (await txt()).join(' | ');
  await E(() => window.civilcraft.select({ kind: 'feature', id: 'f1' })); await page.waitForTimeout(200);
  await run('dw-move');
  await click(100, 20); await click(100, 60);   // the base point, then 40 ft north
  const moved = (await feats())[0];
  ok(near(moved.pts[0].y, 60, 1e-3) && near(moved.pts[1].y, 60, 1e-3), 'the Move tool moved the fence 40 ft north', moved.pts);
  await page.waitForTimeout(300);
  const L2 = await labels();
  ok(L2.find((l) => l.seg === 0)?.y === 20, 'the label keeps its first place on file as placed (it is read live from the line)');
  await page.keyboard.press('Escape');
  // rotate one vertex by the model's own editing path (a vertex edit): the first piece becomes N 45° E, 141.42
  await E(() => window.civilcraft.project.change('test vertex edit', (s) => { const f = s.features.find((x) => x.id === 'f1'); f.pts[1] = { ...f.pts[1], x: 200, y: 160 }; }));
  await E(() => window.civilcraft.command('select'));
  await page.waitForTimeout(300);
  const after = (await txt()).join(' | ');
  ok(before !== after && /N 45°00'00" E {2}141\.42'/.test(after), 'a vertex edited: the label now reads N 45°00\'00" E  141.42\'', after);
  await shot('02-label-follows.png');

  console.log('\nInverse');
  await run('inverse');
  await page.waitForSelector('[data-sy-inverse]');
  await click(100, 100); await click(130, 140);
  ok((await page.locator('[data-sy-from]').inputValue()) === '41' && (await page.locator('[data-sy-to]').inputValue()) === '42', 'two clicks on survey points take the points themselves: 41 and 42');
  ok(/^(N) 36°52'12" E$/.test(await v('bearing')) && /^Az 36°52'12"$/.test(await v('azimuth')), 'bearing and azimuth: ' + await v('bearing') + ' / ' + await v('azimuth'));
  ok(await v('h') === '50.00 ft' && await v('dz') === '-2.00 ft' && await v('grade') === '-4.00%' && (await v('slope')).startsWith('50.04'), 'horizontal 50.00, elevation difference -2.00, grade -4.00%, slope distance 50.04: ' + [await v('h'), await v('dz'), await v('grade'), await v('slope')].join(', '));
  ok(await v('dn') === '40.00 ft' && await v('de') === '30.00 ft', 'northing and easting differences 40.00 / 30.00');
  await click(300, 100);   // chained: the next leg starts at 42
  ok((await page.locator('[data-sy-from]').inputValue()) === '42', 'chain: the next leg starts at the last point');
  ok(await page.locator('[data-sy-leg]').count() === 2, 'the legs are listed (two so far)');
  await page.keyboard.press('Escape');
  await page.fill('[data-sy-from]', '41'); await page.fill('[data-sy-to]', '300, 100'); await page.press('[data-sy-to]', 'Enter'); await page.waitForTimeout(200);
  ok(await v('h') === '200.00 ft' && /^Az 90°00'00"$/.test(await v('azimuth')), 'typed: point 41 to 300, 100 is 200.00 ft due east: ' + await v('h'));
  const nl = (await labels()).length;
  await page.click('[data-sy-place]'); await page.waitForTimeout(300);
  const L3 = await labels(), last = L3[L3.length - 1];
  ok(L3.length === nl + 1 && last.kind === 'bearing' && !last.ref && near(last.x2, 300, 1e-6), 'Place label: one more bearing label, on the plan as its two points', last);
  await shot('03-inverse.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(200);
  ok((await labels()).length === nl, 'one undo step removes the label');
  await page.click('[data-sy-inverse] [data-sy-close]'); await page.waitForTimeout(200);

  console.log('\nBest fit: a line');
  await run('best-fit');
  await page.waitForSelector('[data-sy-fit]');
  await page.fill('[data-sy-list]', '1-11'); await page.press('[data-sy-list]', 'Enter'); await page.waitForTimeout(300);
  ok(await page.locator('[data-sy-row]').count() === 11, 'eleven points in the table');
  ok(await page.locator('[data-sy-worst]').getAttribute('data-sy-row') === '7', 'the worst point is marked: point 7 (the one 1.5 ft off)');
  const worstOff = Math.abs(parseFloat((await page.locator('[data-sy-worst] [data-sy-off]').textContent()).replace('−', '-')));
  ok(worstOff > 1.0, 'its offset is large: ' + worstOff);
  const maxBefore = await v('max');
  await shot('04-fit-with-outlier.png');
  await page.click('[data-sy-dropworst]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-sy-use="7"]').isChecked() === false, 'Leave out the worst: point 7 is unticked');
  const maxAfter = parseFloat(await v('max'));
  ok(maxAfter < 0.1 && parseFloat(maxBefore) > 0.5, 'the fit is worked again: largest offset ' + maxBefore + ' → ' + maxAfter);
  const azm = /^Az (\d+)°(\d+)'(\d+)"$/.exec(await v('azimuth')), azDeg = azm ? +azm[1] + azm[2] / 60 + azm[3] / 3600 : NaN;
  ok(near(azDeg, 60, 0.1) && /^N (29|30)°/.test(await v('bearing')) === false && /^N (59|60)°.* E$/.test(await v('bearing')), 'the line runs along azimuth 60° (N 60° E): ' + await v('azimuth') + ' / ' + await v('bearing'));
  ok(near(parseFloat(await v('length')), 119.4, 1.0), 'fitted length about 120: ' + await v('length'));
  const nf = (await feats()).length;
  await page.click('[data-sy-draw]'); await page.waitForTimeout(400);
  const F = await feats(), fl = F[F.length - 1];
  ok(F.length === nf + 1 && fl.shape === 'line' && fl.pts.length === 2, 'Draw line: a drawn line feature with two vertices', fl);
  const dirOk = Math.abs(Math.atan2(fl.pts[1].x - fl.pts[0].x, fl.pts[1].y - fl.pts[0].y) / DEG - 60) < 0.2;
  ok(dirOk, 'the drawn line runs at azimuth 60°');
  const LL = await labels();
  ok(LL.some((l) => l.ref?.id === fl.id), 'a bearing label is tied to the new line');
  await page.click('[data-sy-align]'); await page.waitForTimeout(400);
  const al1 = await E(() => window.civilcraft.project.state.alignments.map((a) => ({ name: a.name, pis: a.pis })));
  ok(al1.length === 2 && al1[1].pis.length === 2, 'Make alignment: an alignment through the fit', al1[1]);
  await shot('05-fit-line-drawn.png');

  console.log('\nBest fit: a curve');
  await E(() => window.civilcraft.pick(['21', '22', '23', '24', '25']));
  await page.click('[data-sy-usesel]'); await page.waitForTimeout(300);
  ok((await page.locator('[data-sy-list]').inputValue()) === '21, 22, 23, 24, 25', 'Use selected points takes the picked points');
  await page.click('[data-sy-pickpts]');
  for (const k of [6, 7, 8, 9, 10]) { const p = pts[13 + k - 1]; await click(p[1], p[2]); }
  await page.keyboard.press('Escape');
  const listNow = await page.locator('[data-sy-list]').inputValue();
  ok(listNow === '21, 22, 23, 24, 25, 26, 27, 28, 29, 30', 'Pick points: clicks on survey points add them: ' + listNow);
  await page.selectOption('[data-sy-kind]', 'curve'); await page.waitForTimeout(300);
  ok(near(parseFloat(await v('radius')), 100, 0.2), 'radius about 100: ' + await v('radius'));
  ok(/E 450\.\d+/.test(await v('center')) || near(parseFloat((await v('center')).replace(/.*E /, '')), 450, 0.3), 'center about N 250, E 450: ' + await v('center'));
  ok(/^80°0\d'\d\d" left$|^79°5\d'\d\d" left$/.test(await v('delta')), 'delta 80° to the left: ' + await v('delta'));
  ok(parseFloat(await v('rms')) < 0.05, 'rms offset small: ' + await v('rms'));
  const nf2 = (await feats()).length;
  await page.click('[data-sy-draw]'); await page.waitForTimeout(400);
  const F2 = await feats(), arc = F2[F2.length - 1];
  ok(F2.length === nf2 + 1 && arc.shape === 'arc' && arc.pts[0].b > 0, 'Draw arc: a drawn arc (bulge to the left)', arc);
  await page.click('[data-sy-align]'); await page.waitForTimeout(400);
  const al2 = await E(() => window.civilcraft.project.state.alignments.map((a) => ({ pis: a.pis })));
  ok(al2.length === 3 && al2[2].pis.length === 3 && near(al2[2].pis[1].r, 100, 0.2), 'Make alignment keeps the radius at the PI', al2[2]);
  await E(() => window.civilcraft.command('fit'));
  await page.waitForTimeout(500);
  await shot('06-fit-curve-drawn.png');
  await page.click('[data-sy-fit] [data-sy-close]'); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  await shot('07-everything.png');

  console.log('\nCurve labels: a drawn arc, a parcel curve, an alignment curve');
  await E(() => window.civilcraft.pick([])); await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  const lbls = () => E(() => (window.civilcraft.project.state.labels || []).map((l) => ({ ...l })));
  const lineTexts = async () => { await run('labels'); await page.waitForSelector('[data-mt-dialog="cv-mt-labels"]'); const r = await page.locator('[data-mt-table] [data-mt-zoom]').allTextContents(); return r; };
  await run('label-bearing'); await page.waitForSelector('[data-mt-dialog="cv-mt-labels"]');
  await closeWin();
  await click(100 + 60 * Math.cos(-Math.PI / 4), 210 + 60 * Math.sin(-Math.PI / 4));   // the middle of the drawn arc
  let CL = (await lbls()).filter((l) => l.kind === 'curve');
  ok(CL.length === 1 && CL[0].ref?.id === 'f3' && CL[0].seg === 0 && CL[0].fields.join() === 'radius,length,delta' && near(CL[0].r, 60, 1e-6) && CL[0].turn === 1, 'a click on the drawn arc makes a curve label tied to it, with the usual set (radius, arc length, delta)', CL);
  const arcId = CL[0].id;
  await click(200, -50);   // the parcel's curved course
  CL = (await lbls()).filter((l) => l.kind === 'curve');
  const par = CL.find((l) => l.ref?.kind === 'parcel');
  ok(!!par && par.turn === -1 && near(par.r, 130, 1e-6), 'a click on the parcel curve makes a curve label (a right curve, radius 130)', par);
  await click(220 + 30 * Math.cos(-Math.PI / 4), 330 + 30 * Math.sin(-Math.PI / 4));   // the alignment's curve (PC 220, 300; center 220, 330)
  CL = (await lbls()).filter((l) => l.kind === 'curve');
  const alc = CL.find((l) => l.ref?.kind === 'alignment');
  ok(!!alc && near(alc.r, 30, 1e-6) && alc.turn === 1, 'a click on the alignment curve makes a curve label (a left curve, radius 30)', alc);
  await page.keyboard.press('Escape');
  let T = await lineTexts();
  ok(T.some((x) => x === "R=60.00' · L=94.25' · Delta=90°00'00\"") && T.some((x) => x.startsWith("R=130.00' · L=102.65'")) && T.some((x) => x === "R=30.00' · L=47.12' · Delta=90°00'00\""), 'the Labels window reads them: ' + T.filter((x) => x.startsWith('R=')).join(' | '));
  await shot('08-curve-labels.png');

  console.log('\nEdit what a curve label shows');
  await page.click('[data-mt-edit-label="' + arcId + '"]', { timeout: 6000 }).catch(async (e) => { await shot('zz-fail.png'); throw e; }); await page.waitForSelector('[data-mt-editor]');
  ok(await page.locator('[data-mt-frow]').count() === 9, 'the editor lists the nine curve fields');
  ok(await page.locator('[data-mt-field="radius"]').isChecked() && !(await page.locator('[data-mt-field="tangent"]').isChecked()), 'radius is ticked, tangent is not');
  const arcText = async () => (await E((id) => { const l = window.civilcraft.project.state.labels.find((x) => x.id === id); return l.fields; }, arcId));
  await page.click('[data-mt-preset-chord]'); await page.waitForTimeout(250);
  await page.selectOption('[data-mt-e-mode]', 'bearing'); await page.waitForTimeout(250);
  ok((await arcText()).join() === 'chordDir,chord,radius', 'the preset "Chord bearing, chord length, radius" sets those three, in that order', await arcText());
  T = await lineTexts();
  const chordTxt = T.find((x) => x.startsWith('CB '));
  ok(/^CB N 45°00'00" E · CH=84\.85' · R=60\.00'$/.test(chordTxt || ''), 'the label now reads the chord: ' + chordTxt);
  await page.uncheck('[data-mt-field="radius"]'); await page.check('[data-mt-field="tangent"]'); await page.waitForTimeout(250);
  ok((await arcText()).join() === 'chordDir,chord,tangent', 'untick radius, tick tangent: chord bearing, chord length, tangent', await arcText());
  await page.click('[data-mt-up="tangent"]'); await page.waitForTimeout(250); await page.click('[data-mt-up="tangent"]'); await page.waitForTimeout(250);
  ok((await arcText()).join() === 'tangent,chordDir,chord', 'the arrows move a field: tangent first', await arcText());
  await page.selectOption('[data-mt-e-mode]', 'azimuth'); await page.waitForTimeout(250);
  T = await lineTexts();
  ok(T.some((x) => /^T=60\.00' · CB Az 45°00'00" · CH=84\.85'$/.test(x)), 'the chord shows as an azimuth when Azimuth is set: ' + T.find((x) => x.startsWith('T=')));
  await page.check('[data-mt-e-flip]'); await page.waitForTimeout(250);
  ok((await lbls()).find((l) => l.id === arcId).flip === true, 'Put the text on the other side: flip is kept with the label');
  await shot('09-editor.png');
  await page.click('[data-mt-preset-all]'); await page.waitForTimeout(250);
  ok((await arcText()).length === 9, 'the preset All ticks all nine');
  await page.click('[data-mt-preset-common]'); await page.waitForTimeout(250);
  ok((await arcText()).join() === 'radius,length,delta', 'the preset "Radius, arc length, delta"');
  await page.click('[data-mt-preset-chord]'); await page.waitForTimeout(250);
  await page.click('[data-mt-ed-done]'); await page.waitForTimeout(200);

  console.log('\nThe choice is remembered for the next label');
  const kept = await E(() => Object.entries(localStorage).filter(([k, v]) => /cfields/.test(v)).map(([k]) => k));
  ok(kept.length >= 1, 'the field set is kept in this browser (localStorage)', kept);
  const nb = (await lbls()).length;
  await run('label-bearing'); await closeWin();
  await click(220 + 30 * Math.cos(-Math.PI / 4), 330 + 30 * Math.sin(-Math.PI / 4));   // the alignment curve again: it has a label, so nothing
  ok((await lbls()).length === nb, 'a curve that has its label already takes no second one');
  await E(() => window.civilcraft.project.change('test', (st) => { st.labels = st.labels.filter((l) => l.ref?.kind !== 'alignment' || l.kind !== 'curve'); }));
  await click(220 + 30 * Math.cos(-Math.PI / 4), 330 + 30 * Math.sin(-Math.PI / 4));
  const again = (await lbls()).find((l) => l.kind === 'curve' && l.ref?.kind === 'alignment');
  ok(!!again && again.fields.join() === 'chordDir,chord,radius', 'the new curve label starts with the set the person chose last: chord bearing, chord length, radius', again);
  await page.keyboard.press('Escape');

  console.log('\nThe curve label follows the arc');
  await run('labels'); await page.waitForSelector('[data-mt-editor]').catch(() => {});
  if (!(await page.$('[data-mt-editor]'))) await page.click('[data-mt-edit-label="' + arcId + '"]');
  await page.click('[data-mt-preset-common]'); await page.waitForTimeout(250); await page.click('[data-mt-ed-done]'); await closeWin();
  const txtBefore = (await lineTexts()).find((x) => x.startsWith("R=60.00'")); await closeWin();
  await shot('10-before-move.png');
  await E(() => window.civilcraft.select({ kind: 'feature', id: 'f3' })); await page.waitForTimeout(200);
  await run('dw-move'); await click(100, 150); await click(260, 150); await page.keyboard.press('Escape');
  const f3 = (await feats()).find((f) => f.id === 'f3');
  ok(near(f3.pts[0].x, 260, 1e-3), 'the Move tool moved the arc 160 ft east', f3.pts);
  await E(() => window.civilcraft.command('select')); await page.waitForTimeout(300);
  await shot('11-after-move.png');
  const txtAfter = (await lineTexts()).find((x) => x.startsWith("R=60.00'")); await closeWin();
  ok(txtBefore === txtAfter, 'moved, not reshaped: the numbers are the same: ' + txtAfter);
  await E(() => window.civilcraft.project.change('test arc edit', (st) => { const f = st.features.find((x) => x.id === 'f3'); f.pts[0] = { ...f.pts[0], b: Math.tan(Math.PI / 12) }; f.pts[1] = { ...f.pts[1], x: 260 + 40, y: 150 + 40 }; }));
  await E(() => window.civilcraft.command('select')); await page.waitForTimeout(300);
  const txtEdit = (await lineTexts()).find((x) => x.startsWith("R=56.57'")); await closeWin();
  ok(!!txtBefore && txtBefore === txtAfter && /Delta=60°00'00"/.test(txtEdit || ''), 'the arc reshaped: the numbers follow: ' + txtEdit);
  await shot('12-after-edit.png');
  ok(problems.length === 0, 'no page error or console error with the curve labels', problems);

  ok(problems.length === 0, 'no page error or console error', problems);
} catch (e) { fail++; console.log('  FAIL run stopped: ' + e.message); } finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
