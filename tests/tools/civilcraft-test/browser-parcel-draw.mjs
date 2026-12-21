#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-parcel-draw.mjs (0.16 MW.1068): a lot line drawn on the plan with its areas and frontage read as it is drawn, and slid to a typed area (Land records), on /lab/civilcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1068 --lab --timeout 600 -- tools/civilcraft-test/browser-parcel-draw.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-parcel-draw');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  // a 429 is the site's own request limit (several test runs at once), not the page: counted and printed, not a page error
  let limited = 0;
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'lots.civilcraft.json'); },
    JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'lots', units: 'm', seq: 900, points: [['1', -20, -20, 10, 'GRD'], ['2', 560, 260, 11, 'GRD']] }));
  await wait(1000);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  await E(() => window.civilcraft.command('fit')); await wait(700);
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(); };
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const names = async () => (await parcels()).map((p) => p.name).join();
  const byX = async () => (await parcels()).slice().sort((a, b) => Math.min(...a.pts.map((q) => q.x)) - Math.min(...b.pts.map((q) => q.x))).map((p) => p.name).join();
  const planText = (layer) => E((layer) => window.civilcraft.view.scene().items.filter((i) => i.layer === layer && i.kind === 'text').map((i) => i.text), layer);
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(500); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const draw = async (pts) => { await E(() => window.civilcraft.setTool('parcel')); await wait(150); for (const [x, y] of pts) await click(x, y); await page.keyboard.press('Enter'); await wait(); await E(() => window.civilcraft.setTool('select')); await wait(150); };
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  console.log('\n1. Land records on, a 40 x 30 parcel with its front on the street (south side)');
  await page.click('[data-settings-open]'); await page.waitForSelector('[data-app-settings][open]');
  if (!(await E(() => !!window.ccLandRecords))) await E(() => document.querySelector('[data-addon-toggle="land-records"]').click());
  await page.waitForFunction(() => !!window.ccLandRecords?.panel);
  await page.keyboard.press('Escape'); await wait(300);
  const openTab = async () => { if (await page.locator('[data-lr-kind]').isVisible()) return; const tab = page.getByRole('tab', { name: /Land records/ }); if (await tab.count()) await tab.first().click(); await wait(300); await E(() => { for (const d of document.querySelectorAll('[data-lr-panel] details')) d.open = true; }); await wait(200); };
  await openTab(); await E(() => { for (const d of document.querySelectorAll('[data-lr-panel] details')) d.open = true; });
  await E(() => { const u = document.querySelector('[data-lr-unit]'); u.value = 'm2'; u.dispatchEvent(new Event('change')); });
  await E(() => window.civilcraft.project.change('test lot', (st) => { const id = 'r' + st.seq++; st.parcels.push({ id, name: 'Block', pts: [{ x: 100, y: 160 }, { x: 140, y: 160 }, { x: 140, y: 190 }, { x: 100, y: 190 }] }); (st.zoning = st.zoning || []).push({ parcel: id, frontCourse: 0 }); })); await wait(700);
  await E(() => window.civilcraft.command('fit')); await wait(700);
  await openTab();
  const lot = (await parcels()).at(-1);
  await page.check(`[data-lr-pick="${lot.id}"]`); await page.selectOption('[data-lr-kind]', 'path'); await wait(300);
  ok(await page.locator('[data-lr-draw]').isVisible(), 'the Draw on the plan button is there');
  const nums = (s) => (s.match(/[\d,]+\.?\d*/g) || []).map((v) => Number(v.replace(/,/g, '')));
  const side = (n) => E((n) => document.querySelector(`[data-lr-drawside="${n}"]`)?.textContent || '', n);

  console.log('\n2. draw: three clicks, a jog from the street to the back line');
  const countBefore = (await parcels()).length;
  await page.click('[data-lr-draw]'); await wait(300);
  await click(120, 150);
  let at2 = await at(120, 150); void at2;
  const mv = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y, { steps: 3 }); await wait(250); };
  await mv(122, 175);
  ok(/click at least two/i.test(await page.textContent('[data-lr-drawread]')) === false, 'after the first click and a move the read-out is not "one point" any more', await page.textContent('[data-lr-drawread]'));
  await click(122, 175);
  await mv(130, 200);
  const l1 = await side('left'), r1 = await side('right');
  const a1 = nums(l1)[0] + nums(r1)[0];
  ok(/ m²/.test(l1 + r1) && Math.abs(a1 - 1200) < 0.15, 'while drawing: the two areas add up to 1200', { l1, r1 });
  const f1 = [l1, r1].map((s) => Number((s.match(/frontage ([\d,.]+)/) || [])[1]));
  ok(Math.abs(f1[0] + f1[1] - 40) < 0.02, 'while drawing: the two street frontages add up to 40.00', { l1, r1 });
  await shot('01-drawing');
  await click(130, 200);
  await page.keyboard.press('Enter'); await wait(600);
  const txt = await page.inputValue('[data-lr-path]');
  ok(txt.split(';').length === 3, 'the path box holds the three points', txt);
  const rows = await E(() => [...document.querySelectorAll('[data-lr-after] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
  ok(rows.length === 2, 'the preview shows two lots', rows);
  ok((await parcels()).length === countBefore, 'nothing in the drawing changed yet');
  await shot('02-previewed');

  console.log('\n3. a typed area slides the line');
  await page.fill('[data-lr-lotarea]', '500'); await page.selectOption('[data-lr-lotside]', 'left');
  await page.click('[data-lr-work]'); await wait(600);
  const rows2 = await E(() => [...document.querySelectorAll('[data-lr-after] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
  ok(rows2.length === 2 && rows2.some((r) => /\b500(\.0)?\b/.test(r[1])), 'the left lot is 500', rows2);
  await shot('03-slid');
  const ids = (await parcels()).map((p) => p.id);
  await page.click('[data-lr-apply]'); await wait(800);
  const made = (await parcels()).filter((p) => !ids.includes(p.id));
  const areas = await E(async (ids) => { const { parcelArea } = await import('/assets/apps/civilcraft/dev/parcels.js'); return window.civilcraft.project.state.parcels.filter((p) => ids.includes(p.id)).map((p) => parcelArea(p.pts)); }, made.map((p) => p.id));
  ok(made.length === 2 && areas.some((a) => Math.abs(a - 500) < 0.05) && Math.abs(areas[0] + areas[1] - 1200) < 1e-6, 'applied: two parcels, one of 500', areas);
  await E(() => window.civilcraft.command('undo')); await wait(600);
  ok((await parcels()).length === countBefore && (await parcels()).some((p) => p.id === lot.id), 'one Undo takes it back', (await parcels()).length);
  await openTab();
  await page.check(`[data-lr-pick="${lot.id}"]`).catch(() => {});

  console.log('\n4. refusals');
  const text = () => E(() => document.querySelector('[data-lr-panel]').textContent);
  await page.fill('[data-lr-path]', '120, 150; 122, 175'); await page.fill('[data-lr-lotarea]', '');
  await page.click('[data-lr-work]'); await wait(500);
  ok(/crosses the parcel's outline 1 times|crosses.*times/i.test(await text()), 'a path that ends inside is refused in words');
  await page.fill('[data-lr-lotarea]', '5000'); await page.fill('[data-lr-path]', txt);
  await page.click('[data-lr-work]'); await wait(500);
  ok(/do not fit/i.test(await text()), 'an area larger than the parcel is refused in words');
  ok((await parcels()).length === countBefore, 'nothing changed');
  console.log('\n5. Esc while drawing');
  await page.fill('[data-lr-lotarea]', ''); await page.fill('[data-lr-path]', '1, 2; 3, 4');
  await page.click('[data-lr-draw]'); await wait(300);
  await click(120, 150); await page.keyboard.press('Escape'); await wait(400);
  ok((await page.inputValue('[data-lr-path]')) === '1, 2; 3, 4' && (await parcels()).length === countBefore, 'the form and the drawing are as before');
  ok(/stopped/i.test(await text()), 'it says so');
  console.log('\n6. the typed bent line as before');
  await page.fill('[data-lr-path]', '120, 150; 120, 175; 125, 175; 125, 200');
  await page.click('[data-lr-work]'); await wait(500);
  const rows3 = await E(() => [...document.querySelectorAll('[data-lr-after] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
  ok(rows3.length === 2 && rows3.some((r) => /\b675(\.0)?\b/.test(r[1])), "a typed bent line still cuts 675 and 525", rows3);
  if (limited) console.log('  note: ' + limited + ' request(s) refused with 429 (request limit)');
  ok(!problems.length, 'no page errors', problems.slice(0, 5));
} catch (err) {
  fail++; console.log('  FAIL stopped: ' + (err.stack || err.message).slice(0, 900)); console.log(problems.slice(0, 5));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
