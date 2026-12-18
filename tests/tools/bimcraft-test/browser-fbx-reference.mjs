#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fbx-reference.mjs — an FBX file as a reference model beside a building, in /lab/bimcraft. The FBX is written by
 * ModelCraft's own exporter (its lab modules, run in the page): a duct box planted through a wall of the small house and a group
 * holding a colored pump. Checks: it lists under Models as a reference, names / tree / colors come in, Offset moves it, it hides,
 * Measure works on it, Clash against the walls finds the planted overlap (and no longer after it is moved away), ModelCraft's
 * reader still opens the same file, and an FBX opened alone opens too.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw929 --lab --with fixtures/bimcraft -- tools/bimcraft-test/browser-fbx-reference.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const SHOTS = path.join('tmp', 'mw929');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } return !!c; };
const HOUSE = path.resolve('fixtures/bimcraft/small-house.ifc');
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });   // every panel section stays open
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = () => page.textContent('[data-status]');
const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 90000 });
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const goto = async () => {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.render'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
};
const models = () => page.evaluate(() => window.bimcraftModels.list());
/** Clash walls × the reference model's elements: the names found. */
const clash = async () => {
  await page.evaluate(async () => {
    const opts = () => [...document.querySelectorAll('[data-clash-a] option')].map((o) => o.value);
    window.bimcraftClash.set('all', 'all', 0);
    await new Promise((r) => setTimeout(r, 300));
    const wall = opts().find((v) => /^cls:IfcWall/.test(v)) || opts().find((v) => /wall/i.test(v));
    window.bimcraftClash.set(wall, 'cls:IfcBuildingElementProxy', 0);
    await window.bimcraftClash.run();
  });
  await page.waitForFunction(() => Array.isArray(window.bimcraftClash.results()), null, { timeout: 90000 });
  return page.evaluate(() => ({ n: window.bimcraftClash.results().length, text: document.querySelector('[data-clash-results]')?.textContent || '', a: document.querySelector('[data-clash-a]')?.value }));
};

try {
  await goto();
  console.log('  machine: ' + await machine(page));
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /);
  await page.waitForTimeout(1000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length, null, { timeout: 90000 });
  const wall = await page.evaluate(() => { const w = window.bimcraftPlan.state.data.walls[0]; return { a: w.a, b: w.b }; });
  await page.click('[data-model-toggle]');
  const mid = [(wall.a[0] + wall.b[0]) / 2000, (wall.a[1] + wall.b[1]) / 2000];   // meters
  console.log('  planted across the wall at ' + mid.map((v) => v.toFixed(2)).join(', ') + ' m');

  // ModelCraft writes the file: its own model and FBX export, from its lab build
  const made = await page.evaluate(async ([mx, my]) => {
    const MC = '/assets/apps/modelcraft/dev/';
    const M = await import(MC + 'model.js'), { exportFbx } = await import(MC + 'io/fbx-export.js'), P = await import(MC + 'mesh/primitives.js');
    const m = new M.Model();
    m.units = 'mm';
    m.change('build', (x) => {
      const duct = x.newDef('component', 'Duct');
      M.addPolygon(duct, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
      M.pushPull(duct, [...duct.faces.keys()][0], 1);
      for (const f of duct.faces.values()) f.color = '#cc3311';
      x.place(x.root, duct.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, mx - 0.5, my - 0.5, 0.6, 1]);
      const plant = x.newDef('group', 'Plant');
      const pump = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.4, h: 0.8, segs: 24 }), 'Pump');
      const iid = x.place(plant, pump.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0.4, 1]);
      plant.insts.get(iid).color = '#2266cc';
      x.place(x.root, plant.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -4, -4, 0, 1]);
    });
    const { bytes } = exportFbx(m, { name: 'Coordination' });
    const b64 = btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join(''));
    const { readFbxRef } = await import('/assets/apps/bimcraft/dev/fbx-ref.js');
    const { parseFbx } = await import(MC + 'io/fbx-parse.js'), { readFbxScene } = await import(MC + 'io/fbx-import.js');
    const r = readFbxRef(bytes), sc = await readFbxScene(parseFbx(bytes));
    const box = (s) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < s.positions.length; i++) { lo[i % 3] = Math.min(lo[i % 3], s.positions[i]); hi[i % 3] = Math.max(hi[i % 3], s.positions[i]); } return { lo, hi }; };
    return { b64, solids: r.solids.map((s) => ({ name: s.name, ...box(s), colors: s.parts.map((p) => p.color && p.color.map((c) => Math.round(c * 255))) })), groups: r.groups, facts: r.facts, mc: [...sc.objects.values()].filter((o) => o.type === 'Model').map((o) => o.name) };
  }, mid);
  const FBX = path.join(SHOTS, 'coordination.fbx');
  fs.writeFileSync(FBX, Buffer.from(made.b64, 'base64'));
  console.log('  read: ' + JSON.stringify({ solids: made.solids, groups: made.groups, facts: made.facts }));
  const duct = made.solids.find((s) => /Duct/.test(s.name));
  ok(duct && Math.abs(duct.lo[0] - (mid[0] * 1000 - 500)) < 1 && Math.abs(duct.hi[2] - 1600) < 1 && Math.abs(duct.hi[1] - (mid[1] * 1000 + 500)) < 1, 'units and up axis: the duct lands where it was drawn (mm, Z up)');
  ok(made.groups.some((g) => /Plant/.test(g.name)) && made.solids.some((s) => /Pump/.test(s.name)), 'names and the group come in');
  ok(made.mc.some((n) => /Duct/.test(n)) && made.mc.some((n) => /Plant/.test(n)), "ModelCraft's reader still opens the same FBX", made.mc.join(', '));

  // open it beside the house
  await page.setInputFiles('[data-file]', FBX);
  await waitStatus(/reference model/);
  console.log('  status: ' + await status());
  let list = await models();
  ok(list.length === 2 && list[1].name === 'coordination.fbx', 'listed under Models beside the house', JSON.stringify(list.map((m) => m.name)));
  const tag = await page.evaluate((i) => {
    const li = document.querySelector('[data-model-list] li[data-model="' + i + '"]'), chain = [];
    for (let e = li?.querySelector('summary'); e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || e.hidden || (e.tagName === 'DETAILS' && !e.open)) chain.push(e.tagName + '.' + e.className + ' ' + [...e.attributes].map((a) => a.name).join(',')); }
    return { placed: li?.querySelector('[data-model-placed]')?.dataset.modelPlaced, text: li?.querySelector('[data-model-placed]')?.textContent, chain };
  }, list[1].mi);
  console.log('  list row: ' + JSON.stringify(tag));
  ok(tag.placed === 'reference' && /reference/i.test(tag.text), 'tagged as a reference', JSON.stringify(tag));
  await page.click('[data-view="top"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot('beside');
  const mi = list[1].mi;

  const c1 = await clash();
  ok(c1.n >= 1 && /Duct/.test(c1.text), 'clash against the walls finds the planted overlap', JSON.stringify(c1).slice(0, 300));
  await page.evaluate(() => document.querySelector('[data-clash-sec]')?.scrollIntoView());
  await shot('clash');

  // move it with the list's Offset form
  await page.click('[data-model-offset="' + mi + '"] summary');
  await page.fill('[data-model-offset="' + mi + '"] [data-axis="X"]', '20000');
  await page.click('[data-model-offset="' + mi + '"] button[type="submit"]');
  await waitStatus(/coordination\.fbx/);
  list = await models();
  ok(Math.abs(list[1].offset[0] - 20) < 1e-9, 'Offset moves it 20 m', JSON.stringify(list[1].offset) + ' ' + await status());
  const c2 = await clash();
  ok(c2.n === 0, 'moved away: no clash left', String(c2.n));

  // hide
  await page.click('[data-model-visible="' + mi + '"]');
  ok((await models())[1].visible === false, 'hidden with its checkbox');
  await page.click('[data-model-visible="' + mi + '"]');
  ok((await models())[1].visible === true, 'shown again');

  // the tree: make it the active model
  await page.click('[data-model-active="' + mi + '"]');
  await page.waitForTimeout(800);
  // the rows are named as they open: open the way to every element
  await page.evaluate(() => { const { tree: t, view } = window.bimcraftTree(), keys = []; const walk = (n) => { if (n.geo) keys.push(n.key); n.kids.forEach(walk); }; walk(t.root); keys.forEach((k) => view.reveal([k])); document.querySelector('[data-tree-sec]')?.scrollIntoView(); });
  await page.waitForTimeout(500);
  const tree = await page.evaluate(() => document.querySelector('[data-tree-sec]')?.innerText || '');
  ok(/Plant/.test(tree) && /Duct/.test(tree) && /Pump/.test(tree), 'its tree shows the names and the group', tree.replace(/\s+/g, ' ').slice(0, 400));
  await page.evaluate(() => document.querySelector('[data-model-list]')?.scrollIntoView());
  await shot('tree');

  // measure on it: the house hidden, the reference framed, two real clicks on the view
  await page.click('[data-model-visible="' + list[0].mi + '"]');
  await page.click('[data-view="top"]');
  await page.waitForTimeout(1200);
  await page.click('[data-toggle="measure"]');
  await page.click('[data-measure-mode="distance"]');
  const hits = await page.evaluate(() => { const r = document.querySelector('[data-canvas]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // clicks over the canvas on a grid until Measure has two points on the reference model
  let measured = '';
  const labels = () => page.evaluate(() => [...document.querySelectorAll('[data-measure-labels] *')].map((e) => e.textContent.trim()).filter(Boolean).join(' | '));
  outer: for (let gy = 1; gy < 16; gy++) for (let gx = 1; gx < 16; gx++) {
    const x = hits.x + hits.w * gx / 16, y = hits.y + hits.h * gy / 16;
    if (await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.matches('[data-canvas]') !== true, [x, y])) continue;
    await page.mouse.click(x, y);
    measured = await labels();
    if (/\d/.test(measured)) break outer;
  }
  ok(/\d/.test(measured), 'Measure gives a distance on the reference model', measured + ' / ' + await status());
  console.log('  measured: ' + measured);
  await shot('measure');

  // the same file alone
  await goto();
  await page.setInputFiles('[data-file]', FBX);
  await waitStatus(/FBX model: /);
  console.log('  alone: ' + await status());
  ok((await models()).length === 1, 'an FBX opens alone as well');
  await shot('alone');
  ok(!problems.filter((p) => !/favicon|ERR_ABORTED|status of 429/.test(p)).length, 'no console errors', problems.slice(0, 4).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  console.log('  status: ' + await status().catch(() => ''));
  console.log('  problems: ' + problems.slice(0, 6).join(' | '));
  await shot('error').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
