#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-beam-sloped.mjs — MW.1083 sloped beams in the real /lab page: Far end higher by in Properties and in the Beam tool, the true length and slope,
 * the plan arrow, Undo, three beams drawn with -300, the saved IFC (Slope) and its reopening, the 45 degree refusal, no field on a curved beam,
 * no column cut-back on a sloped beam, Copy to levels and Create similar keeping the rise.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1083 --lab --timeout 600 -- tools/bimcraft-test/browser-beam-sloped.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1083');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: false });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const frame = async (x0, y0, x1, y1) => { await page.evaluate((b) => { const pv = window.bimcraftPlan.view; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 }); await page.waitForTimeout(200); };
const tool = async (name, menu = 'data-res-tools') => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const beams = () => page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ id: b.id, guid: b.guid, a: b.a, b: b.b, len: b.len, trueLen: b.trueLen, endRise: b.endRise, top: b.top, topB: b.topB, bulge: b.bulge, netLen: b.netLen, pieces: b.pieces })));
const select = async (ids) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((ids) => { const api = window.bimcraftStructure.api; api.host.select(ids.map((id) => api.kb() + id)); }, ids); await page.waitForTimeout(250); };
const ifcText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftStructure.api.ed().save()));
const undo = async () => { await page.evaluate(() => document.querySelector('[data-edit-undo], [data-undo]')?.click()); await settled(); };
const status = () => page.textContent('[data-status]');
const arrowSegs = (guidId) => page.evaluate((id) => { const api = window.bimcraftStructure.api; return window.bimcraftPlan.view.scene.symbols.filter((s) => s.key - api.kb() === id).map((s) => s.thin.length); }, guidId);

try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sloped beam'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await frame(-2000, -2000, 10000, 8000);
  console.log('== draw a level 6000 beam, then set the rise in Properties');
  await tool('beam');
  await setField('[data-beam-width]', '300 mm'); await setField('[data-beam-depth]', '500 mm');
  ok(await page.isVisible('[data-beam-rise]'), 'the Beam tool offers Far end higher by');
  await planClick(0, 0); await planClick(6000, 0); await settled();
  let B = await beams();
  ok(B.length === 1 && B[0].endRise === 0 && near(B[0].len, 6000, 1), 'one level beam, 6000 long', B);
  const lvl = await arrowSegs(B[0].id);
  ok(lvl.length === 1 && lvl[0] === 1, 'a level beam has no arrow on the plan', lvl);
  await select([B[0].id]);
  await page.waitForSelector('[data-mp-beamrise]');
  await setField('[data-mp-beamrise]', '400 mm');
  B = await beams();
  ok(B.length === 1 && near(B[0].endRise, 400, 0.01) && near(B[0].trueLen, 6013.3, 1) && near(B[0].topB - B[0].top, 400, 0.01), 'Far end higher by 400: true length 6013, far top 400 higher', B[0]);
  const len = await page.$eval('[data-mp-beamlen]', (e) => e.textContent), sl = await page.$eval('[data-mp-beamslope]', (e) => e.textContent);
  ok(/6,?\s?013/.test(len.replace(/\s/g, '')) || /6013/.test(len.replace(/[\s,]/g, '')), 'Properties shows Length 6013', len);
  ok(/3\.8/.test(sl) && /1 : 15/.test(sl), 'Properties shows slope 3.8 deg and 1 : 15', sl);
  let txt = await ifcText();
  const v = txt.match(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,([\d.eE+-]+)/);
  ok(v && Math.abs(Number(v[1]) - 0.3 * 0.5 * 6.01332) / (0.3 * 0.5 * 6.01332) < 0.001, 'volume 0.3 x 0.5 x 6.013 within 0.1 percent', v && v[1]);
  const sl2 = txt.match(/'Slope',\$,IFCPLANEANGLEMEASURE\(([\d.eE+-]+)\)/);
  ok(sl2 && Number(sl2[1]) > 0.05, 'IFC Pset_BeamCommon Slope is the angle, not 0', sl2 && sl2[1]);
  const arr = await arrowSegs(B[0].id);
  ok(arr.length === 1 && arr[0] === 4, 'the plan draws the beam line plus an arrow (3 more lines) toward the higher end', arr);
  await page.screenshot({ path: path.join(OUT, '01-sloped.png') });
  console.log('== Undo');
  await undo();
  B = await beams();
  ok(B.length === 1 && B[0].endRise === 0, 'one Undo makes it level again', B[0]);
  console.log('== refuse 46 degrees');
  await select([B[0].id]); await page.waitForSelector('[data-mp-beamrise]');
  await setField('[data-mp-beamrise]', '6300 mm');
  B = await beams();
  ok(B[0].endRise === 0 && /45 degrees/.test(await status()), 'a rise of 6300 over 6000 (46 deg) is refused in words', await status());
  console.log('== three beams drawn with -300');
  await tool('beam');
  await setField('[data-beam-rise]', '-300 mm');
  for (const y of [2000, 3000, 4000]) { await planClick(0, y); await planClick(4000, y); await settled(); }
  B = await beams();
  const dn = B.filter((b) => near(b.endRise, -300, 0.01));
  ok(dn.length === 3 && dn.every((b) => near(b.topB - b.top, -300, 0.01)), 'three beams, all slope down by 300', dn.length);
  await setField('[data-beam-rise]', '0 mm');
  console.log('== a curved beam has no field');
  await page.selectOption('[data-beam-shape]', 'arc'); await page.waitForTimeout(200);
  ok(!(await page.isVisible('[data-beam-rise]')), 'the Beam tool hides Far end higher by for Arc');
  await planClick(0, 6000); await planClick(6000, 6000); await planClick(3000, 7000); await settled();
  B = await beams();
  const curved = B.find((b) => b.bulge);
  ok(!!curved && curved.endRise === 0, 'a curved beam is level');
  await select([curved.id]); await page.waitForTimeout(300);
  ok((await page.$('[data-mp-beamrise]')) === null, 'Properties of a curved beam has no Far end higher by');
  await page.selectOption('[data-beam-shape]', 'line').catch(() => {});
  console.log('== column and cut-backs');
  const sloped = (await beams()).find((b) => near(b.endRise, -300, 0.01) && near(b.a[1], 2000, 1));
  const err0 = problems.length;
  await page.evaluate(async (g) => {
    const api = window.bimcraftStructure.api;
    const C = await import('/assets/apps/bimcraft/dev/model-columns.js'), MB = await import('/assets/apps/bimcraft/dev/model-beams.js');
    const lvl = api.S.data.levels.find((l) => l.id === api.S.level);
    api.commit(MB.setBeamCuts({ cut: true, gap: 0 }), { label: 'cuts', verb: 'changed' });
    api.commit(C.placeColumns({ storey: lvl.guid, points: [[2000, 2000]], width: 300, depth: 300 }), { label: 'column', verb: 'added' });
  }, sloped.guid);
  await settled();
  const after = (await beams()).find((b) => b.guid === sloped.guid);
  ok(after && after.pieces.length === 1 && near(after.netLen, after.trueLen, 0.5) && near(after.endRise, -300, 0.01), 'a sloped beam crossing a column is not cut back (one piece, whole length)', after && after.pieces);
  const flat = (await beams()).find((b) => !b.endRise && !b.bulge);
  ok(!!flat, 'level beam still there');
  ok(problems.length === err0, 'nothing threw with cut-backs on', problems.slice(err0));
  console.log('== copy to levels and create similar');
  const r = await page.evaluate(async (g) => {
    const api = window.bimcraftStructure.api;
    const CT = await import('/assets/apps/bimcraft/dev/copy-to-levels.js');
    const lv2 = api.S.data.levels[1];
    try { api.commit(CT.copyToLevels({ beams: [g], levels: [lv2.guid] }), { label: 'copy', verb: 'copied' }); } catch (e) { return 'err ' + e.message; }
    return 'ok';
  }, sloped.guid);
  await settled();
  const all = await page.evaluate(() => { const R = window.bimcraftStructure; const w = R.api; return 0; });
  const cnt = await page.evaluate(async () => {
    const api = window.bimcraftStructure.api, MB = await import('/assets/apps/bimcraft/dev/model-beams.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = api.ed(); return MB.readBeams(new ModelWriter(ed.W, ed.api, ed.mid)).filter((b) => b.endRise === -300).length;
  });
  ok(r === 'ok' && cnt === 4, 'Copy to levels keeps the rise (4 beams sloped by -300 after the copy: 3 drawn + 1)', [r, cnt]);
  const sim = await page.evaluate(async (g) => {
    const CS = await import('/assets/apps/bimcraft/dev/create-similar.js');
    const e = window.bimcraftStructure.api && window.bimcraftStructure.state.beams.find((b) => b.guid === g);
    return CS.similarFor({ ...e, kind: 'beam' }).settings.endRise;
  }, sloped.guid);
  ok(sim === -300, 'Create similar takes the rise', sim);
  console.log('== save and open again');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftStructure.api.ed().save()));
  const fileOut = path.join(OUT, 'sloped.ifc'); fs.writeFileSync(fileOut, Buffer.from(bytes));
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror2: ' + e.message));
  await p2.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await p2.setInputFiles('[data-file]', fileOut);
  await p2.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await p2.click('[data-model-toggle]'); await p2.waitForSelector('[data-plan-wrap]:not([hidden])'); await p2.waitForTimeout(2500);
  const re = await p2.evaluate(() => window.bimcraftStructure.state.beams.map((b) => b.endRise));
  ok(re.filter((x) => Math.abs(x + 300) < 0.01).length === 4, 'the saved file opened again: the beams still slope', re);
  await p2.close();
  // section along the sloped beam: the section's cut body
  await page.bringToFront();
  await tool('section'); await planClick(1000, -1500); await planClick(1000, 5000); await settled(); await page.waitForTimeout(800);
  const secs = await page.evaluate(() => window.bimcraftRes.api.ask('sheetInput').sections.map((s) => ({ cuts: (s.view.cuts || []).length })));
  ok(secs.length >= 1 && secs.some((x) => x.cuts > 0), 'a section plane across the beams shows cuts', secs);
  await page.screenshot({ path: path.join(OUT, '02-end.png') });
} catch (e) { fail++; console.log('  FAIL exception: ' + (e.stack || e)); await page.screenshot({ path: path.join(OUT, '99-error.png') }).catch(() => {}); }
const real = problems.filter((p) => !/favicon|Failed to load resource|WebGL|GPU|struct\.err\.beam\.slope/i.test(p));   // the one refusal is logged on purpose
ok(!real.length, 'no console errors', real.slice(0, 5));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
