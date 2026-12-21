#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mepfit.mjs — suggestions #1988, #1989 and #1992 in the real /lab/bimcraft page (the dev build). Opens tmp/mepfit/mepfit.ifc
 * (made by `node bin/test-bimcraft.mjs --mepfit --write`) and checks:
 *   #1988  the Clash check over every MEP part finds nothing, with "Leave out parts joined at a port" ticked and unticked (the riser's
 *          elbows and the corner reducer no longer run into their straights); the box is on the form, ticked by default;
 *   #1989  a 300 mm branch whose end lies 300 mm under the trunk made no tee; a second branch 200 mm from the first tee, drawn through
 *          the MEP panel's own commit, is refused with "Leg 1 … 2 tees …" in the status bar and the plan marks the leg and both tees;
 *   #1992  the Calculations tab: Ducts on system "return" starts at the air handler by itself ("Started from port return …"), reaches
 *          both grilles, shows no raw keys; Pipes offers the curve choice (Hunter 1940 curve 1 by default), and a typed table is used.
 * No console errors. Shots in tmp/shots/mepfit.
 *   node tools/bimcraft-test/browser-mepfit.mjs        (run as root; uses tools/addons-test/admin.php for the test admin)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/mepfit');
const FILE = path.join(ROOT, 'tmp/mepfit/mepfit.ifc');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + String(extra).slice(0, 400) : '')); } };
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
if (!fs.existsSync(FILE)) { console.log('  FAIL ' + path.relative(ROOT, FILE) + ' is missing: run node bin/test-bimcraft.mjs --mepfit --write'); process.exit(1); }
const browser = await launch({ webgl: true });
const problems = [];
const t0 = Date.now();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 90000 });
  await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', FILE);
  await waitStatus(/^Opened /);
  await page.waitForTimeout(1500);

  // ---------------------------------------------------------------------------------------------- #1988 the clash check
  await page.evaluate(() => { const d = document.querySelector('[data-clash-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForSelector('[data-clash-joined]', { timeout: 15000 }).catch(() => {});
  ok(await page.locator('[data-clash-joined]').count() === 1 && await page.locator('[data-clash-joined]').isChecked(), '#1988 the Clash check has "Leave out parts joined at a port", ticked');
  const mepClass = await page.$$eval('[data-clash-a] option', (o) => o.map((x) => x.value));
  const runClash = async (a, b, joined) => {
    await page.evaluate(([a2, b2, j]) => window.bimcraftClash.set(a2, b2, 0.001, j), [a, b, joined]);
    await page.evaluate(() => window.bimcraftClash.run());
    await page.waitForFunction(() => /clash|Found|No clash/i.test(document.querySelector('[data-clash-msg]')?.textContent || ''), null, { timeout: 120000 });
    return page.evaluate(() => ({ n: window.bimcraftClash.results()?.length ?? -1, msg: document.querySelector('[data-clash-msg]')?.textContent || '' }));
  };
  for (const [a, b] of [['cls:IfcDuctSegment', 'cls:IfcDuctFitting'], ['cls:IfcPipeSegment', 'cls:IfcPipeFitting']]) {
    if (!mepClass.includes(a) || !mepClass.includes(b)) { ok(false, '#1988 sets ' + a + ' / ' + b + ' offered', mepClass.join(' ')); continue; }
    const off = await runClash(a, b, false), on = await runClash(a, b, true);
    ok(off.n === 0 && on.n === 0, '#1988 ' + a.slice(7) + ' against ' + b.slice(7) + ': no clash, joined pairs checked too (' + off.msg + ') and left out (' + on.msg + ')', JSON.stringify([off, on]));
  }
  await page.screenshot({ path: path.join(SHOTS, 'clash.png') });

  // ---------------------------------------------------------------------------------------------- #1989 tees and the short leg
  const lay = await page.evaluate(async () => {
    const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/mep-model\.js/.test(n)) || '/assets/apps/bimcraft/dev/mep-model.js';
    const M = await import(url);
    const ed = window.bimcraftLive.editor, W = await import(url.replace('mep-model.js', 'model-write.js'));
    const w = new W.ModelWriter(ed.W, ed.api, ed.mid);
    const runs = M.readRuns(w);
    const trunk = runs.find((r) => r.kind === 'duct' && r.w === 600 && r.h === 300);
    const kinds = trunk ? trunk.parts.map((id) => ed.api.GetLine(ed.mid, id, false)?.PredefinedType?.value) : [];
    return { url, n: runs.length, trunk: trunk?.guid, storey: trunk ? ed.api.GetLine(ed.mid, trunk.storey, false)?.GlobalId?.value : null, kinds };
  });
  ok(lay.trunk && lay.kinds.filter((k) => k === 'JUNCTION').length === 1, '#1989 the trunk has one tee (the branch on its line); the run starting 300 mm under it made none: ' + lay.kinds.join(','), JSON.stringify(lay));
  const before = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  await page.evaluate(async ([url, storey]) => {
    const M = await import(url);
    window.bimcraftMep.commit(M.placeRun({ storey, kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[3200, 10000, 3000], [3200, 12000, 3000]] }), { label: 'Duct run', verb: 'Drew' });
  }, [lay.url, lay.storey]);
  await page.waitForTimeout(1500);
  const said = await page.textContent('[data-status]');
  const st = await page.evaluate(() => { const s = window.bimcraftMep.state.short; return s ? { leg: s.leg, fits: s.fits.map((f) => f.kind), have: s.have, need: s.need } : null; });
  ok(/Leg 1 of this run is too short/.test(said) && /2 tees/.test(said) && /marked in red/.test(said), '#1989 a branch 200 mm from the first tee is refused, the status names the leg and the tees: "' + said.trim() + '"');
  ok(st && st.leg === 0 && st.fits.join() === 'tee,tee' && await page.evaluate(() => window.bimcraftLive.editor.changes.length) === before, '#1989 nothing was written; the panel keeps the leg and both tees to mark', JSON.stringify(st));
  // the plan: frame the trunk and look for the red marks in the drawn scene
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.view?.scene, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const marked = await page.evaluate(() => { const sc = window.bimcraftPlan?.view?.scene; const s = sc?.symbols?.find((x) => x.key === -1989); return s ? { color: s.color, lines: s.lines.length } : null; });
  ok(marked && marked.color === '--layer-red' && marked.lines === 1 + 2 * 4, '#1989 the plan draws the red marks: the leg and a square round each tee', JSON.stringify(marked));
  await page.screenshot({ path: path.join(SHOTS, 'short-leg.png') });

  // ---------------------------------------------------------------------------------------------- #1992 the Calculations tab
  const hasCalc = await page.evaluate(() => !!window.bimcraftMepCalc);
  ok(hasCalc, '#1992 the Calculations tab is mounted');
  if (hasCalc) {
    await page.evaluate(() => { window.bimcraftMepCalc.show('ducts'); window.bimcraftMepCalc.state.ducts.system = 'return'; window.bimcraftMepCalc.redraw(); });
    await page.evaluate(() => document.querySelector('[data-mepc-check="ducts"]').click());
    await page.waitForTimeout(800);
    const d = await page.evaluate(() => { const pane = document.querySelector('[data-mepc-check]')?.closest('.mepc'); return { text: pane?.textContent || '', notes: [...document.querySelectorAll('[data-mepc-notes] li')].map((li) => li.textContent), rows: document.querySelectorAll('[data-mepc-table="ducts"] tbody tr').length, terms: window.bimcraftMepCalc.state.last?.res?.terminals?.map((t) => t.reached) }; });
    ok(d.rows >= 2 && d.notes.some((n) => /^Started from port return of equipment/.test(n)) && d.terms?.length === 2 && d.terms.every(Boolean), '#1992 ducts on "return": the air handler found by itself, both grilles reached, ' + d.rows + ' pieces; notes: ' + d.notes.join(' | '), JSON.stringify(d).slice(0, 400));
    ok(!/calc\.\w+|net\.unreached|mepc\.\w+/.test(d.text), '#1992 no raw language keys in the pane', d.text.slice(0, 300));
    await page.evaluate(() => { window.bimcraftMepCalc.show('pipes'); });
    const pick = await page.evaluate(() => { const s = document.querySelector('[data-mepc-field="pipes.curve"]'); return s ? { v: s.value, opts: [...s.options].map((o) => o.textContent), note: document.querySelector('[data-mepc-curve-note]')?.textContent } : null; });
    ok(pick && pick.v === 'hunter-1940-valves' && pick.opts.length === 3 && /BMS65/.test(pick.note || ''), '#1992 pipes: the demand curve choice (' + (pick?.opts || []).join(' / ') + '), Hunter 1940 curve 1 by default, its source named', JSON.stringify(pick));
    await page.evaluate(() => { const S = window.bimcraftMepCalc.state; S.pipes.curve = 'typed'; S.pipes.table = 'fixture units, gpm\n1, 3\n10, 15\n100, 45\n1000, 210'; S.pipes.system = 'cw'; window.bimcraftMepCalc.redraw(); document.querySelector('[data-mepc-check="pipes"]').click(); });
    await page.waitForTimeout(800);
    const p = await page.evaluate(() => ({ used: document.querySelector('[data-mepc-curve-used]')?.textContent || '', said: document.querySelector('[data-mepc-say]')?.textContent || '', table: !!document.querySelector('[data-mepc-table="pipes"]') }));
    ok(p.table && /Demand curve used: The table of your code/.test(p.used), '#1992 a typed table is used for the check: "' + p.used + '"', JSON.stringify(p));
    await page.screenshot({ path: path.join(SHOTS, 'calc-pipes.png') });
  }
  // ---------------------------------------------------------------------------------------------- MW.1052 taps on a duct's top and bottom face
  {
    const U = lay.url, storey = lay.storey;
    const sched = () => page.evaluate(async (url) => {
      const M = await import(url), ed = window.bimcraftLive.editor, W = await import(url.replace('mep-model.js', 'model-write.js'));
      return M.runSchedules(new W.ModelWriter(ed.W, ed.api, ed.mid)).fittings.filter((f) => f.kind === 'duct').map((f) => f.what + ' ' + f.n + ' ' + f.size).sort();
    }, U);
    const draw = async (run) => { await page.evaluate(async ([url, st, r]) => { const M = await import(url); window.bimcraftMep.commit(M.placeRun({ storey: st, ...r }), { label: 'Duct run', verb: 'Drew' }); }, [U, storey, run]); await page.waitForTimeout(1200); };
    const base = await sched();
    const rd = (pts, w = 200) => ({ kind: 'duct', system: 'supply', shape: 'round', w, points: pts });
    await draw({ kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[0, 16000, 3000], [6000, 16000, 3000]] });
    await draw(rd([[2000, 17000, 1000], [2000, 16000, 1000], [2000, 16000, 2850]]));   // from beside, over to under the duct, then up to it
    const s1 = (await sched()).filter((x) => !base.includes(x));
    ok(s1.some((x) => /^tap\.bottom 1 /.test(x)) && !s1.some((x) => /^tee /.test(x)), 'MW.1052 a branch up to the underside is listed as a bottom tap, not a tee: ' + s1.join(' | '), s1.join(' | '));
    await draw(rd([[4000, 16000, 5000], [4000, 16000, 3150]]));
    await draw(rd([[3000, 18000, 3000], [3000, 16000, 3000]]));
    const s2 = (await sched()).filter((x) => !base.includes(x)).join(' | ');
    ok(/tap\.bottom 1/.test(s2) && /tap\.top 1/.test(s2) && /tee 1/.test(s2), 'MW.1052 the schedule keeps Tap bottom, Tap top and the side Tee apart: ' + s2, s2);
    const words = await page.evaluate(() => { const T = window.bimcraftLive?.t; return T ? [T('mep.fit.tap.bottom'), T('mep.fit.tap.top')] : null; });
    // the plan: the tap's outline and mark
    if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
    await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.view?.scene, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const shapes = await page.evaluate(() => (window.bimcraftPlan?.view?.scene?.symbols || []).filter((x) => x.lines && x.lines.some((l) => Math.abs(l[1] - 16000) < 400 && Math.abs(l[0] - 2000) < 400) && x.thin && x.thin.length >= 2).map((x) => [x.lines.length, x.thin.length]));
    ok(shapes.length >= 1, 'MW.1052 the plan draws the branch outline with a thin mark at the bottom tap', JSON.stringify(shapes));
    await page.screenshot({ path: path.join(SHOTS, 'taps-plan.png') });
    // undo / redo (the last step is the side branch, the one before it the top tap)
    const act = async (name) => { await page.evaluate((n) => document.querySelector('[data-act="' + n + '"]').click(), name); await page.waitForTimeout(1500); };
    await act('undo'); await act('undo');
    const u1 = (await sched()).filter((x) => !base.includes(x)).join(' | ');
    ok(!/tap\.top/.test(u1) && /tap\.bottom/.test(u1) && !/tee /.test(u1), 'MW.1052 Undo twice removes the side branch and the top tap: ' + u1, u1);
    await act('redo'); await act('redo');
    const r1 = (await sched()).filter((x) => !base.includes(x)).join(' | ');
    ok(r1 === s2, 'MW.1052 Redo brings them back: ' + r1, r1);
    // save as IFC and open again
    const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
    const tmp = path.join(ROOT, 'tmp/mepfit/taps-saved.ifc'); fs.writeFileSync(tmp, Buffer.from(bytes));
    await page.reload({ waitUntil: 'load' });
    await page.setInputFiles('[data-file]', tmp);
    await waitStatus(/^Opened /);
    await page.waitForTimeout(1500);
    const s3 = (await sched()).filter((x) => !base.includes(x)).join(' | ');
    ok(s3 === s2, 'MW.1052 saved as IFC and opened again: the schedule reads the same: ' + s3, s2 + ' // ' + s3);
  }
  ok(!problems.length, 'no console errors', problems.join(' | '));
} finally { await browser.close(); }
console.log((fail ? 'FAILED ' : 'passed ') + pass + ' / ' + (pass + fail) + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
