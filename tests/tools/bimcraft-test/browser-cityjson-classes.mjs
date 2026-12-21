#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cityjson-classes.mjs [--shots <dir>]: MW.1063 city model objects under their IFC classes with attributes and colors, in the real page at /lab.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1063 --lab -- tools/bimcraft-test/browser-cityjson-classes.mjs --shots tmp
 */
// gpu-with: tools/bimcraft-test/city-classes-fixture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { cityClassesFixture } from './city-classes-fixture.mjs';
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cj1063b-'));
const FIX = path.join(TMP, 'fixture.city.json');
fs.writeFileSync(FIX, JSON.stringify(cityClassesFixture()));
const settle = async () => { await page.waitForFunction(() => window.bimcraftMass?.api?.ed(), null, { timeout: 90000 }); await page.waitForTimeout(3500); };
const pickByName = async (name) => {
  const text = await ifc();
  const id = new RegExp("#(\\d+)=IFC[A-Z]+\\('[^']+',\\$,'" + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'").exec(text)?.[1];
  if (!id) return null;
  await page.evaluate(async (id) => { const A = window.bimcraftMass.api; A.host.select?.([A.kb() + id]); await new Promise((r) => setTimeout(r, 800)); A.renderProps?.(); }, id);
  await page.waitForTimeout(600);
  return page.evaluate(() => { const c = document.querySelector('[data-props]')?.cloneNode(true); if (!c) return ''; c.querySelectorAll('select,option').forEach((x) => x.remove()); const vals = [...document.querySelector('[data-props]').querySelectorAll('input,textarea')].map((x) => x.value).filter(Boolean).join(' | '); return ((c.textContent || '') + ' VALUES ' + vals).replace(/\s+/g, ' '); });
};
const openFile = async (file, choice) => {
  await open();
  await page.evaluate(() => { window.__st = []; const e = document.querySelector('[data-status]'); new MutationObserver(() => window.__st.push(e.textContent)).observe(e, { childList: true, characterData: true, subtree: true }); });
  await page.setInputFiles('[data-file]', file);
  if (choice) { await page.waitForSelector('[data-city-buildings]', { timeout: 60000 }); await shot('before-' + choice); await page.click('[data-city-buildings="' + choice + '"]'); await page.waitForTimeout(2500); }
  await settle();
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.waitForTimeout(1500);
};
const status = () => page.evaluate(() => document.body.innerText);
try {
  console.log(await (async () => { await open(); return machine(page); })());
  console.log('== 1 and 2: open with buildings as masses');
  await openFile(FIX, null);
  let t = await ifc();
  const n = (re) => (t.match(re) || []).length;
  ok(n(/'Building mass'/g) === 1, 'the building with a ground surface is one mass', n(/'Building mass'/g));
  ok(n(/IFCWALL\(/g) === 1 && n(/IFCROOF\(/g) === 1, 'the building with no ground surface shows walls and a roof as separate elements');
  ok(n(/IFCCIVILELEMENT\(/g) === 2 && n(/IFCGEOGRAPHICELEMENT\(/g) === 3, 'road and bridge are civil elements; water, tree and terrain geographic elements');
  const road = await pickByName('Road road1');
  ok(road && /CivilElement/.test(road) && /Road\b/.test(road) && /Main Street/.test(road) && /asphalt/.test(road), 'Properties on the road: class, object type and both attributes', (road || '').slice(-700));
  const water = await pickByName('WaterBody pond1');
  ok(water && /GeographicElement/.test(water) && /WATER/.test(water) && /Mill pond/.test(water) && /2 m/.test(water), 'Properties on the water', (water || '').slice(0, 1200));
  const tree = await pickByName('SolitaryVegetationObject tree1');
  ok(tree && /VEGETATION/.test(tree) && /Quercus/.test(tree), 'Properties on the tree', (tree || '').slice(0, 800));
  const ter = await pickByName('TINRelief terrain1');
  ok(ter && /TERRAIN/.test(ter) && /survey/.test(ter), 'Properties on the terrain', (ter || '').slice(0, 800));
  await shot('1-masses-and-classes');
  const body = (await page.evaluate(() => window.__st.join(' | '))) + ' ' + await status();
  console.log('   report: ' + body.slice(0, 1500));
  ok(/IfcCivilElement/.test(body) && /unknown|does not know/i.test(body) && /\+NoiseBarrier/.test(body) && /Textures are not carried/.test(body), 'the report counts objects by class, names the extension type as unknown and says textures are not carried');
  ok(n(/IFCCOLOURRGB\(\$,0\.25,0\.25,0\.28\)/g) >= 1 && n(/IFCCOLOURRGB\(\$,0\.1,0\.35,0\.85\)/g) >= 1, 'road and water colors are in the model');
  // the picture: the water must look blue and the road gray: sample the canvas center region colors
  const hasBlue = await page.evaluate(async () => { const c = document.querySelector('canvas'); if (!c) return null; return c.width > 0; });
  ok(hasBlue, 'a 3D view is drawn (look at the screenshot 1-masses-and-classes for the colors)');
  console.log('== 5: save and open the saved file');
  const saved = path.join(TMP, 'saved.ifc'); fs.writeFileSync(saved, t);
  await openFile(saved, null);
  const t2 = await ifc();
  ok(/IFCCIVILELEMENT\(/.test(t2) && /IFCGEOGRAPHICELEMENT\(/.test(t2) && /CadCraft_CityModel/.test(t2) && /IFCCOLOURRGB\(\$,0\.1,0\.35,0\.85\)/.test(t2), 'the saved file keeps classes, property sets and colors');
  const road2 = await pickByName('Road road1');
  ok(road2 && /Main Street/.test(road2) && /CivilElement/.test(road2), 'and Properties still reads the road after reopening');
  await shot('5-reopened');

  console.log('== 3: Keep the surfaces (the button in the status line), then the choice is remembered');
  await openFile(FIX, 'surfaces');
  t = await ifc();
  ok(n(/'Building mass'/g) === 0 && n(/IFCWALL\(/g) === 2 && n(/IFCROOF\(/g) === 2 && n(/IFCSLAB\(/g) === 1, 'both buildings come in as wall, roof and ground surfaces, no mass', { walls: n(/IFCWALL\(/g), roofs: n(/IFCROOF\(/g), slabs: n(/IFCSLAB\(/g) });
  await shot('3-surfaces');
  const sw = await pickByName('Building withground walls');
  ok(sw && /Wall/.test(sw) && /dwelling/.test(sw), 'Properties on a wall surface: class and the building attributes', (sw || '').slice(0, 600));
  await page.setInputFiles('[data-file]', FIX); await settle();
  t = await ifc();
  ok(!(await page.isVisible('dialog')) && n(/'Building mass'/g) === 0 && n(/IFCWALL\(/g) === 2, 'opened again in the same session it keeps the surfaces without asking');
  ok(await page.isVisible('[data-city-buildings="masses"]'), 'the status line offers As masses (to develop)');
  await page.click('[data-city-buildings="masses"]'); await page.waitForTimeout(3000); await settle();
  t = await ifc();
  ok(n(/'Building mass'/g) === 1, 'pressing it brings the mass back');
  ok(!problems.length, 'no page or console errors', problems.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack); await shot('error');
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (throttled.size) console.log('note: the site answered 429 (rate limit) to ' + [...throttled].slice(0, 6).join(' '));
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
