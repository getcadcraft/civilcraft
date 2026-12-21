#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-face-query.mjs — faces and edges found by a rule in one call, and a one-pick call (faces_list / edges_list with where, feature,
 * one) in the lab page, the assistant played by a script through the window's own channel; the Select by rule box taking `beside`; a part
 * script with `faces where beside top` rebuilt.
 *   PC_EXACT=0 node tools/partcraft-test/browser-face-query.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(pathToFileURL(path.join(DEV, 'i18n.js')).href)).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const P = await import(pathToFileURL(path.join(DEV, 'part.js')).href);

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;

const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw1032', { name: 'Helper', version: '1' });
  if (r.error) return { isError: true, text: r.error.message };
  return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent };
}, [name, args]);
const steps = () => pc(() => window.partcraft.hist.undoStack.length + '/' + window.partcraft.hist.redoStack.length);
const sel = () => pc(() => JSON.stringify([window.partcraft.multi?.length ?? 0, window.partcraft.pick ?? null]));
const rect = (w, hgt) => [{ type: 'rect', corner: [0, 0], opposite: [w, hgt], name: 'r' }];

try {
  await h.open();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  await pc((t) => window.partcraft.openText(t, 'Empty.partcraft.json'), JSON.stringify(P.newPart('Empty')));
  await built();
  const a = await call('sketch_add', { plane: 'front', entities: rect(60, 40) });
  ok(!a.isError, 'sketch added', a.text);
  const ex = await call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 20 } });
  ok(!ex.isError, 'extrude', ex.text); await built();
  const top = await call('faces_list', { where: 'top' });
  ok(!top.isError && top.data.faces.length === 1 && top.data.count === 1, '1. where top: one face, count 1', top.text);
  const sk = await call('sketch_add', { plane: top.data.faces[0].ref, entities: [{ type: 'point', at: [30, -10], name: 'c' }] });
  ok(!sk.isError, '1. the ref of that face is accepted by sketch_add as the plane', sk.text);
  const hole = await call('feature_add', { kind: 'hole', inputs: { sketch: 'Sketch2', d: 10, through: true } });
  ok(!hole.isError && hole.data.feature.state === 'ok', 'hole builds', hole.text);
  const holeName = hole.data.feature.name;
  const te = await call('edges_list', { where: 'straight and of top and parallel x' });
  ok(te.data.edges.length === 2, 'two straight top edges parallel to x', te.text);
  const fil = await call('feature_add', { kind: 'fillet', inputs: { edges: [te.data.edges[0].handle], r: 3 } });
  ok(!fil.isError && fil.data.feature.state === 'ok', 'a 3 mm fillet on one top edge', fil.text); await built();

  const rim = await call('edges_list', { where: 'round and of top' });
  ok(!rim.isError && rim.data.edges.length === 1 && rim.data.edges[0].type === 'circle' && rim.data.edges[0].circle.radius === 5, '2. round and of top: the hole rim, no straight edge', rim.text);
  const before = await steps(), sel0 = await sel();
  const side = await call('faces_list', { where: 'flat and sides', one: true });
  ok(side.isError && /^4 faces match; give a narrower rule: /.test(side.text) && (side.text.match(/F\d+ /g) || []).length === 4 && /f\d+\./.test(side.text), '3. flat and sides, one: refused with the count and each handle and name', side.text);
  ok((await steps()) === before && (await sel()) === sel0, '3. nothing selected, no undo step');
  // the fillet shrank one long side, so `largest` keeps the other one alone (written down: largest keeps every face of the biggest area)
  const lg = await call('faces_list', { where: 'flat and sides and largest', one: true });
  ok(!lg.isError && lg.data.face && lg.data.count === 1, '4. and largest: the fillet made one long side smaller, so one face is left and returned as face', lg.text);
  const lg2 = await call('faces_list', { where: 'flat and sides and area > 1000', one: true });
  ok(lg2.isError && /^2 faces match/.test(lg2.text), '4. the two long sides by area: refused with two candidates', lg2.text);
  const px = await call('faces_list', { where: 'facing +x', one: true });
  ok(!px.isError && px.data.face && px.data.faces.length === 1, '4. facing +x, one: returned as face', px.text);
  const fh = await call('faces_list', { feature: holeName });
  ok(!fh.isError && fh.data.faces.length === 1 && fh.data.faces[0].type === 'cylinder', '5. feature = the hole: its wall only', fh.text);
  const eh = await call('edges_list', { feature: holeName });
  ok(!eh.isError && eh.data.edges.length === 2 && eh.data.edges.every((e) => e.type === 'circle'), '5. edges of the hole: its two rims', eh.text);
  const bs = await call('faces_list', { where: 'beside top and round' });
  ok(!bs.isError && bs.data.faces.length === 2 && bs.data.faces.every((f) => f.type === 'cylinder'), '6. beside top and round: the fillet face and the hole wall', bs.text);
  const bt = await call('faces_list', { where: 'beside top' });
  ok(!bt.isError && !bt.data.faces.some((f) => f.handle === top.data.faces[0].handle) && bt.data.faces.length === 5, '6. beside top: not the top itself', bt.text);
  const bad = await call('faces_list', { where: 'tpo' });
  ok(bad.isError && /tpo/.test(bad.text), '7. tpo refused in the reader\'s words', bad.text);
  const nf = await call('faces_list', { feature: 'Nope' });
  ok(nf.isError && /Nope/.test(nf.text), '7. unknown feature refused by name', nf.text);
  const long = await call('faces_list', { where: 'x'.repeat(400) });
  ok(long.isError, '7. a 400-character rule refused by the schema', long.text);
  const old1 = await call('faces_list', { type: 'plane', facing: [0, 1, 0] });
  ok(!old1.isError && old1.data.faces.length === 1 && old1.data.count === undefined, '9. the old facing call is as before', old1.text);
  const old2 = await call('edges_list', { face: top.data.faces[0].ref.name });
  ok(!old2.isError && old2.data.edges.length > 0, '9. the old edges face call answers');

  // 8. the Select by rule box
  await page.keyboard.press('Escape');
  await page.click('.pc-tools [data-edit-menu] > summary'); await page.click('.pc-tools [data-cmd="select-by-rule"]'); await page.waitForSelector('.pc-rule-box'); await page.waitForTimeout(250);
  const type = async (s) => { await page.fill('.pc-rule-box input', s); await page.waitForTimeout(300); return page.textContent('.pc-rule-box [data-rule-count]'); };
  const nBeside = bt.data.faces.length;
  const c1 = await type('faces where beside top');
  const m1 = await pc(() => document.querySelector('.pc-rule-box').dataset.matches);
  ok(+m1 === nBeside, `8. the box lights ${m1} faces for "faces where beside top" (the tool says ${nBeside}): ${c1}`);
  const c2 = await type('faces where beside top and round');
  ok(+(await pc(() => document.querySelector('.pc-rule-box').dataset.matches)) === 2, '8. … and round: 2 faces: ' + c2);
  await shot('face-query-box');
  const c3 = await type('faces where beside');
  ok(!(await pc(() => document.querySelector('.pc-rule-box').dataset.matches)) && c3.length > 0, '8. a bare "beside" says so in words: ' + c3);
  await page.keyboard.press('Escape');

  // 8b. a script
  const script = `pcscript 1\npart "B"\nsketch S1\n  on top\n  point p1 0, 0\n  point p2 60, 0\n  point p3 60, 40\n  point p4 0, 40\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\nextrude E1\n  sketch S1\n  depth 20\nshell Hollow\n  faces where beside top and facing +x\n  t 2\n`;
  await page.click('#pc-tab-params');
  await page.setInputFiles('[data-script-file]', { name: 'Beside.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script) });
  await built(); await page.waitForTimeout(600);
  const st = await pc(() => { const r = window.partcraft.regen; return { faces: r.faces.length, bad: [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message || x.status) }; });
  ok(st.bad.length === 0, 'a script with `faces where beside top and facing +x` builds, kernel ' + (await pc(() => window.partcraft.regen.exact ? 'exact' : 'mesh')) + ' ' + JSON.stringify(st));
  await shot('face-query-script');
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
}
await h.finish();
