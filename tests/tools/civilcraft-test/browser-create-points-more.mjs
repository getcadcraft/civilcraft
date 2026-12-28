// SPDX-License-Identifier: Apache-2.0
/**
 * browser-create-points-more.mjs — MW.1161 Create points on /lab/civilcraft: bearing and distance on the earth, and a slope to the ground. Expected
 * figures: on a UTM zone's central meridian the grid scale is exactly 0.9996 and grid north is true north, so 10,000 m due north is 9,996.000 m on the
 * grid; the ground is the plane z = 100 + 0.02 (x − 500000) + 0.01 (y − 3900000), so where a slope meets it is worked by hand.
 *   tools/gpu-remote/run.sh --session mw1161 --lab --timeout 600 -- tools/civilcraft-test/browser-create-points-more.mjs
 * Shots in tmp/shots/mw1161/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw1161'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.002) => Number.isFinite(a) && Math.abs(a - b) <= e;

const E0 = 500000, N0 = 3900000;
const plane = (x, y) => 100 + 0.02 * (x - E0) + 0.01 * (y - N0);
const pts = []; { let n = 1; for (let dx = -150; dx <= 150; dx += 50) for (let dy = -150; dy <= 150; dy += 50) pts.push([String(n++), E0 + dx, N0 + dy, plane(E0 + dx, N0 + dy), 'G']); }
const CENTER = String(pts.findIndex((p) => p[1] === E0 && p[2] === N0) + 1);
const UTM = { code: 32614, name: 'WGS 84 / UTM zone 14N', proj4: '+proj=utm +zone=14 +datum=WGS84 +units=m +no_defs', unit: 'm', local: null };
const file = (extra, points = pts) => JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw1161', units: 'm', points, seq: 900, alignments: [], pads: [], features: [], ...extra });
const usft = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw1161ft', units: 'ft', crs: { ...UTM, code: null, name: 'UTM 14N (ftUS)', proj4: '+proj=utm +zone=14 +datum=WGS84 +units=us-ft +no_defs', unit: 'ftUS' }, points: [['1', 500000 * 3937 / 1200, 12000000, 10, 'G']], seq: 900, alignments: [], pads: [], features: [] });

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const refused = [];
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + r.url().replace(BASE, '')); });
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 300) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const open = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'mw1161.civilcraft.json'); }, text);
    await wait(700);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(); }
    await E(() => { window.civilcraft.setTool('select'); window.civilcraft.command('fit'); }); await wait();
  };
  const count = () => E(() => window.civilcraft.project.points.length);
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const last = () => E(() => { const q = window.civilcraft.project.points.at(-1); return { n: q.n, x: q.x, y: q.y, z: q.z, src: q.blk?.src }; });
  const where = () => page.locator('[data-cp-where]').textContent();
  const way = async (w) => { await page.selectOption('[data-cp-way]', w); await wait(100); };
  const fill = async (k, v) => { await page.fill('[data-cp-f="' + k + '"]', v); };
  const off = () => page.locator('[data-cp-accept]').isDisabled();
  const num = (re, s) => Number(re.exec(s)?.[1]);
  /** Orange pixels of the preview cross around a plan point. */
  const orange = (x, y) => E(([x, y]) => {
    const p = window.civilcraft.toScreen(x, y), cv = [...document.querySelectorAll('[data-plan] canvas')], r = cv[cv.length - 1].getBoundingClientRect();
    let n = 0;
    for (const c of cv) { const g = c.getContext('2d'); if (!g) continue; const k = c.width / r.width, S = Math.round(28 * k), d = g.getImageData(Math.round((p.x - r.left) * k - S / 2), Math.round((p.y - r.top) * k - S / 2), S, S).data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && d[i] > 140 && d[i] < 200 && d[i + 1] > 50 && d[i + 1] < 105 && d[i + 2] < 45) n++; }
    return n;
  }, [x, y]);

  console.log('\nOpen');
  await open(file({ crs: UTM }));
  await E(() => window.civilcraft.command('create-points')); await page.waitForSelector('[data-cp-panel]');
  ok(await page.locator('[data-cp-way] option').count() === 10, 'ten ways in the panel');

  console.log('\nOn the earth');
  await way('geo'); await fill('from', CENTER); await fill('az', 'AZ 0'); await fill('dist', '10000');
  let w = await where();
  ok(/x 500000\.000, y 3909996\.000, elevation none/.test(w), '10 km due north on the central meridian is 9996.000 m on the grid: ' + w.replace(/\n/g, ' | '));
  ok(/On the earth: 10000\.000 m on a true bearing of N 0°00'00" E/.test(w) && /On the grid \(flat\): 9996\.000 m on a grid bearing of N 0°00'00" E/.test(w), 'both distances and bearings, 4 m apart');
  ok(/Longitude -99\.00000000, latitude 35\.3\d+ \(WGS 84\)/.test(w), 'longitude and latitude of the new point');
  await fill('az', 'N 45 E'); await fill('dist', '100');
  w = await where();
  ok(near(num(/On the grid \(flat\): ([\d.]+)/, w), 99.96, 0.0015), 'oblique 100 m: 99.960 on the grid: ' + w.replace(/\n/g, ' | '));
  const gx = num(/x ([\d.]+),/, w), gy = num(/y ([\d.]+),/, w);
  await wait();
  ok(await orange(gx, gy) > 10, 'the orange cross is on the plan', await orange(gx, gy));
  await shot('01-earth');
  const n0 = await count(), s0 = await steps();
  await page.click('[data-cp-accept]'); await wait();
  let p = await last();
  ok(await count() === n0 + 1 && await steps() === s0 + 1 && p.src === 'design' && near(p.x, gx) && near(p.y, gy) && near(p.z, plane(gx, gy)), 'Accept: one design point, one undo step, ground elevation', p);
  await E(() => window.civilcraft.command('undo')); await wait();
  ok(await count() === n0, 'Undo takes it back');
  await E(() => window.civilcraft.command('redo')); await wait();
  ok(await count() === n0 + 1 && near((await last()).x, gx), 'Redo puts it back');

  console.log('\nSlope to the ground');
  await way('daylight'); await fill('from', E0 + ', ' + N0); await fill('brg', 'AZ 90'); await fill('slope', '2:1'); await page.selectOption('[data-cp-f="updown"]', 'down');
  ok(/no elevation/.test(await where()) && await off(), 'no start elevation is said: ' + await where());
  await page.fill('[data-cp-z]', '130');
  w = await where();
  ok(/x 500057\.692, y 3900000\.000, elevation 101\.15/.test(w) && /Runs 57\.692 m across and falls 28\.846 m/.test(w), '2:1 down from 130 meets the ground at 57.692: ' + w.replace(/\n/g, ' | '));
  await page.selectOption('[data-cp-f="updown"]', 'either'); await fill('slope', '50%');
  ok(/x 500057\.692/.test(await where()) && /falls/.test(await where()), 'Either, above the ground, goes down (50%)');
  await fill('slope', '-50%');
  ok(/x 500057\.692/.test(await where()), '-50% reads the same');
  await page.fill('[data-cp-z]', '90');
  w = await where();
  ok(/x 500020\.833/.test(w) && /rises 10\.417 m/.test(w), 'Either, below the ground, goes up: ' + w.replace(/\n/g, ' | '));
  await page.fill('[data-cp-z]', '130'); await page.selectOption('[data-cp-f="updown"]', 'up');
  w = await where();
  ok(/does not meet the ground before the edge of the surface \(followed 150\.00 m\)/.test(w) && await off(), 'never meets: ' + w);
  await page.fill('[data-cp-z]', '100.0005');
  ok(/already on the ground/.test(await where()) && await off(), 'on the ground: ' + await where());
  await page.fill('[data-cp-z]', '130'); await fill('slope', '0%');
  ok(/zero/.test(await where()) && await off(), 'zero slope: ' + await where());
  await fill('slope', 'x');
  ok(/such as 2:1/.test(await where()), 'unreadable slope');
  await fill('slope', '2:1'); await page.selectOption('[data-cp-f="updown"]', 'down');
  await wait();
  ok(await orange(E0 + 57.692, N0) > 10, 'the orange cross is on the plan');
  await shot('02-slope');
  const n1 = await count(), s1 = await steps();
  await page.click('[data-cp-accept]'); await wait();
  p = await last();
  ok(await count() === n1 + 1 && await steps() === s1 + 1 && near(p.x, E0 + 30 / 0.52) && near(p.z, plane(p.x, p.y), 1e-6), 'Accept: the point is on the ground, one undo step', p);

  console.log('\nSave and reopen');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const before = await count();
  await open(saved);
  ok(await count() === before && near((await last()).z, p.z, 1e-9), 'reopened with the same points', await last());
  await way('bd'); await way('geo'); await fill('from', CENTER); await fill('az', 'AZ 0'); await fill('dist', '10000');
  ok(/y 3909996\.000/.test(await where()), 'the coordinate system came back with the file');

  console.log('\nFeet (US survey)');
  await open(usft);
  await way('bd'); await way('geo'); await fill('from', '1'); await fill('az', 'AZ 0'); await fill('dist', '10000');
  w = await where();
  ok(/On the grid \(flat\): 9996\.000 (ft|US ft)/.test(w) && /y 12009996\.000/.test(w), 'a US survey foot file keeps its unit: ' + w.replace(/\n/g, ' | '));

  console.log('\nNo coordinate system');
  await open(file({}));
  await way('bd'); await way('geo'); await fill('from', CENTER); await fill('az', 'AZ 0'); await fill('dist', '100');
  const n2 = await count();
  ok(/Set the coordinate system of the file first\./.test(await where()) && await off(), 'refused in words: ' + await where());
  await page.press('[data-cp-f="dist"]', 'Enter'); await wait();
  ok(await count() === n2, 'nothing placed');
  await shot('03-no-system');

  console.log('\nNo existing ground');
  await open(file({}, [['1', 0, 0, null, 'X']]));
  await way('bd'); await way('daylight'); await fill('from', '1'); await fill('brg', 'AZ 90'); await fill('slope', '2:1'); await page.fill('[data-cp-z]', '10');
  ok(/no existing ground/.test(await where()) && await off(), 'refused in words: ' + await where());

  console.log('\nOlder way');
  await page.fill('[data-cp-z]', '');
  await way('bd'); await fill('from', '0,0'); await fill('brg', 'N 45 E'); await fill('dist', '100');
  ok(/x 70\.711, y 70\.711/.test(await where()), 'bearing and distance on the plan as before');
  if (refused.length) console.log('  requests the server refused: ' + refused.join(' · '));
  // the shared test account's library requests can be rate limited (429) when many tests run at once: not this feature, and only those are set aside
  const busy = (u) => /^429 \/api\/(account\/library-session|library\/connect-auto)/.test(u);
  let spare = refused.filter(busy).length;
  const real = problems.filter((m) => !(/status of 429/.test(m) && spare-- > 0));
  ok(!real.length && refused.every(busy), 'no console errors', [...real, ...refused]);
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
