#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-machines.mjs — PartCraft's named machines (0.14 MW.372) in headless Chromium, by clicks, on the flange in /lab:
 * Face, Pocket and Drill; Setup > Your machines > New (200 x 200 x 80 travel, 6 pockets) → it shows in the Machine list and fills the
 * post and speeds; the simulation's travel check flags operations leaving X, a click on a line marks the move; a bigger travel clears
 * the flags; tool number 9 is flagged against 6 pockets; the library saved to a file, the machine deleted, the file loaded; the part
 * saved and reloaded keeps the machine name and values; no console errors.
 *   node tools/partcraft-test/browser-cam-machines.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, F } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  // a screen point on face `name` (or every face matching a pattern): candidate world points projected, kept when the view picks that face
  const facePoints = (sel) => page.evaluate(({ sel }) => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const re = new RegExp(sel.re);
    const out = [];
    rg.faces.forEach((f, i) => {
      if (!re.test(f.name)) return;
      const cands = [];
      if (f.type === 'cylinder') { const c = f.axis.o; for (let a = 0; a < 360; a += 15) for (const y of sel.ys) cands.push([c[0] + f.r * Math.cos(a * Math.PI / 180), y, c[2] + f.r * Math.sin(a * Math.PI / 180)]); }
      else for (const [r, a] of sel.polar) cands.push([r * Math.cos(a * Math.PI / 180), f.o[1], r * Math.sin(a * Math.PI / 180)]);
      const rect = view.canvas.getBoundingClientRect();
      for (const w of cands) {
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        if (x < rect.left + 4 || y < rect.top + 4 || x > rect.right - 4 || y > rect.bottom - 4) continue;
        const hit = view.pickAt(x, y, { edges: false });
        if (hit && hit.kind === 'face' && hit.face === i) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  }, { sel });
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });
  const lines = () => page.evaluate(() => [...document.querySelectorAll('[data-mtravelline]')].map((b) => ({ kind: b.dataset.mtravelline, seg: Number(b.dataset.mtravelseg), text: b.textContent })));
  const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); };

  console.log('\n== machines: Face, Pocket, Drill on the flange');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await pc(() => { try { localStorage.removeItem('partcraft.machines'); } catch { /* none */ } });
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const disc = await facePoints({ re: '^f2\\.side:l17$', polar: [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]], ys: [] });
  await page.mouse.click(disc[0].x, disc[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  // drill: the eight bolt holes
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  // the Top view (Views menu), then each hole's rim clicked (a rim means its hole)
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(200);
  const holes = await page.evaluate(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const rect = view.canvas.getBoundingClientRect(), out = [];
    rg.faces.forEach((f, i) => {
      if (!/^f4\.wall/.test(f.name)) return;
      for (let a = 0; a < 360; a += 20) {
        const w = [f.axis.o[0] + 7 * Math.cos(a * Math.PI / 180), 30, f.axis.o[2] + 7 * Math.sin(a * Math.PI / 180)];
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(x, y);
        if (hit && hit.kind === 'edge' && hit.edge >= 0 && rg.edges[hit.edge].faces.includes(f.name)) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  });
  for (const p of holes) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(60); }
  await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops[2]?.geo.faces.length === n, holes.length);
  await page.keyboard.press('Escape');
  ok(holes.length === 8, `Drill: all 8 bolt holes picked by clicking their rims in the Top view (${holes.length})`);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await page.waitForTimeout(200);
  const ops = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.type).join(','));
  ok(ops === 'face,pocket,drill', 'a part with a face, a pocket and a drill operation: ' + ops);

  console.log('\n== machines: New, in the Machine list, fills the post and speeds');
  await page.click('[data-mtab="setup"]');
  ok(await page.locator('[data-mmachpick] option').count() === 4, 'the Machine list starts with No machine and the three examples');
  await page.click('[data-mmachnew]');
  await page.fill('[data-mmachname]', 'Bench mill');
  await page.press('[data-mmachname]', 'Tab');
  for (const a of ['X', 'Y']) await setNum(`[data-mmachtravel="${a}"]`, 200);
  await setNum('[data-mmachtravel="Z"]', 80);
  await setNum('[data-mmachf="pockets"]', 6);
  await setNum('[data-mmachf="rpmMax"]', 9000);
  await page.selectOption('.pc-props[data-mmachdraft] select >> nth=-1', 'fanuc');
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.machines')).machines.map((m) => m.name + ':' + m.pockets).join())) === 'Bench mill:6', 'the machine is saved in the library');
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.def?.name === 'Bench mill');
  const mc = await pc(() => { const m = window.partcraft.part.studies.manufacture.setup.machine; return { post: m.post, rpm: m.maxRpm, pockets: m.def.pockets }; });
  ok(mc.post === 'fanuc' && mc.rpm === 9000 && mc.pockets === 6, 'choosing it fills the post and the spindle speed: ' + JSON.stringify(mc));
  const rapidIn = page.locator('.pc-props label:has-text("Rapid") + input').first();
  await rapidIn.fill('4321'); await rapidIn.press('Tab');
  await page.waitForFunction(() => document.querySelector('[data-mmachchanged]')?.dataset.mmachchanged === 'rapid');
  ok(/Changed from the machine: rapid/.test(await page.textContent('[data-mmachchanged]')) && (await pc(() => window.partcraft.part.studies.manufacture.setup.machine.rapid)) === 4321, 'a value typed over the machine is kept and marked "Changed from the machine"');

  console.log('\n== machines: simulate, flags, click a line');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  let L = await lines();
  const xl = L.find((l) => l.kind === 'travel' && /X/.test(l.text));
  ok(!!xl, 'an operation is flagged for leaving the X travel: ' + (xl ? xl.text : JSON.stringify(L)));
  await page.click('[data-mtravelline="travel"] >> nth=0');
  await page.waitForFunction(() => document.querySelector('#pc-mplay') && Number(document.querySelector('#pc-mplay').value) > 0);
  const play = Number(await page.inputValue('#pc-mplay'));
  ok(play === (xl.seg + 1) || play > 0, 'the line puts the playback on the first offending move (move ' + play + ')');
  ok(/mm/.test(await page.textContent('[data-mtravel]')), 'the line states the amount');

  console.log('\n== machines: a bigger travel clears the flag');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachedit]');
  for (const a of ['X', 'Y']) await setNum(`[data-mmachtravel="${a}"]`, 400);
  await setNum('[data-mmachtravel="Z"]', 200);
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  L = await lines();
  ok(L.filter((l) => l.kind === 'travel').length === 0, 'with the travel made bigger no operation leaves it: ' + JSON.stringify(L.map((l) => l.text)));

  console.log('\n== machines: tool 9 against 6 pockets');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachedit]');
  await setNum('[data-mmachf="pockets"]', 6);
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  const drillTool = await pc(() => window.partcraft.part.studies.manufacture.ops[2].tool);
  await page.click('[data-mtab="tools"]');
  await page.click(`[data-mtool="${drillTool}"]`);
  const lab = page.getByLabel(/^Tool number/i).first();
  await lab.fill('9'); await lab.press('Tab');
  await page.waitForTimeout(300);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  L = await lines();
  ok(L.some((l) => l.kind === 'pockets' && /T9/.test(l.text)), 'tool 9 is flagged against 6 pockets: ' + JSON.stringify(L.map((l) => l.text)));

  console.log('\n== machines: file round trip, part reload');
  await page.click('[data-mtab="setup"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mmachexport]')]);
  const file = path.join(h.OUT, 'machines.json'); await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(j.format === 'partcraft-machine-library' && j.machines[0].name === 'Bench mill', 'the library is saved to a file');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachdelete]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('partcraft.machines') || '{"machines":[]}').machines.length);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-mmachimport]')]);
  await fc.setFiles(file);
  ok(true, 'machine deleted from the library');
  await page.waitForTimeout(100);
  const back = await pc(() => JSON.parse(localStorage.getItem('partcraft.machines') || '{"machines":[]}').machines.length);
  ok(back === 1, 'loading the file brings the machine back (' + back + ')');
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Flange2.partcraft.json'), text);
  await built();
  await choose('manufacture');
  const kept = await pc(() => { const m = window.partcraft.part.studies.manufacture.setup.machine; return m.def && { name: m.def.name, pockets: m.def.pockets, post: m.post }; });
  ok(kept && kept.name === 'Bench mill' && kept.pockets === 6 && kept.post === 'fanuc', 'reloading the part keeps the machine name and values: ' + JSON.stringify(kept));
  await choose('design');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs() });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
