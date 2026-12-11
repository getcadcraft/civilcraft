#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-param-sweep.mjs — 0.14 MW.263 (parameter sweep) in PartCraft at /lab, headless Chromium. By default with the mesh kernel:
 * five steps of a thickness, fifteen with two parameters sorted by mass, Compare, Apply and Undo, Save as configuration, Stop and
 * Save CSV, the settings kept with the part. With --exact (the developer's exact kernel): a range in which a fillet fails.
 *   node tools/partcraft-test/browser-param-sweep.mjs [--exact] [--state <file>] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { holedPlate } from './param-sweep-fixture.mjs';

const EXACT = process.argv.includes('--exact');
const h = await startHarness({ ...cliArgs(), exact: EXACT });
const { page, ok } = h;
const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
const open = (text) => page.evaluate(async (txt) => { await window.partcraft.openText(txt, 'plate.partcraft.json'); await window.partcraft.built(); }, text);
const openDialog = async () => { await page.click('#pc-tab-params'); await page.click('[data-sweep-open]'); await page.waitForSelector('dialog[data-psweep][open]'); };
const fill = async (n, name, start, end, steps) => {
  await page.selectOption(`[data-psw-param="${n}"]`, name);
  await page.fill(`[data-psw-start="${n}"]`, String(start));
  await page.fill(`[data-psw-end="${n}"]`, String(end));
  await page.fill(`[data-psw-steps="${n}"]`, String(steps));
};
const finished = () => page.waitForFunction(() => /Built \d+ of|Stopped\./.test(document.querySelector('[data-psw-progress]')?.textContent || ''), null, { timeout: 90000 });
const rows = () => page.$$eval('[data-psw-table] tbody tr', (trs) => trs.map((tr) => ({
  i: Number(tr.dataset.pswRow),
  values: Object.fromEntries([...tr.querySelectorAll('[data-psw-value]')].map((td) => [td.dataset.pswValue, Number(td.textContent)])),
  volume: Number(tr.querySelector('[data-psw-col="volume"]')?.textContent), mass: Number(tr.querySelector('[data-psw-col="mass"]')?.textContent),
  massTint: tr.querySelector('[data-psw-col="mass"]')?.className || '', pic: !!tr.querySelector('img') && tr.querySelector('img').naturalWidth > 0,
  why: tr.querySelector('[data-psw-why]')?.textContent || '',
})));
const params = () => page.evaluate(() => JSON.stringify(window.partcraft.part.params.vars.map((v) => [v.name, v.expr])));
const close = async () => { await page.click('[data-psw-close]'); await page.waitForSelector('dialog[data-psweep]', { state: 'detached' }); };

try {
  const { part } = await holedPlate();
  if (!EXACT) {
    console.log('\n== parameter sweep: five thicknesses');
    await open(P.toJSON(part));
    const before = await params();
    await openDialog();
    await fill(0, 'thickness', 2, 10, 5);
    ok((await page.textContent('[data-psw-count]')).includes('5'), 'the number of variants is shown before Run: ' + await page.textContent('[data-psw-count]'));
    ok((await page.$$eval('[data-psw-param="0"] option', (o) => o.map((x) => x.value))).join() === 'thickness,holes', 'a formula parameter is not offered');
    await page.click('[data-psw-run]'); await finished();
    await page.waitForTimeout(300);
    let r = await rows();
    const d = r.slice(1).map((x, i) => x.volume - r[i].volume);
    ok(r.length === 5 && r.map((x) => x.values.thickness).join() === '2,4,6,8,10', 'five lines');
    ok(d.every((x) => x > 0 && Math.abs(x - d[0]) < 0.05), 'volume rises in equal steps: ' + r.map((x) => x.volume).join(', '));
    ok(r.every((x) => x.pic), 'a picture on each line, and it loads');
    ok((await params()) === before, 'the open part did not change');
    await h.shot('psweep-five');

    console.log('\n== parameter sweep: two parameters, sorted by mass');
    await fill(1, 'holes', 2, 6, 3);
    ok((await page.textContent('[data-psw-count]')).includes('15'), 'fifteen announced');
    await page.click('[data-psw-run]'); await finished();
    await page.click('[data-psw-sort="mass"]');
    r = await rows();
    ok(r.length === 15 && r.every((x, i) => !i || x.mass >= r[i - 1].mass), 'fifteen lines, sorted by mass');
    ok(r[0].values.thickness === 2 && r[0].values.holes === 6 && r[0].massTint.includes('is-min') && r[14].massTint.includes('is-max') && !r[7].massTint.includes('is-'), `the lightest is tinted: 2 thick, 6 holes, ${r[0].mass} g`);
    await h.shot('psweep-fifteen');

    console.log('\n== compare, apply, undo, save as configuration');
    ok(await page.isDisabled('[data-psw-compare-open]') && await page.isDisabled('[data-psw-apply]'), 'Compare and Apply wait for ticks');
    await page.check(`[data-psw-pick="${r[0].i}"]`); await page.check(`[data-psw-pick="${r[14].i}"]`);
    await page.click('[data-psw-compare-open]');
    await page.waitForTimeout(300);
    const pics = await page.$$eval('[data-psw-compare] img', (im) => im.map((x) => ({ w: x.naturalWidth, box: decodeURIComponent(x.src).match(/viewBox="([^"]+)"/)[1].split(' ').slice(2).join(' ') })));
    ok(pics.length === 2 && pics.every((p) => p.w > 0) && pics[0].box === pics[1].box, 'two pictures side by side at one scale');
    await h.shot('psweep-compare');
    await page.uncheck(`[data-psw-pick="${r[0].i}"]`);
    await page.click('[data-psw-apply]');
    const applied = await params();
    ok(applied.includes('["thickness","10"]') && applied.includes('["holes","2"]'), 'Apply: the part takes the values ' + applied);
    ok(/Applied/.test(await page.textContent('[data-psw-progress]')), 'and says so');
    await close();
    await h.built();
    ok(Math.abs(await page.evaluate(() => window.partcraft.regen.stats.volume) - r[14].volume) < 1, 'the model is rebuilt to that volume');
    await page.keyboard.press('Control+z');
    await h.built();
    ok((await params()) === before, 'one Undo brings the old values back');
    await openDialog();
    ok(await page.inputValue('[data-psw-start="1"]') === '2' && await page.inputValue('[data-psw-param="1"]') === 'holes' && !(await page.$('[data-psw-table]')), 'the settings are kept with the part; the results are not');
    await page.click('[data-psw-run]'); await finished();
    r = await rows();
    await page.check(`[data-psw-pick="${r[1].i}"]`);
    await page.click('[data-psw-config]');
    const cfg = await page.evaluate(() => window.partcraft.part.configs?.rows);
    ok(cfg?.length === 1 && cfg[0].name === 'thickness 2, holes 4' && cfg[0].values.thickness === 2 && cfg[0].values.holes === 4, 'Save as configuration adds it: ' + JSON.stringify(cfg));
    await close();
    ok(!!(await page.$('[data-configs] [data-config="thickness 2, holes 4"]')), 'it is listed under Configurations');

    console.log('\n== stop a long sweep, save CSV');
    await openDialog();
    await fill(0, 'thickness', 1, 40, 40); await fill(1, 'holes', 1, 6, 6);
    ok(/200 of 240/.test(await page.textContent('[data-psw-count]')), 'over the limit is said before Run: ' + await page.textContent('[data-psw-count]'));
    await page.click('[data-psw-run]');
    await page.waitForSelector('[data-psw-row="3"]', { timeout: 60000 });
    await page.click('[data-psw-stop]');
    await finished();
    const n = (await rows()).length;
    ok(n >= 4 && n < 200 && /Stopped/.test(await page.textContent('[data-psw-progress]')), `Stop keeps the ${n} finished lines`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-psw-csv]')]);
    const file = path.join(h.OUT, 'psweep.csv'); await dl.saveAs(file);
    const csv = fs.readFileSync(file, 'utf8').trim().split('\r\n');
    ok(/sweep\.csv$/.test(dl.suggestedFilename()) && csv.length === n + 1 && /thickness,holes,built,volume_mm3/.test(csv[0]), `CSV has the ${n} lines: ${csv[0]}`);
    await h.shot('psweep-stopped');
    await close();
  } else {
    console.log('\n== parameter sweep: a range in which a fillet fails (exact kernel)');
    await open(P.toJSON(part));
    const edges = await page.evaluate(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - e.b[1]) > 1 && Math.abs(e.a[0] - e.b[0]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6)
      .map((e) => ({ faces: e.faces, at: [0, 1, 2].map((k) => (e.a[k] + e.b[k]) / 2) })));
    ok(edges.length === 4, 'the four upright edges of the plate: ' + edges.length);
    const f = P.addFeature(part, 'fillet', { edges, r: 3 });
    part.params.vars.push({ name: 'corner', expr: '3' });
    part.params.links.push({ target: `${f.id}.r`, expr: 'corner' });
    await open(P.toJSON(part));
    const status = await page.evaluate((id) => { const res = window.partcraft.regen.results; return (typeof res.get === 'function' ? res.get(id) : res[id])?.status; }, f.id);
    ok(status === 'ok', 'the plate with rounded corners builds');
    await openDialog();
    await fill(0, 'corner', 4, 40, 4);
    await page.click('[data-psw-run]'); await finished();
    await page.waitForTimeout(300);
    const r = await rows();
    for (const x of r) console.log('       corner ' + x.values.corner + ': ' + (x.why || `${x.volume} mm³, ${x.mass} g`));
    ok(r.length === 4 && r[3].why.includes(f.name) && r.slice(0, 2).every((x) => !x.why && x.volume > 0 && x.pic), 'the failing line names the fillet; the others are fine');
    await h.shot('psweep-fillet');
    await close();
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.finish(); }
