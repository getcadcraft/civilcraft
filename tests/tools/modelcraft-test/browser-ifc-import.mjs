#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ifc-import.mjs — ModelCraft opens IFC, in the real page (/lab/modelcraft): the sample house at true size with a
 * group per level, a door named as in the file with its properties, the Walls tag hiding the walls, Undo; drag and drop;
 * an IFC written by ModelCraft opened again; a damaged file refused; and, with --big <file>, a 200 MB file opened while
 * the page keeps answering (the longest gap between frames is measured).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw981 --lab --timeout 600 \
 *     --with public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc [--with testfiles/generated/scale11/cc-ifc-big-210.ifc] \
 *     -- tools/modelcraft-test/browser-ifc-import.mjs [--big testfiles/generated/scale11/cc-ifc-big-210.ifc]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLE = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
const BIG = process.argv.includes('--big') ? path.join(ROOT, process.argv[process.argv.indexOf('--big') + 1]) : null;
const OUT = path.join(ROOT, 'tmp/mw981'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('  console: ' + m.text().slice(0, 300)); });
  page.on('response', (r) => { if (r.status() >= 400) console.log('  ' + r.status() + ' ' + r.url().slice(0, 200)); });
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
  return { ctx, page, errors };
}
const status = (page) => page.evaluate(() => [...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' | ').slice(-600));
const closeDialogs = (page) => page.evaluate(() => document.querySelectorAll('dialog.mc-dialog[open]').forEach((d) => d.close()));
async function openIfc(page, file, timeout = 90000) {
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForSelector('[data-ifc-report]', { timeout });
  const text = await page.locator('[data-ifc-report]').innerText();
  await page.locator('dialog.mc-dialog[open] button[data-key="close"]').click();
  await page.waitForTimeout(800);
  return text;
}
/** What the model holds: the file group, its level groups, every element with its world box. */
const survey = (page) => page.evaluate(() => {
  const M = window.modelcraft.model, root = M.root;
  const [topIid, topI] = [...root.insts].pop(), top = M.def(topI.def);
  const levels = [], els = [];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [liid, li] of top.insts) {
    const g = M.def(li.def);
    levels.push({ iid: liid, name: g.name, n: g.insts.size });
    for (const [iid, i] of g.insts) els.push({ iid, liid, name: i.name, tag: i.tag, cls: i.ifcClass || null, ifc: i.ifc || null });
  }
  const bb = M.bbox();
  return { topIid, top: top.name, levels, els, bb, storeys: M.storeys, tags: M.tags.map((t) => t.name) };
});
const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png') });

const ONLY_BIG = process.argv.includes('--only-big');
try {
  if (!ONLY_BIG) {
  console.log('sample house');
  let { ctx, page, errors } = await open();
  const rep = await openIfc(page, SAMPLE);
  console.log('  report: ' + rep.replace(/\n/g, ' / ').slice(0, 900));
  console.log('  status: ' + (await status(page)));
  let s = await survey(page);
  console.log('  levels', JSON.stringify(s.levels), 'bbox', JSON.stringify(s.bb), 'tags', s.tags.join(','));
  ok(s.levels.map((l) => l.name).join() === 'Level 1,Level 2,Not on a level', 'a group per level: ' + s.levels.map((l) => l.name + ' ' + l.n).join(', '));
  ok(s.els.length === 48, '48 elements (' + s.els.length + ')');
  const door = s.els.find((e) => e.name === 'Entry door with sidelites');
  ok(door && door.tag === 'Doors' && door.cls === 'door', 'the door group is named as in the file, tagged Doors, class door');
  ok(door?.ifc?.props?.some(([k, v]) => k === 'Qto_DoorBaseQuantities.Width' && v === '1524'), 'the door carries its quantities');
  const walls = s.els.filter((e) => e.tag === 'Walls');
  ok(walls.length === 13, '13 walls tagged Walls');
  // true size: the entry door's placement holds 1.524 m wide by 2.032 m high
  const size = await page.evaluate(({ liid, iid, topIid }) => {
    const M = window.modelcraft.model, top = M.def(M.root.insts.get(topIid).def), g = M.def(top.insts.get(liid).def), i = g.insts.get(iid);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    const walk = (d, depth) => {
      if (d.mesh) { const P = d.mesh.P; for (let v = 0; v < d.mesh.nv; v++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[v * 3 + k]); mx[k] = Math.max(mx[k], P[v * 3 + k]); } }
      else for (const c of d.insts.values()) walk(M.def(c.def), depth + 1);
    };
    walk(M.def(i.def), 0);
    return mx.map((v, k) => v - mn[k]);
  }, { liid: door.liid, iid: door.iid, topIid: s.topIid });
  console.log('  door box (own axes)', size.map((v) => v.toFixed(3)).join(' x '));
  ok(Math.abs(Math.max(size[0], size[1]) - 1.524) < 0.15 && Math.abs(size[2] - 2.032) < 0.15, 'the door is its true size in meters');
  // outliner: open the file group and a level
  const rows = await page.evaluate(() => document.querySelector('.mc-tree, [data-tree]')?.textContent.slice(0, 400) || '');
  console.log('  outliner: ' + rows);
  await page.evaluate(() => window.ccInput.run('camera.extents'));
  await page.waitForTimeout(1000);
  await shot(page, '1-house');
  ok(/Picture window|Interior/.test(rows) && !/Part 1/.test(rows), 'the outliner lists elements by their names, pieces folded');
  await page.locator('li[data-tag="Site"] button.mc-eye').first().evaluate((e) => e.click());   // the site slab is 100 m wide: hide it to see the house
  await page.evaluate(() => window.ccInput.run('camera.extents'));
  await page.waitForTimeout(800);
  // Entity info of the door
  await page.evaluate(({ topIid, liid, iid }) => { const a = window.modelcraft; a.host.path = [topIid, liid]; a.host.setSel([{ t: 'i', id: iid }]); a.afterHistory(); }, { topIid: s.topIid, liid: door.liid, iid: door.iid });
  await page.waitForSelector('[data-mc-ifc]', { timeout: 15000 }).catch(() => {});
  const info = await page.locator('[data-mc-ifc]').first().innerText().catch(() => '');
  ok(/IfcDoor/.test(info) && /Qto_DoorBaseQuantities\.Width/.test(info), 'Entity info shows From the IFC file with class and properties');
  await page.locator('[data-mc-ifc]').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '2-door-info');
  await page.evaluate(() => { const a = window.modelcraft; a.host.path = []; a.host.setSel([]); a.afterHistory(); });
  await page.waitForTimeout(600);
  // hide the Walls tag with its box in the Tags panel
  await shot(page, '3-walls-shown');
  const drawn = () => page.evaluate(() => { const r = window.modelcraft.view.renderer; window.modelcraft.view.invalidate(); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(r.info.render.triangles)))); });
  const before = await drawn();
  const box = page.locator('li[data-tag="Walls"] button.mc-eye').first();
  ok(await box.count() === 1, 'the Tags panel lists Walls');
  await box.evaluate((e) => e.click());
  await page.waitForTimeout(800);
  const after = await drawn();
  ok(await page.evaluate(() => window.modelcraft.model.tag('Walls').hidden === true), 'the Walls tag is hidden');
  ok(after < before, `hiding the walls tag hides walls (triangles drawn ${before} → ${after})`);
  await shot(page, '4-walls-hidden');
  // own export and reopen
  await box.evaluate((e) => e.click());   // shown again
  await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-export="ifc"]').first().evaluate((e) => e.click())]);
  const own = path.join(OUT, 'own.ifc'); await dl.saveAs(own);
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(errors.length === 0, 'no page errors ' + errors.join('; '));
  await ctx.close();

  console.log('ModelCraft\'s own IFC, opened again');
  ({ ctx, page, errors } = await open());
  const base = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  await openIfc(page, own);
  s = await survey(page);
  console.log('  levels', JSON.stringify(s.levels), 'tags', s.tags.join(','));
  ok(s.els.length >= 3 && s.els.some((e) => e.tag === 'Walls'), 'the file ModelCraft wrote opens again with its elements (' + s.els.length + ')');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === base, 'one Undo removes the import');

  console.log('drag and drop, a damaged file');
  const text = fs.readFileSync(SAMPLE, 'utf8');
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.items.add(new File([t], 'dropped-house.ifc'));
    document.querySelector('.mc-stage').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, text);
  await page.waitForSelector('[data-ifc-report]', { timeout: 90000 }).catch(() => {});
  ok(await page.locator('[data-ifc-report]').count() === 1, 'a dropped .ifc opens');
  await closeDialogs(page);
  await page.waitForTimeout(500);
  const bad = path.join(OUT, 'bad.ifc'); fs.writeFileSync(bad, 'this is not a building\n');
  await page.setInputFiles('[data-file-open]', bad);
  await page.waitForFunction(() => /not an IFC file/.test([...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' ')), null, { timeout: 30000 }).catch(() => {});
  ok(/not an IFC file/.test(await status(page)), 'a damaged file is refused in words (through Open)');
  ok(errors.length === 0, 'no page errors ' + errors.join('; '));
  await ctx.close();


  console.log('tags: by class, by layer, none');
  {
    // the sample house with two layers over its wall and slab representations (as the Node test writes them)
    const src = fs.readFileSync(SAMPLE, 'utf8');
    const repsOf = (cls) => { const out = []; for (const mm of src.matchAll(new RegExp('^#\\d+=' + cls + '\\((?:[^,]*,){6}(#\\d+)', 'gm'))) { const pds = src.match(new RegExp('^' + mm[1] + '=IFCPRODUCTDEFINITIONSHAPE\\(\\$,\\$,\\(([^)]*)\\)', 'm')); if (pds) out.push(...pds[1].split(',')); } return out; };
    let id = Math.max(...[...src.matchAll(/^#(\d+)=/gm)].map((x) => +x[1])) + 1;
    const add = [['A-WALL-EXT', repsOf('IFCWALL')], ['S-SLAB', repsOf('IFCSLAB')]].map(([n, r]) => '#' + id++ + "=IFCPRESENTATIONLAYERASSIGNMENT('" + n + "',$,(" + r.join(',') + '),$);').join('\n');
    const LAYERED = path.join(OUT, 'layered.ifc'); fs.writeFileSync(LAYERED, src.replace('ENDSEC;\nEND-ISO', add + '\nENDSEC;\nEND-ISO'));
    const tagState = (page) => page.evaluate(() => { const M = window.modelcraft.model, per = {}; for (const d of M.defs.values()) for (const i of d.insts.values()) if (i.ifc) per[i.tag || ''] = (per[i.tag || ''] || 0) + 1; return { tags: M.tags.map((t) => t.name), per, base: M.root.insts.size }; });
    const choose = async (page, v) => { await page.selectOption('[data-ifc-tags]', v); await page.waitForTimeout(600); };
    const reopen = async (page, file) => {
      await page.setInputFiles('[data-file-import]', file);
      await page.waitForSelector('[data-ifc-report]', { timeout: 90000 });
      await page.waitForTimeout(500);
    };
    let { ctx, page, errors } = await open();
    await page.evaluate(() => { window.modelcraft.model.tags.push({ name: 'S-SLAB' }); });   // the person's own tag, named like a layer
    await reopen(page, LAYERED);
    ok(await page.locator('[data-ifc-tags]').inputValue() === 'class', 'the report shows Tags: By class by default');
    ok((await page.locator('[data-ifc-tags] option').allInnerTexts()).join() === 'By class,By layer,None', 'the three choices are By class, By layer, None');
    ok(/Layers in the file: 2/.test(await page.locator('[data-ifc-report]').innerText()), 'the report counts 2 layers');
    let ts = await tagState(page);
    console.log('  by class: ' + JSON.stringify(ts));
    ok(ts.tags.includes('Walls') && ts.per.Walls === 13, 'by class: the class tags are in the tag list');
    await shot(page, '7-tags-class');
    await choose(page, 'layer');
    ts = await tagState(page);
    console.log('  by layer: ' + JSON.stringify(ts));
    ok(ts.per['A-WALL-EXT'] === 13 && ts.per['S-SLAB'] >= 2, 'by layer: elements carry the layer names as tags');
    ok(!ts.tags.includes('Walls') && ts.tags.length === 2 && ts.per[''] > 0 && !ts.per.Walls, 'the class tags are gone from the list; elements on no layer have no tag');
    await shot(page, '8-tags-layer');
    await page.evaluate(() => window.modelcraft.model.undo());
    ts = await tagState(page);
    ok(ts.tags.includes('Walls') && ts.per.Walls === 13, 'one Undo brings the class tags back');
    await page.evaluate(() => window.modelcraft.model.undo());
    ok((await tagState(page)).per.Walls === undefined && !(await tagState(page)).tags.includes('Walls'), 'a second Undo removes the import');
    await page.evaluate(() => { window.modelcraft.model.redo(); window.modelcraft.model.redo(); });
    await choose(page, 'none');
    ts = await tagState(page);
    console.log('  none: ' + JSON.stringify(ts));
    ok(Object.keys(ts.per).join() === '' && ts.tags.join() === 'S-SLAB', 'none: no element has a tag and no import tag is left; the own S-SLAB tag stays');
    ok(await page.evaluate(() => localStorage.getItem('modelcraft.ifcTags')) === 'none', 'the choice is remembered');
    await closeDialogs(page);
    // a click on an element: its data shows Layer
    const s2 = await survey(page);
    const wall = s2.els.find((e) => e.ifc?.layer === 'A-WALL-EXT');
    await page.evaluate(({ topIid, liid, iid }) => { const a = window.modelcraft; a.host.path = [topIid, liid]; a.host.setSel([{ t: 'i', id: iid }]); a.afterHistory(); }, { topIid: s2.topIid, liid: wall.liid, iid: wall.iid });
    await page.waitForSelector('[data-mc-ifc]', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const info = await page.locator('[data-mc-ifc]').first().innerText().catch(() => '');
    console.log('  info: ' + info.replace(/\n/g, ' / ').slice(0, 300) + ' wall=' + JSON.stringify(wall?.ifc?.layer));
    ok(/Layer\s*A-WALL-EXT/.test(info), 'Entity info shows Layer A-WALL-EXT');
    await page.evaluate(() => { const a = window.modelcraft; a.host.path = []; a.host.setSel([]); a.afterHistory(); });
    // a second file comes in under the remembered choice
    await reopen(page, LAYERED);
    ok(await page.locator('[data-ifc-tags]').inputValue() === 'none', 'the second file opens under the remembered None');
    ts = await tagState(page);
    ok(Object.values(ts.per).length === 1 && ts.per[''] === 96, 'the second import has no tags (' + JSON.stringify(ts.per) + ')');
    await closeDialogs(page);
    // a file with no layers
    await page.evaluate(() => localStorage.setItem('modelcraft.ifcTags', 'layer'));
    await reopen(page, SAMPLE);
    ok(await page.locator('[data-ifc-tags] option[value="layer"]').isDisabled(), 'no layers: By layer is disabled');
    ok(/This file has no layers/.test(await page.locator('[data-ifc-report]').innerText()), 'no layers: the sentence says so');
    ok(await page.locator('[data-ifc-tags]').inputValue() === 'class', 'no layers: the import came in by class');
    await shot(page, '9-no-layers');
    ok(errors.length === 0, 'no page errors ' + errors.join('; '));
    await ctx.close();
  }

  }
  if (BIG) {
    console.log('big file ' + Math.round(fs.statSync(BIG).size / 1e6) + ' MB');
    const { ctx, page, errors } = await open();
    await page.evaluate(() => {
      window.__gap = 0; window.__steps = []; let last = performance.now();
      setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - last); last = n; const s = document.querySelector('[data-convert-step]')?.textContent; if (s && window.__steps[window.__steps.length - 1] !== s) window.__steps.push(s); }, 50);
    });
    const t0 = Date.now();
    await page.setInputFiles('[data-file-import]', BIG);
    let seen = false;
    while (Date.now() - t0 < 360000) {
      const r = await page.evaluate(() => ({ done: !!document.querySelector('[data-ifc-report]'), gap: Math.round(window.__gap), step: window.__steps[window.__steps.length - 1] || '', msg: [...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' ').slice(-200) }));
      console.log(`  ${Math.round((Date.now() - t0) / 1000)} s: longest gap ${r.gap} ms; ${r.step}`);
      if (r.step && !seen) { seen = true; await shot(page, '5-progress'); }
      if (r.done || /could not|not an IFC/i.test(r.msg)) break;
      await page.waitForTimeout(5000);
    }
    const out = await page.evaluate(() => ({ done: !!document.querySelector('[data-ifc-report]'), gap: Math.round(window.__gap), steps: window.__steps.length, report: document.querySelector('[data-ifc-report]')?.innerText || '' }));
    console.log('  ' + Math.round((Date.now() - t0) / 1000) + ' s, longest gap ' + out.gap + ' ms, ' + out.steps + ' progress lines; ' + out.report.replace(/\n/g, ' / ').slice(0, 500));
    ok(out.done, 'the big file opened');
    ok(out.steps > 3, 'progress was shown');
    ok(errors.length === 0, 'no page errors ' + errors.join('; '));
    await shot(page, '6-big');
    await ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
await browser.close();
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
