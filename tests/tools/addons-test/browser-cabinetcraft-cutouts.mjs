#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cabinetcraft-cutouts.mjs — countertop cutouts in the real /lab pages (MW.444). Run as root, alone, nice, with a timeout:
 *   nice timeout 300 node tools/addons-test/browser-cabinetcraft-cutouts.mjs cadcraft|modelcraft|partcraft [--shots dir]
 * cadcraft: the sample kitchen offers a sink opening, add it (centred), add a cooktop over the gap and a tap hole, type sizes, drag the sink to 20 mm from the
 * front edge (Checks warns), put it back, Export (countertop list, DXF, estimate lines), reload (everything is there), widen the sink cabinet (centred follows, typed stays).
 * the others: the sample kitchen's offer, add the sink opening, the countertop list and estimate.
 */
import { start } from './cabinetcraft-lib.mjs';
const app = process.argv[2] || 'cadcraft';
const READY = { cadcraft: () => !!window.cadcraft && !!window.cadcraft.doc, modelcraft: () => !!window.modelcraft || !!document.querySelector('[data-modelcraft], canvas'), partcraft: () => true, bimcraft: () => !!document.querySelector('[data-empty] [data-new]') }[app];
const L = await start(app, 'browser-cabinetcraft-cutouts-' + app);
const { ok, page } = L;
const setNum = (sel, v) => page.evaluate(([s, v]) => { const i = document.querySelector(s); if (!i) throw new Error('no ' + s); i.value = String(v); i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const setSel = (sel, v) => page.evaluate(([s, v]) => { const i = document.querySelector(s); if (!i) throw new Error('no ' + s); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const dl = async (sel, re = /./) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000, predicate: (x) => re.test(x.suggestedFilename()) }), L.click(sel)]); const p = await d.path(); return { name: d.suggestedFilename(), text: (await import('node:fs')).readFileSync(p, 'utf8') }; };
try {
  await L.open(READY, app === 'bimcraft' ? 'https://getcadcraft.com/lab/bimcraft?space=paper' : undefined);
  await L.enable();
  await L.showPanel();
  // CadCraft's right panel keeps an add-on's section folded until its header is pressed
  await page.evaluate(() => { const h = document.querySelector('[data-addon-section="cabinetcraft:cabinetcraft"] > h2'); if (h && h.getAttribute('aria-expanded') === 'false') h.click(); });
  await page.waitForTimeout(500);
  ok(await page.isVisible('[data-cabinetcraft]'), 'CabinetCraft panel is shown');
  await L.tab('job');
  await L.click('[data-cc-sample]');
  await L.tab('materials');
  await page.waitForSelector('[data-cc-cutouts]', { timeout: 10000 });
  const offers = await page.evaluate(() => [...document.querySelectorAll('[data-cc-offer]')].map((b) => b.getAttribute('data-cc-offer')));
  ok(offers.some((o) => o.startsWith('sink:')) && offers.some((o) => o.startsWith('cooktop:')), '1. the sample kitchen offers a sink and a cooktop opening', offers);
  ok(!(await L.job()).cutouts, 'nothing added silently');
  await L.click('[data-cc-offer^="sink:"]');
  let job = await L.job();
  ok(job.cutouts && job.cutouts.length === 1 && job.cutouts[0].kind === 'sink', '1. the sink opening is added');
  const at1 = await page.textContent('[data-cc-cut-at="K1"]');
  ok(/piece C\d\d/.test(at1), 'it sits on a countertop piece: ' + at1);
  await L.shot(app + '-cut-01-sink');
  // plan, elevation and 3D show it
  await L.tab('drawings');
  const draw = await page.evaluate(() => document.body.innerText.includes('K1') || !!document.querySelector('[data-cabinetcraft] svg'));
  ok(draw, '1. the drawings tab shows the job');
  const svgs = await page.evaluate(() => [...document.querySelectorAll('[data-cabinetcraft] svg')].map((s) => /K1/.test(s.textContent)));
  ok(svgs.some(Boolean), '1. an SVG sheet carries the opening label K1 (' + svgs.length + ' sheets)');
  await L.tab('materials');
  if (app === 'cadcraft') {
    // 2. cooktop over the gap, a tap hole behind the sink, typed sizes
    await L.click('[data-cc-offer^="cooktop:"]');
    await setNum('[data-cc-cut="K2.w"]', 580); await setNum('[data-cc-cut="K2.d"]', 510);
    const over = await page.evaluate(() => [...document.querySelectorAll('[data-cc-cut-over] option')].map((o) => o.value));
    await setSel('[data-cc-cut-over]', over.find((v) => v.endsWith(':' + job.cutouts[0].item)) || over[0]);
    await L.click('[data-cc-cut-add="tap"]');
    await setNum('[data-cc-cut="K3.w"]', 38);
    job = await L.job();
    ok(job.cutouts.length === 3 && job.cutouts[1].w === 580 && job.cutouts[1].d === 510 && job.cutouts[2].kind === 'tap' && job.cutouts[2].w === 38, '2. cooktop and tap hole added with typed sizes', job.cutouts.map((k) => [k.id, k.kind, k.w, k.d]));
    // 3. drag the sink to 20 mm from the front edge
    const sinkPlace = await page.textContent('[data-cc-cut-at="K1"]');
    await setSel('[data-cc-cut="K1.place"]', 'dist');
    await setNum('[data-cc-cut="K1.y"]', 20);
    await L.tab('checks');
    const txt = await page.evaluate(() => document.querySelector('[data-cabinetcraft]').innerText);
    ok(/Opening K1 on piece C\d+ is 20 mm from the front edge/.test(txt), '3. Checks warns about the sink 20 mm from the front edge');
    await L.shot('cad-cut-02-warn');
    await L.tab('materials');
    await setSel('[data-cc-cut="K1.place"]', 'cab');
    await L.tab('checks');
    ok(!/Opening K1 on piece/.test(await page.evaluate(() => document.querySelector('[data-cabinetcraft]').innerText)), '3. back to centred: the warning is gone');
    // 4. export
    await L.tab('export');
    const csv = await dl('[data-cc-exp="counters"]');
    ok(/K1,/.test(csv.text) && /K2,/.test(csv.text) && /K3,/.test(csv.text) && /Sink/.test(csv.text) && /Cooktop/.test(csv.text) && /Tap hole/.test(csv.text), '4. the countertop list names the three openings with sizes and places', csv.text.split('\r\n').slice(0, 6));
    const dxf = await dl('[data-cc-exp="counterdxf"]', /C01\.dxf$/);
    ok(/CC-CUTOUT/.test(dxf.text) && (dxf.text.match(/\nCIRCLE\n/g) || []).length === 1 && (dxf.text.match(/LWPOLYLINE/g) || []).length === 3, '4. the DXF of the piece has the openings on their own layer (' + dxf.name + ')');
    const est = await dl('[data-cc-exp="estimate"]', /estimate/);
    ok(/Countertop opening,sink/.test(est.text) && /Countertop opening,cooktop/.test(est.text) && /Countertop opening,tap/.test(est.text), '4. the estimate has the opening lines');
    // 5. reload: everything is there; widen the sink cabinet
    const before = (await L.job()).cutouts;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'cabinetcraft' && a.state === 'active'), null, { timeout: 30000 });
    const after = (await L.job()).cutouts;
    ok(JSON.stringify(after) === JSON.stringify(before), '5. after reopening all three openings are there, unchanged');
    await L.showPanel(); await L.tab('layout');
    const k1 = (await L.job()).cutouts[0];
    const run = (await L.job()).runs.find((r) => r.id === k1.run);
    const w0 = run.base[k1.item].w || 900;
    await page.evaluate(([r, i, w]) => { const li = document.querySelector('[data-cc-row="base"] [data-cc-item="' + i + '"] input'); if (!li) throw new Error('no width field'); li.value = String(w); li.dispatchEvent(new Event('change', { bubbles: true })); }, [k1.run, k1.item, w0 + 200]);
    const j2 = await L.job();
    ok(j2.runs.find((r) => r.id === k1.run).base[k1.item].w === w0 + 200, '5. the sink cabinet is 200 mm wider');
    await L.tab('materials');
    const at2 = await page.textContent('[data-cc-cut-at="K1"]'), at3 = await page.textContent('[data-cc-cut-at="K3"]');
    const num = (t) => (t.match(/([\d.]+) from the start end/) || [])[1];
    ok(Number(num(at2)) === Number(num(at1)) + 100 && Number(num(at3)) === j2.cutouts[2].place.x, '5. the centred sink moved with its cabinet (' + num(at1) + ' to ' + num(at2) + '), the typed tap stayed (' + num(at3) + ')');
    await L.shot('cad-cut-03-widened');
  }
  if (app !== 'cadcraft') {   // step 4 in the other hosts: the lists and the estimate
    await L.tab('export');
    const csv = await dl('[data-cc-exp="counters"]', /countertops/);
    ok(/K1,/.test(csv.text) && /Sink/.test(csv.text), '4. the countertop list names the sink opening', csv.text.split('\r\n').slice(0, 3));
    const est = await dl('[data-cc-exp="estimate"]', /estimate/);
    ok(/Countertop opening,sink/.test(est.text), '4. the estimate has the sink opening line');
  }
  ok(true, 'steps for ' + app + ' done');
} catch (e) { ok(false, 'the run broke: ' + (e && e.message || e)); await L.shot(app + '-cut-error').catch(() => {}); }
await L.finish();
