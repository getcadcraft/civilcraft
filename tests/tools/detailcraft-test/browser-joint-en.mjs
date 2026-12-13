#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-joint-en.mjs — DetailCraft's EN 1993-1-8 connection check in the real app (0.13 FX.745, lane plant-joints).
 *
 *   P1: the JRC 2.2.8 fin plate (IPE 200 to HEB 200, 2 × M20 5.6, S235, VEd 30 kN; JRC EUR 27346 pp. 105-108) is built in the lab model; the
 *       connection's properties show the check: VRd 106.2 kN, every row with its clause and JRC page, "to be checked by an engineer"; a US grade
 *       gives "EN check needs an EN bolt class and plate grade" and Use EN values fixes it; 120 kN is over 1 and the shell's Problems lists it.
 *   P3: Analysis > Check connections: a frame with 5 kN/m on the beam (a hand-made frame), then the Pipe rack of Place > Plant steel when the lab has it
 *       (5 kN/m per tier): every connection has a row, and nothing is "not checked" except moment end plates, splices and mitres.
 *
 *   flock /var/lock/cmp-browser.lock node tools/detailcraft-test/browser-joint-en.mjs [--shots <dir>] [--base https://getcadcraft.com]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--base');
const BASE = bi > 0 ? process.argv[bi + 1] : 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');   // a signed-in lab session: no password login
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name), fullPage: false }); };

try {
  await page.context().addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.detailcraft', JSON.stringify({ enabled: true, groups: ['read'] })); } catch (e) { /* none */ } });
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 20000 });

  // ---------------------------------------------------------------- P1: the JRC fin plate
  const cid = await dc(() => {
    const m = window.detailcraft.model;
    const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [0, 0, 0], end: [0, 0, 3000] }));
    const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S235', start: [0, 0, 3000], end: [4000, 0, 3000] }));
    m.change('c2', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [4000, 0, 0], end: [4000, 0, 3000] }));   // the far end: another column (no connection), so the frame is stable
    return m.change('j', (tx) => tx.addConnection({ type: 'sheartab', beam, end: 'start', column: col,
      params: { tp: 10, width: 90, rows: 2, pitch: 60, edge: 40, ev: 0, gap: 10, eh: 50, boltD: 20, hole: 22, weld: 5.7, boltClass: '5.6', plateGrade: 'S235', forceV: 30 } }));
  });
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), cid);
  await page.waitForSelector('[data-joint-check]', { timeout: 15000 });
  const vrd = await page.getAttribute('[data-joint-vrd]', 'data-joint-vrd');
  ok(vrd === '106.2', 'the panel reads VRd 106.2 kN for the JRC 2.2.8 fin plate (' + vrd + ')');
  ok(/to be checked by an engineer/i.test(await page.textContent('[data-joint-aid]')), 'the panel says "to be checked by an engineer"');
  const rows = await page.$$eval('[data-joint-row]', (r) => r.map((x) => ({ id: x.dataset.jointRow, ratio: Number(x.dataset.ratio), text: x.textContent.replace(/\s+/g, ' ') })));
  ok(rows.length >= 8 && rows.every((r) => /p\. \d+/.test(r.text) && /EN 1993/.test(r.text)), rows.length + ' components, each with its clause and JRC page');
  const by = (id) => rows.find((r) => r.id === id);
  ok(by('bendingPlate') && /1\.50 kNm/.test(by('bendingPlate').text) && /7\.68 kNm/.test(by('bendingPlate').text), 'plate bending: MEd 1.50 kNm against Mel,Rd 7.7 kNm: ' + by('bendingPlate')?.text.slice(-40));
  ok(by('blockPlate') && /132\.7 kN/.test(by('blockPlate').text), 'plate block tearing 132.7 kN');
  ok(by('shearPlate') && /189\.9 kN/.test(by('shearPlate').text), 'plate shear 189.9 kN');
  ok(await page.getAttribute('[data-joint-state]', 'data-joint-state') === 'ok', 'the state is "passes"');
  const gov = await page.getAttribute('[data-joint-governing]', 'data-joint-governing');
  ok(gov === 'blockWeb', 'the governing row is the web block tearing, 30 / 90.6 (' + gov + ')');
  ok(Math.max(...rows.map((r) => r.ratio)) < 0.4, 'all ratios under 0.4');
  ok(!(await page.$('[data-joint-check] [data-pg-row="forceV"]')), 'the typed forces are not in the parameter list');
  await page.locator('[data-joint-table]').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot('joint-en-finplate.png');

  // a US grade: not converted
  await dc((id) => window.detailcraft.model.change('us', (tx) => tx.updateConnection(id, { plateGrade: 'A36' })), cid);
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), cid);
  await page.waitForSelector('[data-joint-needs-en]');
  ok(/EN check needs an EN bolt class and plate grade/.test(await page.textContent('[data-joint-needs-en]')), 'a US plate grade: "EN check needs an EN bolt class and plate grade"');
  await page.click('[data-joint-use-en]');
  await page.waitForSelector('[data-joint-vrd]');
  const cn = await dc((id) => window.detailcraft.model.state.connections.find((c) => c.id === id).params, cid);
  ok(cn.boltClass === '8.8' && cn.plateGrade === 'S355', 'Use EN values sets 8.8 and S355 (' + cn.boltClass + ', ' + cn.plateGrade + ')');
  await dc((id) => window.detailcraft.act('undo'), cid);
  await dc((id) => window.detailcraft.model.change('back', (tx) => tx.updateConnection(id, { boltClass: '5.6', plateGrade: 'S235' })), cid);

  // over 1: a Problem
  await dc((id) => window.detailcraft.model.change('f', (tx) => tx.updateConnection(id, { forceV: 120 })), cid);
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), cid);
  await page.waitForSelector('[data-joint-state="fail"]');
  ok(await page.locator('[data-joint-check] tr.is-hard').count() >= 1, '120 kN: rows over 1 are marked');
  await page.waitForTimeout(500);
  const probs = await dc(() => (window.ccProblems ? window.ccProblems.store.list({}).filter((p) => p.code === 'joint.over').map((p) => p.text) : null));
  ok(Array.isArray(probs) && probs.length >= 1, 'the shell\'s Problems lists the connection over 1 (' + (probs ? probs.length : 'no store') + ': ' + (probs && probs[0] ? probs[0].slice(0, 80) : '') + ')');
  await page.locator('[data-joint-table]').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot('joint-en-over.png');
  await dc((id) => window.detailcraft.model.change('f', (tx) => tx.updateConnection(id, { forceV: 30 })), cid);

  // ---------------------------------------------------------------- P3: Check connections
  const frameBeam = await dc(() => {
    const m = window.detailcraft.model;
    const d = window.detailcraft;
    const a = m.state.members.find((x) => x.type === 'column' && x.start[0] === 0);
    return !!a && !!d.analysis;
  });
  ok(frameBeam, 'the Analysis tab is there');
  // the fin plate model stands alone; give it a load and the EN combinations, run, and check the connections
  await dc(() => {
    const m = window.detailcraft.model;
    const beam = m.state.members.find((x) => x.type === 'beam').id;
    m.change('analysis', (tx) => {
      const a = { bases: 'fixed', beamEnds: 'rigid', braces: 'pinned', combos: [], supports: [], ends: [], ...JSON.parse(JSON.stringify(tx.s.analysis || {})) };
      a.cases = [{ id: 'D', name: 'Dead', kind: 'dead', selfWeight: 1, loads: [] }, { id: 'Q', name: 'Piping', kind: 'dead', selfWeight: 0, loads: [{ type: 'udl', member: beam, dir: 'down', w: 5 }] }];
      a.design = { code: 'en', grade: 'S235' };
      tx.s.analysis = a;
    });
  });
  await page.click('[data-tab="analysis"]');
  await page.waitForSelector('[data-fa-des-make]');
  await page.click('[data-fa-des-make]');
  await page.waitForTimeout(300);
  await page.waitForSelector('[data-joint-all-run]');
  ok(/to be checked by an engineer/i.test(await page.textContent('[data-joint-all]')), 'the Check connections block says "to be checked by an engineer"');
  await page.click('[data-joint-all-run]');
  await page.waitForSelector('[data-joint-all-state]');
  ok(await page.getAttribute('[data-joint-all-state]', 'data-joint-all-state') === 'no-solution', 'before the analysis has run it says so');
  await page.click('[data-fa-run]').catch(() => {});
  await page.waitForFunction(() => window.detailcraft.analysis.result && window.detailcraft.analysis.result.sol && window.detailcraft.analysis.result.sol.ok, null, { timeout: 30000 }).catch(() => {});
  await page.click('[data-joint-all-run]');
  await page.waitForSelector('[data-joint-all-table] tbody tr', { timeout: 15000 }).catch(async () => { console.log('  diag: ' + (await page.locator('[data-joint-all-state]').first().textContent().catch(() => 'no state')) + ' | ' + problems.slice(0, 3).join(' | ')); });
  const nConn = await dc(() => window.detailcraft.model.state.connections.length);
  const all = await page.$$eval('[data-joint-all-row]', (r) => r.map((x) => ({ id: x.dataset.jointAllRow, status: x.dataset.status, util: x.dataset.util, text: x.textContent.replace(/\s+/g, ' ') })));
  ok(all.length === nConn && nConn >= 1, 'every connection has a row (' + all.length + ' of ' + nConn + ')');
  ok(all.every((r) => r.status === 'ok' || r.status === 'fail' || /not checked/i.test(r.text)), 'each row is checked or says why not: ' + all.map((r) => r.status + ' ' + r.util).join(', '));
  ok(all.some((r) => r.status === 'ok' && Number(r.util) > 0 && /1\.35|1\.0|Dead|Piping/.test(r.text)), 'the fin plate: checked with its governing combination (' + (all[0] ? all[0].text.slice(0, 100) : '') + ')');
  await shot('joint-en-all.png');

  // the Pipe rack of P2 (lane plant-steel): 5 kN/m on every tier, Connect it, run, Check connections: every connection has a row
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx2.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const pg = await ctx2.newPage();
  pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console(rack): ' + m.text()); });
  pg.on('pageerror', (e) => problems.push('pageerror(rack): ' + e.message));
  await pg.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await pg.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 20000 });
  const hasRack = await pg.evaluate(() => !!document.querySelector('[data-act="plant"]') || typeof window.detailcraft.act === 'function');
  await pg.evaluate(() => window.detailcraft.model.change('design', (tx) => { const a = { bases: 'fixed', beamEnds: 'rigid', braces: 'pinned', cases: [], combos: [], supports: [], ends: [], ...JSON.parse(JSON.stringify(tx.s.analysis || {})) }; a.design = { code: 'en', grade: 'S355' }; tx.s.analysis = a; }));
  await pg.evaluate(() => window.detailcraft.act('plant'));
  await pg.waitForSelector('[data-plant][open]', { timeout: 10000 }).catch(() => {});
  if (hasRack && await pg.locator('[data-plant-new="rack"]').count()) {
    await pg.locator('[data-plant-new="rack"]').click();
    for (const k of [0, 1]) { const f = pg.locator(`[data-plant-tier="${k}"] input`).nth(1); if (await f.count()) { await f.fill('5'); await f.press('Tab'); } }
    await pg.locator('[data-plant-connect]').click();
    await pg.waitForSelector('[data-plant]', { state: 'detached', timeout: 60000 });
    const rk = await pg.evaluate(() => { const s = window.detailcraft.model.state; return { members: s.members.length, conns: s.connections.length, types: s.connections.map((c) => c.type), design: s.analysis && s.analysis.design && s.analysis.design.code, piping: (s.analysis ? s.analysis.cases : []).filter((c) => /pip/i.test(c.name)).length, params: s.connections[0] && s.connections[0].params.boltClass }; });
    ok(rk.members > 20 && rk.conns > 10, 'the pipe rack is placed and connected: ' + rk.members + ' members, ' + rk.conns + ' connections');
    ok(rk.design === 'en' && rk.params === '8.8', 'the project designs to EN, so the autopilot gave the connections EN values (class ' + rk.params + ')');
    await pg.evaluate(() => window.detailcraft.act('select'));
    await pg.click('[data-tab="analysis"]');
    await pg.waitForSelector('[data-fa-des-make]');
    await pg.click('[data-fa-des-make]');
    await pg.waitForTimeout(500);
    await pg.click('[data-fa-run]');
    await pg.waitForFunction(() => window.detailcraft.analysis.result && window.detailcraft.analysis.result.sol && window.detailcraft.analysis.result.sol.ok, null, { timeout: 90000 });
    await pg.click('[data-joint-all-run]');
    await pg.waitForSelector('[data-joint-all-table] tbody tr', { timeout: 60000 }).catch(async () => { console.log('  diag(rack): ' + (await pg.locator('[data-joint-all-state]').first().textContent().catch(() => 'no state')) + ' | ' + problems.slice(0, 3).join(' | ')); });
    const rows2 = await pg.$$eval('[data-joint-all-row]', (r) => r.map((x) => ({ id: x.dataset.jointAllRow, status: x.dataset.status, util: x.dataset.util, text: x.textContent.replace(/\s+/g, ' ') })));
    const types = await pg.evaluate(() => Object.fromEntries(window.detailcraft.model.state.connections.map((c) => [c.id, c.type])));
    ok(rows2.length === rk.conns, 'every connection of the rack has a row (' + rows2.length + ' of ' + rk.conns + ')');
    const nc = rows2.filter((r) => r.status !== 'ok' && r.status !== 'fail');
    ok(nc.every((r) => ['endplate', 'splice', 'mitre'].includes(types[r.id])), 'nothing is "not checked" except moment end plates, splices and mitres (' + nc.length + ' not checked: ' + [...new Set(nc.map((r) => types[r.id] + ' ' + r.status))].join(', ') + ')');
    console.log('  note rack rows: ' + JSON.stringify(rows2.reduce((a, r) => { a[types[r.id] + ':' + r.status] = (a[types[r.id] + ':' + r.status] || 0) + 1; return a; }, {})));
    await pg.screenshot({ path: SHOTS ? path.join(SHOTS, 'joint-en-rack.png') : '/dev/null' }).catch(() => {});
  } else console.log('  note the rack dialog did not open: the rack run of this check did not run');
  await ctx2.close();
} finally {
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
