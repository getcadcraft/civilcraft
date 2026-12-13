/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curtain-roof.mjs: MW.494 on the real /lab page, headless. A house with a gable roof and a curtain system across the ridge
 * (made by `node bin/test-bimcraft.mjs --curtroof` with CURTROOF_FIXTURE): Attach top in Properties, the cut 3D and plan pieces,
 * the Curtain systems schedule, a steeper roof (cut again), Detach top, Undo, Save and reopen.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-curtain-roof.mjs [--shots <dir>]        run as root
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openLab, REPO } from './bk-page.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-curtroof-'));
const FIXTURE = path.join(TMP, 'curtain-roof.ifc');
execFileSync('node', [path.join(REPO, 'bin/test-bimcraft.mjs'), '--curtroof'], { env: { ...process.env, CURTROOF_FIXTURE: FIXTURE }, stdio: 'pipe', timeout: 200000 });
if (!fs.existsSync(FIXTURE)) { console.error('no fixture made'); process.exit(1); }
const L = await openLab({ tag: 'bimcurtroof', units: 'mm', viewport: { width: 1600, height: 1100 } });
const { page, ok } = L;
const sys = () => page.evaluate(() => { const R = window.bimcraftCurtain.state; R.read?.(); const c = (window.bimcraftCurtain.api.list() || [])[0]; return c ? { guid: c.guid, id: c.id, attach: c.attachTop, panes: c.totals.panels, net: c.totals.net, mullions: c.totals.mullions, mlen: c.totals.mullionLength, heads: c.cut?.heads ?? null, top: c.cut?.top ?? null, plates: c.plates.length, members: c.members.length } : null; });
const reread = async () => { await page.evaluate(() => window.bimcraftCurtain.api.read?.()); return sys(); };
const pick = async () => { await page.evaluate(() => { const c = window.bimcraftCurtain.api.list()[0], kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick([kb + c.id]); }); await page.waitForTimeout(600); };
const roofGuid = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs[0].guid);
const attachSel = async (value) => { await pick(); await page.waitForSelector('[data-mp-cwattach]', { timeout: 20000 }); await page.evaluate((v) => { const s = document.querySelector('[data-mp-cwattach]'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, value); await page.waitForTimeout(800); await L.settled(); };
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(500); await L.settled(); };
// CURTROOF_HEAD=files: serve these dev files as committed (git HEAD) while another builder's uncommitted edit of them stops the lab app from starting
if (process.env.CURTROOF_HEAD) {
  for (const f of process.env.CURTROOF_HEAD.split(',')) {
    const body = execFileSync('git', ['show', 'HEAD:public_html/assets/apps/bimcraft/dev/' + f], { cwd: REPO, maxBuffer: 1 << 26 });
    await L.ctx.route(new RegExp('/assets/apps/bimcraft/dev/' + f.replace('.', '\\.') + '(\\?|$)'), (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body }));
  }
  await page.reload({ waitUntil: 'load' });
}
try {
  await page.setInputFiles('[data-file]', FIXTURE);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftCurtain?.api.list().length === 1, null, { timeout: 120000 });
  await L.settled();
  let s = await sys(), s2;
  const sq = { ...s };
  console.log('== 1. the square system, then Attach top');
  ok(s.attach === '' && s.panes === 3, 'the system is square: 3 panes, not attached', JSON.stringify(s));
  await L.shot('curtroof-01-square');
  const roof = await roofGuid();
  await pick();
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-mp-cwattach] option')].map((o) => o.textContent));
  ok(opts.length === 2 && /Roof/.test(opts[1]), 'Properties has the Attach top list with the roof', JSON.stringify(opts));
  await attachSel(roof);
  s = await reread();
  ok(s.attach === roof && s.heads >= 2, 'attached: the record names the roof, a head runs along each slope', JSON.stringify(s));
  ok(s.net < sq.net && s.plates === s.panes && s.members === s.mullions, 'glass less than square; the pieces made are the counts', JSON.stringify(s));
  ok(Math.abs(Math.max(...s.top.map((p) => p[1])) - 3750) < 5, 'the top peaks at the ridge (3750 mm)', JSON.stringify(s.top));
  await pick();
  const note = await page.evaluate(() => document.querySelector('[data-mp-cwcut]')?.textContent || '');
  ok(/cut to the roof/.test(note), 'Properties says the system is cut by the roof', note);
  await undo();
  s2 = await reread();
  ok(s2.attach === '' && Math.abs(s2.net - sq.net) < 1, 'one Undo takes the attach back: the square system', JSON.stringify(s2));
  await attachSel(roof);
  s = await reread();
  ok(s.attach === roof, 'attached again');
  await L.shot('curtroof-02-attached-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500); await L.shot('curtroof-03-attached-plan');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(500);
  console.log('== 5. the schedule counts the cut panes');
  const sch = await page.evaluate(() => { const x = window.bimcraftCurtain.api.schedule(); return x ? { rows: x.rows, nums: x.nums } : null; });
  ok(sch && sch.nums[0][2] === s.panes && Math.abs(sch.nums[0][4] - s.net) < 1, 'the Curtain systems schedule: panes and glass area from the cut pieces', JSON.stringify(sch && sch.rows[0]));
  console.log('== 2. a steeper roof: cut again');
  const before = JSON.stringify(s.top);
  await page.evaluate(async (g) => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'); window.bimcraftRes.api.commit(OPS.changeDerived([g], { pitch: 40 }), { label: 'Roof', verb: 'Changed' }); }, roof);
  await page.waitForTimeout(1200); await L.settled();
  s = await reread();
  ok(JSON.stringify(s.top) !== before && Math.max(...s.top.map((p) => p[1])) > 3750, 'pitch 40: the system is cut again', JSON.stringify(s.top));
  await L.shot('curtroof-04-steeper');
  await undo();
  s = await reread();
  ok(JSON.stringify(s.top) === before, 'Undo: the roof and the cut are back');
  console.log('== 6. save and reopen');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const saved = path.join(TMP, 'saved.ifc'); fs.writeFileSync(saved, Buffer.from(bytes));
  const keep = JSON.stringify(s.top), keepNet = s.net;
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', saved);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftCurtain?.api.list().length === 1, null, { timeout: 120000 });
  await L.settled();
  s = await reread();
  ok(s.attach === roof && JSON.stringify(s.top) === keep && Math.abs(s.net - keepNet) < 1, 'reopened: the same attach and the same cut', JSON.stringify(s));
  console.log('== 4. Detach top; one Undo');
  await attachSel('');
  s = await reread();
  ok(s.attach === '' && s.panes === sq.panes && Math.abs(s.net - sq.net) < 1 && s.mullions === sq.mullions, 'detached: the square system is back', JSON.stringify(s));
  await L.shot('curtroof-05-detached');
  await undo();
  s = await reread();
  ok(s.attach === roof && s.net < sq.net, 'one Undo takes the detach back');
} catch (e) { ok(false, 'the run: ' + e.message); }
const code = L.done();
await L.close();
process.exit(code);
