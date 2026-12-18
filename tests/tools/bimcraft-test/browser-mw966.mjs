#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw966.mjs [--shots <dir>]: MW.966 a building from numbers and city model buildings, in the real page at /lab.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw966 --lab -- tools/bimcraft-test/browser-mw966.mjs --shots tmp
 */
// gpu-with: tools/bimcraft-test/fixtures/two-buildings.city.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const throttled = new Set();
let ctx, page;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
async function open() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() === 429) throttled.add(new URL(r.url()).pathname); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(600); await quiet(); };
const ifc = () => page.evaluate(() => { const ed = window.bimcraftMass.api.ed(); return new TextDecoder().decode(ed.api.SaveModel(ed.mid)); });
const count = (t, re) => (t.match(re) || []).length;
const tally = async () => { const t = await ifc(); return { levels: count(t, /IFCBUILDINGSTOREY\(/g), walls: count(t, /IFCWALL(STANDARDCASE)?\(/g), slabs: count(t, /IFCSLAB\(/g), roofs: count(t, /IFCROOF\(/g), masses: count(t, /'Building mass'/g), text: t }; };
const short = ({ text, ...r }) => r;
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(1200); await settled(); };

try {
  await open();
  console.log(await machine(page));
  console.log('== New building, from numbers');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new [data-gen-block]');
  await page.fill('[data-new-name]', 'Numbers'); await page.fill('[data-new-levels]', '3'); await page.fill('[data-new-height]', '3000 mm');
  ok(await page.isHidden('[data-gen-body]'), 'the footprint fields are folded away until ticked');
  await page.check('[data-gen-on]');
  ok(await page.isVisible('input[data-gen="width"]') && await page.isHidden('input[data-gen="wingWidth"]'), 'ticked: footprint and roof fields, no wing fields for a rectangle');
  await page.fill('input[data-gen="width"]', '12000 mm'); await page.fill('input[data-gen="depth"]', '8000 mm');
  await page.selectOption('select[data-gen="roof"]', 'gable'); await page.fill('input[data-gen="pitch"]', '35');
  await shot('1-dialog');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.waitForFunction(() => window.bimcraftMass?.api?.ed());
  let n = await tally();
  ok(n.levels === 3 && n.walls === 14 && n.roofs === 1 && n.slabs === 5, '3 levels, 4 walls a level and 2 gable ends, 3 floor slabs and 2 roof faces, 1 roof', short(n));
  const ridge = Number(/'RidgeLength',\$,IFCLENGTHMEASURE\(([\d.]+)\)/.exec(n.text)?.[1]);
  ok(ridge >= 12000 && ridge < 13000 && /'PitchDegrees',\$,IFCREAL\(35\.\)/.test(n.text), 'gable roof at 35 degrees, ridge along the 12 m side (' + Math.round(ridge) + ' mm)');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500);
  await shot('2-house');
  const steps = () => page.evaluate(() => window.bimcraftMass.api.ed().changes.map((c) => c.label));
  console.log('   steps after Create: ' + JSON.stringify(await steps()));
  await undo();
  for (let i = 0; i < 20 && (await tally()).walls; i++) await page.waitForTimeout(1000);
  console.log('   steps after Undo: ' + JSON.stringify(await steps()) + ' undo disabled: ' + await page.evaluate(() => [...document.querySelectorAll('[data-act="undo"]')].map((b) => b.disabled + '/' + (b.offsetParent !== null)).join()));
  n = await tally();
  ok(n.walls === 0 && n.roofs === 0 && n.slabs === 0 && n.levels === 3, 'one Undo takes the walls, floors and roof away', short(n));
  await page.click('[data-act="redo"]'); await page.waitForTimeout(1500); await settled();
  for (let i = 0; i < 20 && !(await tally()).walls; i++) await page.waitForTimeout(1000);
  n = await tally();
  ok(n.walls === 14 && n.roofs === 1, 'Redo brings it back', short(n));

  console.log('== barrel on an L is refused in the window');
  await page.evaluate(() => (document.querySelector('.bc-left [data-new]') || document.querySelector('[data-new]')).click());
  await page.waitForSelector('dialog.bc-new [data-gen-block]');
  await page.check('[data-gen-on]');
  await page.selectOption('select[data-gen="shape"]', 'l'); await page.selectOption('select[data-gen="roof"]', 'barrel');
  ok(await page.isVisible('input[data-gen="wingWidth"]'), 'an L shows the wing fields');
  await page.click('[data-new-ok]');
  ok(await page.isVisible('dialog.bc-new') && (await page.textContent('.bc-new-err')).trim().length > 5, 'refused with words: ' + (await page.textContent('.bc-new-err')));
  console.log('== add an L to the open model');
  await page.selectOption('select[data-gen="roof"]', 'hip');
  await page.click('[data-new-ok]');
  await page.waitForSelector('dialog.bc-new', { state: 'detached' }); await page.waitForTimeout(2500); await settled();
  const n2 = await tally();
  ok(n2.walls === n.walls + 12 && n2.roofs === 2 && n2.levels === 5, 'added: an L of 2 levels with 6 walls each and a hip roof', short(n2));
  await shot('3-two-buildings');
  await undo();
  for (let i = 0; i < 20 && (await tally()).levels !== n.levels; i++) await page.waitForTimeout(1000);
  const n3 = await tally();
  ok(n3.walls === n.walls && n3.levels === n.levels && n3.roofs === n.roofs, 'one Undo takes the whole added building away', short(n3));

  console.log('== CityJSON');
  await open();
  await page.setInputFiles('[data-file]', path.join(HERE, 'fixtures/two-buildings.city.json'));
  await page.waitForFunction(() => window.bimcraftMass?.api?.ed(), null, { timeout: 90000 }); await page.waitForTimeout(3000);
  await page.click('[data-model-layout="3d"]').catch(() => {});
  let c = await tally();
  ok(c.masses === 2 && c.walls === 0, 'two buildings came in as two masses', short(c));
  await shot('4-masses');
  const pick = async (word) => page.evaluate(async (word) => {
    const A = window.bimcraftMass.api; window.bimcraftMass.read();
    const m = window.bimcraftMass.state.masses.find((x) => x.name.includes(word));
    A.host.select?.([A.kb() + m.id]);
    await new Promise((r) => setTimeout(r, 800));
    A.renderProps?.();
    return m.guid;
  }, word);
  await pick('gabled');
  await page.waitForSelector('[data-mass-develop]', { timeout: 20000 });
  const props = await page.evaluate(() => document.querySelector('[data-mass-develop]').closest('dl').innerText);
  ok(/roofType/.test(props) && /3100/.test(props) && /dwelling/.test(props) && /1987/.test(props), 'Properties shows the file attributes', props.slice(0, 600));
  ok(/gable/i.test(props) && await page.isChecked('[data-mass-roof]'), 'the roof box names the stated gable roof and is ticked');
  await shot('5-properties');
  await page.click('[data-mass-develop]'); await page.waitForTimeout(3000); await settled().catch(() => {});
  c = await tally();
  ok(c.masses === 1 && c.walls === 10 && c.roofs === 1 && c.slabs === 4, 'Develop: 2 levels of 4 walls, 2 gable ends, 2 floors, the gable roof (2 faces)', short(c));
  await pick('plain');
  await page.waitForSelector('[data-mass-develop]', { timeout: 20000 });
  await page.click('[data-mass-develop]'); await page.waitForTimeout(3000); await settled().catch(() => {});
  c = await tally();
  ok(c.masses === 0 && c.walls === 22 && c.roofs === 2, 'the second: 3 levels of walls and a flat roof', short(c));
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500);
  await shot('6-developed');
  ok(!problems.length, 'no page or console errors', problems.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack); await shot('error');
} finally {
  await browser.close();
}
if (throttled.size) console.log('note: the site answered 429 (rate limit) to ' + [...throttled].slice(0, 6).join(' '));
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
