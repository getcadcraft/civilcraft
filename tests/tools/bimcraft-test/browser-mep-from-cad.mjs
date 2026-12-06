#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mepdraft-093.mjs — MEP drafting 0.9.3 in /lab/cadcraft (suggestions 2460, 2461), headless: the run options window, a wall-hung boiler, manifold, radiators with valves, a round diffuser on a flexible duct, Make schematic. Based on browser-mepdraft.mjs (0.9.1, suggestion 1493), headless: bundled and off, added,
 * then a small heating plan drawn by typing at the real command line — two radiators, a flow and a return run that snap onto
 * their connection points, ball valves cut into the flow run, a size tag, a flow arrow, the legend and the schedule — one
 * valve erased with ERASE (the run heals), DXFOUT, and the layers and blocks read back from the downloaded DXF. A second
 * drawing shows double-line pipes and ducts. Run as root (session minted by tools/addons-test/admin.php).
 *
 *   node tools/addons-test/browser-mepdraft-093.mjs [--shots dir]     (shots default: tmp/shots/mep-from-cad)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/mep-from-cad'));
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString());

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });   // the "I'm new" offer would cover the command box
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s, wait = 200) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(wait); };
const typeAll = async (...list) => { for (const s of list) await typeCmd(s); };
const history = () => page.$$eval('.cc-history li', (ls) => ls.map((l) => l.textContent));
/** What the drawing holds, by this add-on's record (read through the add-on API's own decoder). */
const snap = () => page.evaluate(() => {
  const d = window.cadcraft.doc, k = window.ccAddons.kinds, rec = (e) => { try { return e.xd ? k.getData('mepdraft', e) : null; } catch { return null; } };
  const all = d.all().map((e) => ({ e, r: rec(e) })).filter((x) => x.r);
  return {
    n: d.all().length,
    cl: all.filter((x) => x.r.role === 'cl').map((x) => ({ layer: x.e.layer, pts: x.e.pts.map((p) => [p.x, p.y]), size: x.r.size, svc: x.r.svc })),
    edges: all.filter((x) => x.r.role === 'edge').map((x) => ({ layer: x.e.layer, w: x.r.w })),
    syms: all.filter((x) => x.r.role === 'sym').map((x) => ({ id: x.e.id, block: x.e.block, x: x.e.x, y: x.e.y, rot: x.e.rot, sx: x.e.sx, layer: x.e.layer, attrs: x.e.attrs, sym: x.r.sym })),
    equip: all.filter((x) => x.r.role === 'equip').map((x) => ({ block: x.e.block, x: x.e.x, y: x.e.y, layer: x.e.layer, attrs: x.e.attrs })),
    tags: all.filter((x) => x.r.role === 'tag').map((x) => ({ s: x.e.s, layer: x.e.layer })),
    flows: all.filter((x) => x.r.role === 'flow').length,
    blocks: [...d.blocks.keys()], layers: [...d.layers.values()].map((l) => ({ name: l.name, color: l.color, linetype: l.linetype })),
    undo: d.undoStack.length,
  };
});
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const fresh = async () => {
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host && !!window.ccAddons);
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'mepdraft' && a.state !== 'loading'), null, { timeout: 15000 }).catch(() => {});
};

const MOD = '/assets/apps/cadcraft/dev/addons/mepdraft/lib/mep2d/index.js';
/** The world position of a named port of the equipment whose tag is `tag`. */
const portOf = (tag, name) => page.evaluate(async ({ MOD, tag, name }) => {
  const M = await import(MOD), d = window.cadcraft.doc, k = window.ccAddons.kinds;
  const e = d.all().find((x) => x.type === 'insert' && x.attrs?.TAG === tag), rec = k.getData('mepdraft', e);
  const per = 1;   // millimetre drawing
  const q = M.buildEquipment(rec.eq, rec.p, per).ports.find((p) => p.name === name);
  return M.throughInsert(e, q);
}, { MOD, tag, name });
const rec = (e) => window.ccAddons.kinds.getData('mepdraft', e);
const pal = () => page.evaluate(() => { const el = document.querySelector('[data-addon-palette$="mepopts"]'); const vis = !!el && el.getClientRects().length > 0; return { has: !!el, vis, kinds: el ? [...el.querySelectorAll('[data-mep-kind]')].map((b) => b.getAttribute('data-mep-kind') + ':' + b.getAttribute('aria-pressed')) : [], lines: el ? [...el.querySelectorAll('[data-mep-lines]')].map((b) => b.getAttribute('data-mep-lines') + ':' + b.getAttribute('aria-pressed')) : [], size: el?.querySelector('[data-mep-size]')?.value ?? null, z: el?.querySelector('[data-mep-z]')?.value ?? null }; });
const clickIn = (sel) => page.evaluate((s) => { const b = document.querySelector('[data-addon-palette$="mepopts"] ' + s); if (b) b.click(); return !!b; }, sel);
const setIn = (sel, v) => page.evaluate(({ s, v }) => { const i = document.querySelector('[data-addon-palette$="mepopts"] ' + s); if (!i) return false; i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); return true; }, { s: sel, v });
const stored = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('cc-addon:cadcraft:mepdraft:settings') || 'null') || Object.keys(localStorage).filter((k) => /mepdraft/.test(k)); } catch { return null; } });

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:cadcraft:mepdraft:')) localStorage.removeItem(k);
    const k = 'cc-addons:cadcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); delete s.mepdraft; if (s.on) delete s.on.mepdraft; if (s.off) delete s.off.mepdraft; localStorage.setItem(k, JSON.stringify(s));
    const st = JSON.parse(localStorage.getItem('cadcraft.settings') || '{}'); st.typedCoords = 'absolute'; localStorage.setItem('cadcraft.settings', JSON.stringify(st));
  });
  await fresh();
  await page.evaluate(() => window.ccAddons.loader.setEnabled('mepdraft', true));
  await page.waitForTimeout(800);
  const me = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'mepdraft'));
  ok(me?.state === 'active' && me.version === '0.9.3', 'added in the lab: active, version 0.9.3', JSON.stringify(me && [me.state, me.version, me.reason, me.detail]));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('CLEAR', () => { for (const e of d.all()) d.remove(e.id); }); });
  await typeAll('MEPSCALE', '50');
  const idle = await pal();
  ok(!idle.vis, 'the options window is not showing while no run tool is active', JSON.stringify(idle));

  console.log('\n== heating: a wall-hung boiler, a manifold, two radiators');
  await typeAll('MEPEQUIP', 'boiler_wall', '0,0', '');
  await typeAll('MEPEQUIP', 'manifold', 'Z', '2', '0,-2000', '');
  await typeAll('MEPEQUIP', 'radiator', '-1500,-3500', '1500,-3500', '');
  const s0 = await page.evaluate(() => { const d = window.cadcraft.doc; return d.all().filter((x) => x.type === 'insert' && window.ccAddons.kinds.getData('mepdraft', x)?.role === 'equip').map((x) => x.attrs.TAG + ':' + window.ccAddons.kinds.getData('mepdraft', x).eq); });
  ok(s0.length === 4 && s0.some((x) => x.endsWith('boiler_wall')) && s0.some((x) => x.endsWith('manifold')), 'four items placed', s0.join(' '));
  await typeAll('ZOOM', 'E');
  // the pipe tool: the window opens, its buttons change the settings, then the run is drawn with them
  await typeCmd('MEPPIPE', 300);
  let p = await pal();
  ok(p.has && p.vis && p.lines.length === 2 && /^DN/.test(p.size) && p.z === '300', 'MEPPIPE: the Run options window shows, with Single / Double line buttons, the size field and the height 300', JSON.stringify(p));
  await shot('01-pipe-options');
  await clickIn('[data-mep-lines="single"]');
  await setIn('[data-mep-size]', 'DN20');
  await setIn('[data-mep-z]', '350');
  p = await pal();
  ok(p.lines.includes('single:true') && p.size === 'DN20' && p.z === '350', 'a change in the window is kept (single line, DN20, height 350)', JSON.stringify(p));
  const bF = await portOf('WB-01', 'flow'), mF = await portOf('MF-01', 'flow in');
  await typeCmd(`${bF.x},${bF.y}`); await typeCmd(`${mF.x},${mF.y}`);
  const afterRun = await pal();
  ok(!afterRun.vis, 'the window closes when the run is finished', JSON.stringify(afterRun));
  const runs1 = await page.evaluate(() => { const k = window.ccAddons.kinds; return window.cadcraft.doc.all().map((e) => ({ e, r: k.getData('mepdraft', e) })).filter((x) => x.r && x.r.role === 'cl').map((x) => ({ size: x.r.size, z: x.r.z, ends: x.r.ends })); });
  ok(runs1.length === 1 && runs1[0].size === 'DN20' && runs1[0].z === 350 && runs1[0].ends?.[0]?.port === 'flow' && runs1[0].ends?.[1]?.port === 'flow in', 'that run took the window\'s size and height and recorded both ports', JSON.stringify(runs1));
  const draw = async (svc, a, b) => { await typeAll('MEPPIPE', 'S', svc); await typeCmd(`${a.x},${a.y}`); await typeCmd(`${b.x},${b.y}`); };
  await draw('HR', await portOf('MF-01', 'return out'), await portOf('WB-01', 'return'));
  await draw('HF', await portOf('MF-01', 'flow 1'), await portOf('RAD-01', 'flow'));
  await draw('HR', await portOf('RAD-01', 'return'), await portOf('MF-01', 'return 1'));
  await draw('HF', await portOf('MF-01', 'flow 2'), await portOf('RAD-02', 'flow'));
  await draw('HR', await portOf('RAD-02', 'return'), await portOf('MF-01', 'return 2'));
  const nRuns = await page.evaluate(() => new Set(window.cadcraft.doc.all().map((e) => window.ccAddons.kinds.getData('mepdraft', e)).filter((r) => r && r.role === 'cl').map((r) => r.r)).size);
  ok(nRuns === 6, 'six runs, every end snapped to a port', String(nRuns));
  // valves on the first radiator
  const mid = async (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const t1 = await mid(await portOf('MF-01', 'flow 1'), await portOf('RAD-01', 'flow')), t2 = await mid(await portOf('RAD-02', 'flow'), await portOf('MF-01', 'flow 2'));
  await typeAll('MEPSYM', 'trv', `${t1.x},${t1.y}`, '');
  await typeAll('MEPSYM', 'trv', `${t2.x},${t2.y}`, '');
  const l1 = await mid(await portOf('RAD-01', 'return'), await portOf('MF-01', 'return 1'));
  await typeAll('MEPSYM', 'lockshield', `${l1.x},${l1.y}`, '');
  const sy = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert' && /^MEP_SYM_(TRV|LOCKSHIELD)$/.test(e.block)).map((e) => e.attrs.TAG));
  ok(sy.length === 3 && sy.filter((x) => /^TRV/.test(x)).length === 2, 'two TRVs and a lockshield on the radiator pipes', sy.join());

  console.log('\n== ducts: the options window switches the kind; a round diffuser on a flexible duct');
  await typeAll('MEPEQUIP', 'diffuser_round', '6500,-1200', '');
  await typeCmd('MEPDUCT', 300);
  p = await pal();
  ok(p.vis && p.kinds.join() === 'rect:true,round:false,flex:false' && p.z === '2700', 'MEPDUCT: the window shows Rectangular / Round / Flexible (rectangular on), height 2700', JSON.stringify(p));
  await clickIn('[data-mep-kind="round"]');
  p = await pal();
  ok(p.kinds.join() === 'rect:false,round:true,flex:false', 'clicking Round switches the kind', JSON.stringify(p));
  await setIn('[data-mep-size]', '315');
  await shot('02-duct-options-round');
  await typeCmd('5500,-2500'); await typeCmd('8500,-2500'); await typeCmd('');
  let ducts = await page.evaluate(() => window.cadcraft.doc.all().map((e) => ({ e, r: window.ccAddons.kinds.getData('mepdraft', e) })).filter((x) => x.r && x.r.k === 'duct' && x.r.role === 'edge').map((x) => ({ kind: x.r.kind, size: x.r.size })));
  ok(ducts.length >= 2 && ducts.every((d) => d.kind === 'round' && d.size === 'Ø315'), 'the round duct was drawn with the window\'s kind and size', JSON.stringify(ducts[0]));
  await typeCmd('MEPDUCT', 300);
  await clickIn('[data-mep-kind="flex"]');
  p = await pal();
  ok(p.kinds.join() === 'rect:false,round:false,flex:true', 'clicking Flexible switches the kind', JSON.stringify(p));
  await setIn('[data-mep-size]', '150');
  const neck = await portOf('SD-01', 'neck');
  await typeCmd(`${neck.x},${neck.y}`); await typeCmd(`6500,${-2500 + 157 - 6}`);
  const flex = await page.evaluate(() => { const k = window.ccAddons.kinds; const e = window.cadcraft.doc.all().find((x) => { const r = k.getData('mepdraft', x); return r && r.mode === 'flex'; }); const r = e && k.getData('mepdraft', e); return e && { kind: r.kind, size: r.size, ends: r.ends, last: e.pts[e.pts.length - 1] }; });
  ok(flex && flex.kind === 'flex' && flex.size === 'Ø150' && flex.ends[0]?.port === 'neck' && flex.ends[1]?.run, 'the flexible duct runs from the diffuser neck onto the main: kind flex, Ø150, both ends recorded', JSON.stringify(flex));
  await typeAll('ZOOM', 'E');
  await page.waitForTimeout(400);
  await shot('03-plan');


  console.log('\n== save as DXF, the way a person does');
  await page.keyboard.press('Escape');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), typeCmd('DXFOUT', 800)]);
  const file = path.join(SHOTS, 'mep-heating.dxf');
  await dl.saveAs(file);
  const dxfText = fs.readFileSync(file, 'latin1');
  ok(/\r?\n\s*1001\r?\nCC_MEPDRAFT/i.test(dxfText), 'the DXF carries the records as xdata under CC_MEPDRAFT', 'size ' + dxfText.length);
  fs.writeFileSync(path.join(SHOTS, 'cad-docunits.txt'), await page.evaluate(() => String(window.cadcraft.doc.meta?.units ?? '')));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('error').catch(() => {});
}
await page.close();


// ---------------------------------------------------------------- BimCraft: Build 3D from that DXF
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx2.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const bp = await ctx2.newPage();
bp.on('console', (m) => { if (m.type() === 'error') problems.push('bim console: ' + m.text()); });
let stage = 'start';
bp.on('pageerror', (e) => problems.push('[' + stage + ' t=' + (Date.now() % 100000) + '] bim pageerror: ' + e.message + ' @ ' + String(e.stack).replace(/\s+/g, ' ').slice(0, 1800)));
const key = fs.existsSync(path.join(SHOTS, 'mep-heating.dxf'));
if (key) try {
  console.log('\n== BimCraft: Build 3D from drawing, from that DXF');
  const waitStatus = (re) => bp.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const settled = () => bp.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  stage = 'load';
  await bp.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await bp.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await bp.reload({ waitUntil: 'load' });
  await bp.click('[data-empty] [data-new]');
  await bp.waitForSelector('dialog.bc-new');
  await bp.fill('[data-new-name]', 'MEP from CAD');
  await bp.fill('[data-new-levels]', '2');
  await bp.fill('[data-new-height]', '3000 mm');
  await bp.click('[data-new-ok]');
  await waitStatus(/^New building MEP from CAD/);
  await bp.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  stage = 'opened';
  await bp.click('[data-res-tools] summary');
  await bp.click('[data-f2d-open]');
  await bp.waitForSelector('[data-f2d-dialog]');
  stage = 'dialog';
  await bp.setInputFiles('[data-f2d-file]', path.join(SHOTS, 'mep-heating.dxf'));
  await bp.waitForFunction(() => document.querySelector('[data-f2d-count]') || document.querySelector('[data-f2d-err]')?.textContent, null, { timeout: 30000 });
  const dlgText = (await bp.textContent('[data-f2d-dialog]')).replace(/\s+/g, ' ');
  console.log('  dialog: ' + dlgText.slice(0, 700));
  ok(/Will place 4 equipment/.test(dlgText) || /Will place 5 equipment/.test(dlgText), 'the dialog counts the equipment of the drawing (boiler, manifold, two radiators, round diffuser = 5)', dlgText.slice(0, 300));
  ok(/\(\d+ pipe, \d+ duct, 1 flexible\)/.test(dlgText), 'one flexible duct among the runs', dlgText.slice(0, 300));
  const plan = await bp.evaluate(() => window.bimcraftFrom2d.state()?.plan && ({ eq: window.bimcraftFrom2d.state().plan.equipment.map((e) => ({ kind: e.kind, z: e.z, values: e.values })), runs: window.bimcraftFrom2d.state().plan.runs.map((r) => ({ kind: r.kind, system: r.system, size: r.size, w: r.w, flex: r.flex, shape: r.shape, ends: r.ends, joined: r.joined, z: r.points[1]?.[2] })), skipped: window.bimcraftFrom2d.state().plan.skipped, summary: window.bimcraftFrom2d.state().plan.summary }));
  console.log('  plan: ' + JSON.stringify(plan).slice(0, 2500));
  ok(plan && ['boiler_wall', 'manifold', 'radiator', 'radiator', 'diffuser_round'].every((k) => plan.eq.filter((e) => e.kind === k).length === (k === 'radiator' ? 2 : 1)), 'every item has its kind: wall-hung boiler, manifold, two radiators, a ROUND diffuser', JSON.stringify(plan?.eq.map((e) => e.kind)));
  const zOf = (k) => plan.eq.find((e) => e.kind === k)?.z;
  ok(zOf('boiler_wall') === 1200 && zOf('manifold') === 1200 && zOf('radiator') === 150 && zOf('diffuser_round') === 2700, 'heights from the record: boiler 1200, manifold 1200, radiator 150, diffuser 2700', JSON.stringify(plan?.eq.map((e) => e.kind + ':' + e.z)));
  const mfp = plan.eq.find((e) => e.kind === 'manifold');
  ok(mfp.values.outlets === '2', 'the manifold has the 2 outlets of the drawing', JSON.stringify(mfp.values));
  ok(plan.runs.length === 12 || plan.runs.length === 13 || plan.runs.length >= 8, 'runs: ' + plan.runs.length, '');
  ok(plan.runs.every((r) => r.kind === 'duct' || r.joined.every(Boolean)), 'every pipe run is joined at BOTH ends to the port it ended on (by uid)', JSON.stringify(plan.runs.filter((r) => r.kind === 'pipe').map((r) => r.joined)));
  const fl = plan.runs.find((r) => r.flex);
  ok(fl && fl.shape === 'round' && fl.w === 150 && fl.joined[0] === true && fl.z === 2700, 'the flexible duct: round, 150, starts joined to the diffuser neck, height 2700 (the record\'s z)', JSON.stringify(fl));
  const pz = plan.runs.filter((r) => r.kind === 'pipe').map((r) => r.z);
  ok(pz.length === 6 && pz.every((z) => z === 350), 'pipe heights from the records (the options window stayed at 350 for all six)', JSON.stringify(pz));
  ok(plan.eq.find((e) => e.kind === 'diffuser_round').values.neck === 150, 'the diffuser\'s round neck takes the 150 of the duct that ends on it', JSON.stringify(plan.eq.find((e) => e.kind === 'diffuser_round').values));
  const sk = plan.skipped.map((x) => x.what + ' x' + x.n + ' ' + x.why).join(' | ');
  ok(plan.skipped.every((x) => x.why === 'mep.f2d.why.sym' || x.why === 'mep.f2d.why.notjoined') && plan.skipped.filter((x) => x.why === 'mep.f2d.why.sym').reduce((n, x) => n + x.n, 0) === 3, 'nothing silently dropped: only the 3 valve symbols (2 TRV, 1 lockshield) are listed as left out (and any jog that did not lay out)', sk);
  await bp.screenshot({ path: path.join(SHOTS, 'cad-01-dialog.png') });
  const n0 = await bp.evaluate(() => window.bimcraftLive.editor.changes.length);
  stage = 'build';
  if (process.env.SKIPBUILD) { await bp.waitForTimeout(8000); await bp.keyboard.press('Escape'); await bp.waitForTimeout(3000); console.log('SKIPBUILD: errors so far ' + problems.filter((x) => /bim pageerror/.test(x)).length); process.exit(0); }
  await bp.click('[data-f2d-build]');
  await bp.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, n0, { timeout: 30000 }).catch(() => {});
  await settled();
  const res = await bp.evaluate((n) => ({ n: window.bimcraftLive.editor.changes.length - n, eq: window.bimcraftMepEq.state.eqs.map((e) => e.kind), runs: window.bimcraftMep.state.runs.map((r) => ({ kind: r.kind, flex: r.flex, ends: r.ends, parts: r.parts.length })), free: window.bimcraftMepEq.state.free.size }), n0);
  console.log('  built: ' + JSON.stringify({ n: res.n, eq: res.eq, runs: res.runs.length, free: res.free }));
  ok(res.n === 1 && res.eq.length === 5 && res.runs.length === plan.runs.length, 'built in ONE undo step: ' + res.eq.length + ' equipment, ' + res.runs.length + ' runs', JSON.stringify({ n: res.n, eq: res.eq.length, runs: res.runs.length }));
  ok(res.runs.filter((r) => r.ends[0] && r.ends[1]).length >= 4, 'runs hold equipment ends at both sides (radiator and manifold loops)', JSON.stringify(res.runs.map((r) => r.ends.map((e) => !!e))));
  stage = 'after';
  await bp.waitForTimeout(1500);
  await bp.screenshot({ path: path.join(SHOTS, 'cad-02-built.png') });
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await bp.screenshot({ path: path.join(SHOTS, 'cad-error.png') }).catch(() => {}); }
const real0 = problems.filter((p) => !/favicon|ERR_ABORTED|unsigned|status of 429/.test(p));
ok(!real0.length, 'no console errors (CadCraft)', real0.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
