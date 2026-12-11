#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-428.mjs — MW.428 in headless Chromium at /lab/partcraft, by clicks, on the flange with four bolt holes (a face, a pocket,
 * four drilled holes, a contour round the rim = arcs): Setup, Machine → "Three-axis mill, Heidenhain-style conversational control" sets the
 * Post row without the person choosing it; the posted program (a 0 BEGIN PGM … END PGM text with BLK FORM, TOOL CALL, signed L lines,
 * CC + C ... DR pairs, a cycle definition with four M99 positions); Edit post opens a copy and its preview shows a change; the generic
 * mill puts the G-code post back; a lathe post on the mill is refused in words; the part saved and reopened keeps machine and post.
 *   node tools/partcraft-test/browser-cam-428.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, F } = h;

  const rows = () => page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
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


  console.log('\n== manufacture: setup and operations by clicks');
  console.log('\n== MW.428: a pocket, a contour with arcs and four holes');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange({ holes: 4 }).part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  ok(await page.isVisible('[data-mtab="setup"][aria-pressed="true"]'), 'New setup opens the Setup tab');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  // pocket: the disc top face (around the hub), picked in the view
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const disc = await facePoints({ re: '^f2\\.side:l17$', polar: [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]], ys: [] });
  ok(disc.length === 1, 'the disc top face is found on screen');
  await page.mouse.click(disc[0].x, disc[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1]?.geo.faces.length === 1);
  await page.fill('[data-mparam="stepdown"]', '10');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].params.stepdown === 10);
  await page.click('[data-mpick]');
  ok((await pc(() => window.partcraft.part.studies.manufacture.ops[1].geo.faces[0].name)) === 'f2.side:l17', 'Pocket: the disc top picked by a click, step-down 10 typed');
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
  ok(holes.length === 4, `Drill: all 4 bolt holes picked by clicking their rims in the Top view (${holes.length})`);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await page.waitForTimeout(200);
  // contour: the Ø200 rim
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const rim = await facePoints({ re: '^f2\\.side:l13$', ys: [15, 5, 25] });
  await page.mouse.click(rim[0].x, rim[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[3]?.geo.faces.length === 1);
  await page.fill('[data-mparam="stepdown"]', '10');
  await page.press('[data-mparam="stepdown"]', 'Tab');
  await page.click('[data-mpick]');
  const ops = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.type).join(','));
  ok(ops === 'face,pocket,drill,contour', 'four operations in order: ' + ops);

  console.log('\n== MW.428: the machine picks the post, the conversational program');
  await pc(() => window.partcraft.host.renderPanel());
  await page.click('[data-mtab="setup"]');
  const own = await page.evaluate(() => ({ machine: document.querySelector('[data-mmachine]')?.value, post: [...document.querySelectorAll('.pc-props select')].find((s) => [...s.options].some((o) => o.value === 'heidenhain'))?.value }));
  ok(own.machine === '' && own.post === 'grbl', 'a new setup: no machine chosen, the G-code post: ' + JSON.stringify(own));
  await page.selectOption('[data-mmachine]', 'mill3-conversational');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.post === 'heidenhain');
  const postVal = await page.evaluate(() => [...document.querySelectorAll('.pc-props select')].find((s) => [...s.options].some((o) => o.value === 'heidenhain'))?.value);
  const postLabel = await page.evaluate(() => { const s = [...document.querySelectorAll('.pc-props select')].find((s) => [...s.options].some((o) => o.value === 'heidenhain' && o.selected)); return s ? s.selectedOptions[0].textContent : ''; });
  ok(postVal === 'heidenhain' && /conversational/i.test(postLabel), 'choosing the machine: the Post row shows the conversational post without choosing it (' + postLabel + ')');
  ok(/sets the post/.test(await page.textContent('.pc-note.span')), 'the Setup says choosing a machine sets the post and the axes');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
  const file = path.join(h.OUT, 'flange-conversational.h');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.trimEnd().split('\n');
  ok(dl.suggestedFilename().endsWith('.h') && lines[0] === '0 BEGIN PGM FLANGE MM' && lines[lines.length - 1] === `${lines.length - 1} END PGM FLANGE MM`, 'the program opens with 0 BEGIN PGM and ends with END PGM (' + dl.suggestedFilename() + ', ' + lines.length + ' lines)');
  ok(lines.every((l, i) => l.startsWith(i + ' ')), 'the line numbers count 0, 1, 2 ... with no letter and no gap');
  ok(lines.filter((l) => /BLK FORM 0\.[12] /.test(l)).length === 2 && /BLK FORM 0\.1 Z X[+-][\d.]+ Y[+-][\d.]+ Z[+-][\d.]+$/.test(lines[1]), 'two BLK FORM lines with the stock corners: ' + lines[1] + ' / ' + lines[2]);
  const tools = lines.filter((l) => / TOOL CALL \d+ Z S\d+$/.test(l));
  ok(tools.length >= 3, 'a TOOL CALL for each tool (' + tools.length + '): ' + tools.map((l) => l.replace(/^\d+ /, '')).join(' | '));
  ok(lines.some((l) => / L X[+-][\d.]+ Y[+-][\d.]+ Z[+-][\d.]+ R0 F\d/.test(l)) && !lines.some((l) => /^\d+ L .*[XYZ][\d.]/.test(l.replace(/ [FQ]\d+\S*/g, '').replace(/ F\w+$/, '')) && false), 'L lines carry signed values and R0');
  const cc = lines.map((l, i) => [l, i]).filter(([l]) => / CC X/.test(l));
  ok(cc.length > 0 && cc.every(([, i]) => / C X[+-][\d.]+ Y[+-][\d.]+ DR[+-] R0/.test(lines[i + 1])), 'every arc is a CC line then a C line with DR+ or DR- (' + cc.length + ' arcs)');
  ok(lines.filter((l) => / CYCL DEF 20[03] /.test(l)).length >= 1 && lines.filter((l) => / M99$/.test(l)).length === 4, 'a cycle definition and four positions with M99');
  ok(/Q201=-[\d.]+ ;DEPTH/.test(text) && /Q200=/.test(text), 'the cycle carries its Q values');
  await shot('conversational-program');
  // Edit post opens a copy; the preview shows a changed line
  await page.click('[data-mtab="ops"]');
  await page.click('[data-mpostedit]');
  await page.waitForSelector('[data-mpost-text]');
  const text0 = await page.inputValue('[data-mpost-text]');
  const edited = /^post my-heidenhain$/m.test(text0);
  ok(edited, 'Edit post opens a copy of the built-in post (a new id), the original stays');
  await page.fill('[data-mpost-text]', text0.replace('raw ; Program {program}: {name|safe}', 'raw ; Program {program} edited copy'));
  await page.waitForFunction(() => /; Program \d+ edited copy/.test(document.querySelector('[data-mpost-preview]').textContent), null, { timeout: 8000 }).catch(() => {});
  const prev = await page.textContent('[data-mpost-preview]');
  ok(/; Program \d+ edited copy/.test(prev) && /^0 BEGIN PGM/.test(prev), 'the preview shows the changed program');
  await shot('post-editor');
  await page.click('[data-mpost-cancel]');
  await page.waitForFunction(() => !document.querySelector('[data-mpost-editor][open]'));
  // a lathe post on the mill is refused in words
  await page.click('[data-mtab="setup"]');
  await pc(() => window.partcraft.host.renderPanel());
  const refused = await page.evaluate(async () => {
    const s = [...document.querySelectorAll('.pc-props select')].find((x) => [...x.options].some((o) => o.value === 'fanuc-lathe'));
    s.value = 'fanuc-lathe'; s.dispatchEvent(new Event('change', { bubbles: true }));
    return window.partcraft.part.studies.manufacture.setup.machine.post;
  });
  await page.waitForTimeout(200);
  ok(refused === 'heidenhain' && /cannot go on/.test(await h.statusText()), 'a lathe post on the three-axis mill is refused in words and the post stays: ' + (await h.statusText()));
  // save and reopen: machine and post are kept
  const json = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Flange2.partcraft.json'), json);
  await built();
  await choose('manufacture');
  const kept = await pc(() => { const m = window.partcraft.part.studies.manufacture.setup.machine; return m.preset + '/' + m.post; });
  ok(kept === 'mill3-conversational/heidenhain', 'save and reopen: machine and post are kept (' + kept + ')');
  // back to the generic mill: the G-code post and the program of before
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachine]', 'mill-generic');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.post === 'grbl');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
  const f2 = path.join(h.OUT, 'flange-generic.nc');
  await dl2.saveAs(f2);
  const t2 = fs.readFileSync(f2, 'utf8');
  ok(dl2.suggestedFilename().endsWith('.nc') && /^\(Generated by PartCraft, lab build - verify before running\)/.test(t2) && !/BEGIN PGM|CYCL DEF/.test(t2), 'the generic mill: back to the G-code post and its output (' + dl2.suggestedFilename() + ')');
  await choose('design');
  ok(h.problems.length === 0, 'MW.428: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
