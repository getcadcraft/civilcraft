#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bim-pipes-3d-1211.mjs — FX.1078 (request s-2730) in the real /lab/bimcraft page: pipes drawn and edited in the 3D view.
 * A boiler, a radiator and a pump are placed (the plan's Equipment tool); the 3D view (split layout, iso camera) is told where to click
 * by projecting the ports through the viewer itself; Pipe is drawn in 3D from the boiler's supply port to the radiator's flow port with a
 * vertical leg (V), a corner is dragged, a leg slid, a corner raised by its height handle, Undo, save and reopen. The model is read back
 * (run points and ends) and the shots are in tmp/shots/msg1211-bim-pipes-3d/.
 *   node tools/bimcraft-test/browser-bim-pipes-3d-1211.mjs [--pro]     (run as root; wrap in flock /var/lock/cmp-browser.lock)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const PRO = args.includes('--pro');
const SHOTS = path.join(ROOT, 'tmp/shots/msg1211-bim-pipes-3d');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const t0 = Date.now();
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'session', 'bimp3d'], { encoding: 'utf8' }).trim().split('\n').pop());
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const barH = () => page.evaluate(() => { const o = document.querySelector('.ws-tool-options'), b = o?.getBoundingClientRect(); return b ? Math.round(b.height) : -1; });
  const shot = async (n) => { if (PRO) console.log('       [tool options height at ' + n + ': ' + (await barH()) + ' px]'); return page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : 'classic-') + n + '.png') }); };
  /** put plan point (x, y) at screen x = sx (the middle of the part of the plan the classic tool bars leave free) at a scale of px per mm */
  const focusPlan = (x, y, scale, sx = 870) => page.evaluate(([x, y, scale, sx]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.fitted = true; pv.scale = scale; pv.cx = x - (sx - r.left - pv.w / 2) / scale; pv.cy = y; pv.render(); }, [x, y, scale, sx]);
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  const tool = async (name) => { if (PRO) { await page.evaluate((n) => window.bimcraftMep.api.setTool(n), name); await page.waitForTimeout(250); return; } const d = page.locator('[data-res-tools]'); if (!(await d.evaluate((e) => e.open).catch(() => true))) await page.click('[data-res-tools] summary'); await page.click('[data-mtool="' + name + '"]'); };
  /** the page point of a model point (x, y, z above the level) in the 3D view */
  const px3 = (x, y, z) => page.evaluate(([x, y, z]) => { const A = window.bimcraftMep.api, V = A.host.view3d(); const e0 = A.S.data.levels.find((l) => l.id === A.S.level).elevation; return V.project([x, y, e0 + z]); }, [x, y, z]);
  const move3 = async (x, y, z, steps = 3) => { const p = await px3(x, y, z); await page.mouse.move(p.x, p.y, { steps }); return p; };
  const click3 = async (x, y, z) => { const p = await move3(x, y, z); await page.mouse.click(p.x, p.y); await page.waitForTimeout(120); return p; };
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, points: r.points.map((q) => q.map((v) => Math.round(v * 10) / 10)), ends: r.ends, size: r.size, system: r.system, mat: r.mat, parts: r.parts.length })));
  const nchanges = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);

  const url = 'https://getcadcraft.com/lab/bimcraft?space=paper' + (PRO ? '&workspace=pro-cad1' : '');
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch {} });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Pipes3D');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Pipes3D/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log('== equipment: a boiler, a radiator and a pump');
  async function placeEq(kind, fields, x, y, z) {
    await tool('equip');
    await page.selectOption('[data-eq-kind]', kind);
    for (const [k, v] of Object.entries(fields)) { const f = page.locator('[data-eq-f="' + k + '"]'); if (await f.count()) { if ((await f.evaluate((e) => e.tagName)) === 'SELECT') await f.selectOption(v); else { await f.fill(v); await f.press('Enter'); } } }
    if (z !== undefined) { await page.fill('[data-eq-z]', String(z)); await page.press('[data-eq-z]', 'Enter'); }
    await planClick(x, y); await settled();
  }
  await placeEq('boiler', {}, 1000, 1000);
  await placeEq('radiator', {}, 6000, 4000, 150);
  await placeEq('pump', {}, 3500, 5200);
  const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ id: e.id, guid: e.guid, kind: e.kind, ports: e.ports.map((p) => ({ name: p.name, at: p.at, kind: p.kind, size: p.size, system: p.system })) })));
  const E = await eqs();
  ok(E.length === 3, 'three pieces of equipment placed: ' + E.map((e) => e.kind).join(', '));
  const boiler = E.find((e) => e.kind === 'boiler'), rad = E.find((e) => e.kind === 'radiator');
  const sup = boiler.ports.find((p) => p.name === 'supply'), flow = rad.ports.find((p) => p.name === 'flow');
  console.log('       supply ' + sup.at.map(Math.round) + ' flow ' + flow.at.map(Math.round) + ' sizes ' + sup.size + '/' + flow.size);

  console.log('== the 3D view');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(900);
  await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(900);
  const have3d = await page.evaluate(() => { const V = window.bimcraftMep.api.host.view3d?.(); return !!V; });
  ok(have3d, 'the 3D view offers the pointer ray and the projection');
  await shot('01-equipment-3d');

  console.log('== the 3D view is quiet when the pipe tool is off');
  {
    const p0 = problems.length;
    await tool('select'); await settled();
    const cv = await page.evaluate(() => { const r = window.bimcraftMep.api.host.viewer().canvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    for (let i = 0; i < 12; i++) await page.mouse.move(cv[0] + 30 + (cv[2] - 60) * i / 11, cv[1] + 40 + (cv[3] - 80) * ((i * 5) % 12) / 11);
    const bp = await px3(boiler.ports[0].at[0], boiler.ports[0].at[1], 500);
    await page.mouse.click(bp.x, bp.y); await page.waitForTimeout(300);
    await page.mouse.move(cv[0] + cv[2] / 2, cv[1] + cv[3] / 2); await page.mouse.down(); await page.mouse.move(cv[0] + cv[2] / 2 + 120, cv[1] + cv[3] / 2 + 40, { steps: 6 }); await page.mouse.up();
    await page.keyboard.press('v'); await page.keyboard.press('c');
    for (const name of ['pipe', 'duct', 'select']) { await tool(name); await page.mouse.move(cv[0] + cv[2] / 2, cv[1] + cv[3] / 2, { steps: 3 }); }
    await page.waitForTimeout(500);
    const newErr = problems.slice(p0).filter((x) => !/Failed to load resource|favicon/.test(x));   // a busy server may refuse a picture (429): not the page's error
    ok(newErr.length === 0 && (await page.evaluate(() => !document.querySelector('[data-pipe3d-tag]') || document.querySelector('[data-pipe3d-tag]').hidden)), 'no page or console error, and no tag, while the pipe tool is off (pointer over the view, a pick, an orbit, V and C, the tool on and off): ' + newErr.join(' | ').slice(0, 200));
    await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(700);
  }
  console.log('== ports one above the other (plan and 3D)');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(700);   // the plan alone: in classic the split puts the tool bars over the plan
  const gasP = boiler.ports.find((p) => p.system === 'gas'), retP = boiler.ports.find((p) => p.name === 'return');
  console.log('       boiler ports: ' + boiler.ports.map((p) => p.name + '/' + p.system + '@' + p.at.map(Math.round)).join('  '));
  ok(sup.at[0] === retP.at[0] && sup.at[1] === retP.at[1] && sup.at[2] !== retP.at[2], 'the boiler\'s flow and return share a plan spot and differ in height (' + Math.round(sup.at[2]) + ' and ' + Math.round(retP.at[2]) + ')');
  await page.evaluate(() => { window.bimcraftPlan.view.resize(); window.bimcraftPlan.refresh(); }); await settled(); await page.waitForTimeout(400);
  const fanned = await page.evaluate(() => { const F = window.bimcraftMepEq.fan(), q = window.bimcraftMepEq.state.eqs.find((e) => e.kind === 'boiler'); return q.ports.map((p) => { const f = F.get(q.id + '#' + p.name); return { name: p.name, fanned: f.fanned, at: f.at.map(Math.round), true: f.true.map(Math.round), z: Math.round(f.z) }; }); });
  const fs_ = fanned.find((f) => f.name === 'supply'), fr_ = fanned.find((f) => f.name === 'return');
  ok(fs_.fanned && fr_.fanned && fs_.at[1] > fr_.at[1] && JSON.stringify(fs_.true) === JSON.stringify(fr_.true), 'on the plan the two marks are drawn apart, the higher (supply) above the lower (return), both keeping their true point', JSON.stringify([fs_, fr_]));
  ok(!(await page.evaluate(() => { const F = window.bimcraftMepEq.fan(), q = window.bimcraftMepEq.state.eqs.find((e) => e.kind === 'radiator'); return q.ports.some((p) => F.get(q.id + '#' + p.name).fanned); })), 'the radiator\'s two connections, far apart, are not moved');
  await shot('01b-fanned-plan');
  await tool('pipe'); await page.waitForTimeout(300);
  await focusPlan(1225, 1375, 0.1); await page.waitForTimeout(300);
  for (const [name, f] of [['supply', fs_], ['return', fr_]]) {
    const [px, py] = await at(f.at[0], f.at[1]); await page.mouse.move(px, py, { steps: 3 }); await page.waitForTimeout(150);
    console.log('       diag: ' + JSON.stringify(await page.evaluate(([x, y, f]) => ({ tool: window.bimcraftMep.api.S.tool, hover: window.bimcraftMep.state.hover, mouse: [x, y].map(Math.round), f, scale: window.bimcraftPlan.view.scale, canvas: (() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })(), pxmm: window.bimcraftPlan.view.pxToMm(12) }), [px, py, f.at])));
    const on = await page.evaluate(() => { const S = window.bimcraftMep.state; return S.snapPort ? { name: S.snapPort.port.name, z: Math.round(S.snapPort.port.at[2]), mark: S.markAt && S.markAt.map(Math.round) } : null; });
    ok(on && on.name === name, 'with Pipe on, the pointer over the ' + (name === 'supply' ? 'upper' : 'lower') + ' mark is on port "' + name + '" (' + (on && on.z) + ' mm above the level)', JSON.stringify(on));
  }
  await shot('01c-hover-lower-mark');
  { // a click on the lower mark starts the run at the true point and height of that port; the status line says which
    const [px, py] = await at(fr_.at[0], fr_.at[1]); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(250);
    const st = await page.evaluate(() => ({ pts: window.bimcraftMep.state.pts.map((q) => q.map(Math.round)), end: window.bimcraftMep.state.ends[0], text: document.querySelector('[data-status]')?.textContent || '' }));
    ok(st.pts.length === 1 && st.pts[0][2] === Math.round(retP.at[2]) && st.pts[0][0] === Math.round(retP.at[0]) && st.end?.port === 'return', 'the run starts at the true point and height of "return": ' + JSON.stringify(st.pts[0]));
    ok(/Run started on port/.test(st.text) && /return/i.test(st.text) && /Heating|heating/.test(st.text) && /\d/.test(st.text), 'the status line says which port: ' + st.text.trim().slice(0, 110));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
  await page.click('[data-model-layout="split"]').catch(() => {}); await page.waitForTimeout(900);
  // 3D: they stay one over the other, and the tag names each port
  await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(600);
  const pu = await px3(sup.at[0], sup.at[1], sup.at[2]), pl_ = await px3(retP.at[0], retP.at[1], retP.at[2]);
  ok(Math.abs(pu.x - pl_.x) < 40 && pu.y < pl_.y - 8, 'in the 3D view the two stay one over the other (screen ' + Math.round(pu.y) + ' above ' + Math.round(pl_.y) + ')');
  await tool('pipe'); await page.waitForTimeout(300);
  for (const [nm, p3] of [['supply', sup], ['return', retP]]) {
    await move3(p3.at[0], p3.at[1], p3.at[2]);
    const tg = await page.evaluate(() => document.querySelector('[data-pipe3d-tag]')?.textContent || '');
    ok(new RegExp(nm, 'i').test(tg) && /Height/.test(tg) && /Heating|heating/.test(tg) && /\d/.test(tg), 'the 3D tag names the port: ' + JSON.stringify(tg));
  }
  await shot('01d-tag-3d');

  console.log('== only like joins like');
  if (gasP) {
    await tool('pipe'); await page.waitForTimeout(300);
    await click3(flow.at[0], flow.at[1], flow.at[2]);   // a run of heating water starts on the radiator
    const n1 = await page.evaluate(() => window.bimcraftMep.state.pts.length);
    await move3(gasP.at[0], gasP.at[1], gasP.at[2]);
    const tgG = await page.evaluate(() => document.querySelector('[data-pipe3d-tag]')?.textContent || '');
    ok(/Gas port: this run is Heating/.test(tgG), 'over the boiler\'s gas port the tag says why: ' + JSON.stringify(tgG));
    const refused = await page.evaluate(() => !window.bimcraftMep.state.snapPort);
    ok(refused, 'the gas port is not snapped to');
    await shot('01e-refused-3d');
    const nrun = (await runs()).length, nch = await nchanges();
    await click3(gasP.at[0], gasP.at[1], gasP.at[2]); await page.waitForTimeout(200);
    const st2 = await page.evaluate(() => ({ pts: window.bimcraftMep.state.pts.length, text: document.querySelector('[data-status]')?.textContent || '' }));
    ok(st2.pts === n1 && (await runs()).length === nrun && (await nchanges()) === nch && /Gas port: this run is/.test(st2.text), 'a click there does nothing (the run goes on, nothing joined); the status line says why: ' + st2.text.trim().slice(0, 90));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    // on the plan, the same
    await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(700);
    await focusPlan(3100, 2730, 0.08); await page.waitForTimeout(250);
    { const [fx, fy] = await at(flow.at[0], flow.at[1]); await page.mouse.move(fx, fy, { steps: 2 }); await page.mouse.click(fx, fy); await page.waitForTimeout(200);
      const gf = (await page.evaluate(() => { const F = window.bimcraftMepEq.fan(), q = window.bimcraftMepEq.state.eqs.find((e) => e.kind === 'boiler'); const p = q.ports.find((x) => x.system === 'gas'); return F.get(q.id + '#' + p.name).at; }));
      const [gx, gy] = await at(gf[0], gf[1]); await page.mouse.move(gx, gy, { steps: 3 }); await page.waitForTimeout(150);
      const on = await page.evaluate(() => ({ snap: !!window.bimcraftMep.state.snapPort, refused: window.bimcraftMep.state.refused }));
      ok(!on.snap && /Gas port: this run is/.test(on.refused || ''), 'on the plan the gas port is refused too: ' + (on.refused || ''));
      await page.mouse.click(gx, gy); await page.waitForTimeout(200);
      ok((await page.evaluate(() => window.bimcraftMep.state.pts.length)) === 1 && (await runs()).length === nrun, 'and a click there draws and joins nothing');
      await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    // the setting: on = today's behavior
    await page.click('[data-model-layout="split"]').catch(() => {}); await page.waitForTimeout(900);
    ok(await page.evaluate(() => document.querySelectorAll('[data-mep-joinany]').length >= 1), 'Settings > BimCraft has "Join pipes of different systems"');
    ok(await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('bimcraft.mep') || '{}').joinAny !== true; } catch { return true; } }), 'it is off by default');
    await page.evaluate(() => { const c = document.querySelector('[data-mep-joinany]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.mep') || '{}').joinAny === true), 'ticking it stores the choice');
    await click3(flow.at[0], flow.at[1], flow.at[2]);
    await move3(gasP.at[0], gasP.at[1], gasP.at[2]);
    ok(await page.evaluate(() => window.bimcraftMep.state.snapPort?.port.system === 'gas'), 'with it on the gas port is snapped to again (today\'s behavior)');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.evaluate(() => { const c = document.querySelector('[data-mep-joinany]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(600);
  } else ok(false, 'the boiler has a gas port');

  console.log('== draw in 3D: boiler supply → corners → V (up) → radiator flow port');
  await tool('pipe');
  await page.waitForTimeout(300);
  const mark = await page.evaluate(() => window.bimcraftPipes3d.cands().filter((c) => c.cat === 0).length);
  ok(mark >= 6, 'the free ports are candidates to snap to (' + mark + ')');
  await move3(sup.at[0], sup.at[1], sup.at[2]);
  const tag = await page.evaluate(() => document.querySelector('[data-pipe3d-tag]')?.textContent || '');
  ok(/Height/.test(tag), 'the tag at the pointer reads the height and the snap: ' + JSON.stringify(tag));
  await shot('02-hover-port');
  await click3(sup.at[0], sup.at[1], sup.at[2]);
  const took = await page.evaluate(() => ({ size: window.bimcraftMep.state.pipe.size, system: window.bimcraftMep.state.pipe.system, e0: window.bimcraftMep.state.ends[0], pts: window.bimcraftMep.state.pts.length }));
  ok(took.e0?.port === 'supply' && took.pts === 1, 'a click on the port starts the run with its system (' + took.system + ') and size (' + took.size + '), fixed to it', JSON.stringify(took));
  const zr = sup.at[2];
  // two corners on the plane at the run's height (the plan is square to the radiator)
  await click3(sup.at[0] + 1500, sup.at[1], zr);
  await click3(sup.at[0] + 1500, flow.at[1], zr);
  let np = await page.evaluate(() => window.bimcraftMep.state.pts.map((q) => q.map(Math.round)));
  ok(np.length === 3 && np[1][2] === Math.round(zr) && np[2][2] === Math.round(zr), 'two corners on the horizontal plane at the run\'s height', JSON.stringify(np));
  await shot('03-corners');
  // a vertical leg up with V, the pointer sets the height
  const zUp = zr + 900;
  await page.keyboard.press('v');
  ok(await page.evaluate(() => window.bimcraftPipes3d.state.vert), 'V turns the next leg vertical');
  await move3(sup.at[0] + 1500, flow.at[1], zUp);
  await shot('04-vertical-preview');
  await click3(sup.at[0] + 1500, flow.at[1], zUp);
  np = await page.evaluate(() => window.bimcraftMep.state.pts.map((q) => q.map(Math.round)));
  ok(np.length === 4 && Math.abs(np[3][2] - zUp) < 25 && np[3][0] === np[2][0] && np[3][1] === np[2][1], 'the vertical leg: same plan point, new height ' + np[3]?.[2] + ' (wanted ' + Math.round(zUp) + ')', JSON.stringify(np));
  // the radiator's flow port is lower: landing adds the corner and the vertical leg
  const n0 = await nchanges();
  await click3(flow.at[0], flow.at[1], flow.at[2]);
  await settled();
  const R1 = await runs();
  ok(R1.length === 1 && (await nchanges()) === n0 + 1, 'one run, ONE undo step', JSON.stringify(R1.map((r) => r.points.length)));
  ok(R1[0].ends[0]?.port === 'supply' && R1[0].ends[1]?.port === 'flow', 'fixed to both ports', JSON.stringify(R1[0].ends));
  ok(R1[0].points.length >= 6 && R1[0].points.at(-1)[2] === Math.round(flow.at[2] * 10) / 10, 'it ends at the radiator port height with its vertical leg: ' + R1[0].points.map((q) => '(' + q.map(Math.round) + ')').join(' '));
  const conn = await page.evaluate(() => { const Q = window.bimcraftMepEq.state; return [...Q.free].length; });
  await shot('05-run-drawn');

  console.log('== edit: grips');
  await tool('select'); await settled();
  await page.evaluate((guid) => { const A = window.bimcraftMep.api, r = window.bimcraftMep.state.runs.find((x) => x.guid === guid); A.host.select(r.parts.map((p) => A.kb() + p)); }, R1[0].guid);
  await page.waitForTimeout(500);
  let grips = await page.evaluate(() => window.bimcraftPipes3d.gripList()?.map((g) => ({ k: g.k, i: g.i, p: g.p })));
  ok(grips && grips.filter((g) => g.k === 'v').length === R1[0].points.length && grips.some((g) => g.k === 's') && grips.some((g) => g.k === 'h'), 'a picked run shows grips: corners, height handles, one per leg', grips && grips.length);
  await shot('06-grips');
  async function dragGrip(g, to) {
    const a = await page.evaluate((p) => window.bimcraftMep.api.host.view3d().project(p), g.p);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move((a.x + to.x) / 2, (a.y + to.y) / 2, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 4 });
    return a;
  }
  // a corner (the second one: plan point after the first leg) moved 400 in x
  const c1 = grips.find((g) => g.k === 'v' && g.i === 1), e0 = c1.p[2] - R1[0].points[1][2];
  const to1 = await px3(R1[0].points[1][0], R1[0].points[1][1] - 500, R1[0].points[1][2]);
  const nBefore = await nchanges();
  await dragGrip(c1, to1); await shot('07-dragging'); await page.mouse.up(); await settled();
  let R2 = await runs();
  ok(Math.abs(R2[0].points[1][1] - (R1[0].points[1][1] - 500)) < 60 && Math.abs(R2[0].points[1][2] - R1[0].points[1][2]) < 1, 'a corner dragged in the horizontal plane (about 500 mm south): ' + JSON.stringify(R2[0].points[1]), JSON.stringify(R1[0].points[1]));
  ok((await nchanges()) === nBefore + 1, 'ONE undo step for the drag');
  ok(R2[0].ends[0] && R2[0].ends[1], 'both ends still fixed to their ports');
  // a leg slid: re-read grips (the run was rebuilt and re-picked)
  await page.waitForTimeout(400);
  grips = await page.evaluate(() => window.bimcraftPipes3d.gripList()?.map((g) => ({ k: g.k, i: g.i, p: g.p })));
  ok(!!grips, 'the grips are back after the edit');
  if (grips) {
    const pts = R2[0].points;
    const li = pts.findIndex((q, i) => i > 0 && i + 1 < pts.length && Math.hypot(pts[i + 1][0] - q[0], pts[i + 1][1] - q[1]) > 800 && Math.abs(pts[i + 1][2] - q[2]) < 1);
    const sg = grips.find((g) => g.k === 's' && g.i === li);
    ok(!!sg, 'a leg grip for leg ' + li);
    if (sg) {
      const dir = await page.evaluate(([pts, i]) => { const d = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]]; const l = Math.hypot(...d); return [-d[1] / l, d[0] / l]; }, [pts, li]);
      const mid = [(pts[li][0] + pts[li + 1][0]) / 2, (pts[li][1] + pts[li + 1][1]) / 2, pts[li][2]];
      const to = await px3(mid[0] + dir[0] * 300, mid[1] + dir[1] * 300, mid[2]);
      const n1 = await nchanges();
      await dragGrip(sg, to); await page.mouse.up(); await settled();
      const R3 = await runs();
      const moved = Math.hypot(R3[0].points[li][0] - pts[li][0], R3[0].points[li][1] - pts[li][1]);
      ok(moved > 150 && moved < 450 && Math.abs(R3[0].points[li + 1][0] - R3[0].points[li][0] - (pts[li + 1][0] - pts[li][0])) < 1 && (await nchanges()) === n1 + 1, 'a leg slid ' + Math.round(moved) + ' mm sideways; ONE undo step; its length is unchanged');
      await shot('08-slid');
    }
  }
  // the height handle
  await page.waitForTimeout(400);
  grips = await page.evaluate(() => window.bimcraftPipes3d.gripList()?.map((g) => ({ k: g.k, i: g.i, p: g.p })));
  const R4 = await runs();
  if (grips) {
    const hg = grips.find((g) => g.k === 'h' && g.i === 2);
    const cur = R4[0].points[2];
    const to = await px3(cur[0], cur[1], cur[2] + 400);
    await dragGrip(hg, to); await page.mouse.up(); await settled();
    const R5 = await runs();
    ok(R5[0].points[2][2] > cur[2] + 200 && Math.abs(R5[0].points[2][0] - cur[0]) < 1, 'the up/down handle raised the corner to ' + R5[0].points[2][2] + ' (was ' + cur[2] + '), plan point unchanged');
  }
  await shot('09-raised');

  console.log('== an end dragged off its port is released');
  grips = await page.evaluate(() => window.bimcraftPipes3d.gripList()?.map((g) => ({ k: g.k, i: g.i, p: g.p })));
  const R6 = await runs();
  if (grips) {
    const g0 = grips.find((g) => g.k === 'v' && g.i === 0), p0 = R6[0].points[0];
    const to = await px3(p0[0] - 700, p0[1], p0[2]);
    await dragGrip(g0, to); await page.mouse.up(); await settled();
    const R7 = await runs();
    const st = await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
    ok(!R7[0].ends[0] && R7[0].ends[1] && /let go of its port/.test(st), 'the start left the boiler\'s port: released, the radiator end stays fixed; status: ' + st.trim().slice(0, 70));
  }

  console.log('== undo, save, reopen');
  const before = await runs();
  if (PRO) await page.keyboard.press('Control+z'); else await page.click('[data-act="undo"]'); await settled();
  const afterUndo = await runs();
  ok(JSON.stringify(afterUndo[0].points) !== JSON.stringify(before[0].points) && !!afterUndo[0].ends[0], 'Undo puts the end back on its port');
  const saved = await page.evaluate(async () => { const b = window.bimcraftLive.editor.save(); await window.bimcraftLive.open(b, 'pipes3d.ifc'); return b.length; });
  await settled(); await page.waitForTimeout(1500);
  const reopened = await runs();
  ok(saved > 1000 && reopened.length === 1 && JSON.stringify(reopened[0].points) === JSON.stringify(afterUndo[0].points) && reopened[0].ends[0] && reopened[0].ends[1], 'saved and reopened: the same run, points and fixed ends');
  await shot('10-reopened');

  console.log('== connect two ports');
  await page.click('[data-model-layout="split"]').catch(() => {}); await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(900);
  const E2 = await eqs(), b2 = E2.find((e) => e.kind === 'boiler'), r2 = E2.find((e) => e.kind === 'radiator');
  const pa = b2.ports.find((p) => p.name === 'return'), pbb = r2.ports.find((p) => p.name === 'return');
  // piece 4: the boiler's return port names its pipe in Properties; a run started there takes it
  await tool('select'); await settled();
  await page.evaluate((id) => { const A = window.bimcraftMep.api; A.host.select([A.kb() + id]); }, b2.id);
  await page.waitForSelector('[data-mp-eqportmat-return]', { timeout: 10000 }).catch(() => {});
  ok(await page.isVisible('[data-mp-eqportmat-return]'), 'Properties of the boiler: each pipe port has a Pipe material list (the system\'s usual pipe is the first choice)');
  await shot('11a-port-material');
  await page.selectOption('[data-mp-eqportmat-return]', 'copper'); await settled();
  ok(await page.evaluate(() => window.bimcraftMepEq.state.eqs.find((e) => e.kind === 'boiler').portMats?.return === 'copper'), 'copper chosen for the return port');
  await tool('pipe'); await page.waitForTimeout(400);
  // the pipe bar is reachable with the mouse while a piece of equipment's Properties is open (the PRO band used to cut a second line off)
  const reach = (sel) => page.evaluate((sel) => { const b = [...document.querySelectorAll(sel)].find((x) => x.offsetParent !== null || x.getClientRects().length); if (!b) return { ok: false, why: 'none visible' }; const r = b.getBoundingClientRect(), band = (b.closest('.ws-options') || b.closest('[data-modelbar]') || b.parentElement).getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { ok: r.width > 20 && r.height > 8 && r.top >= band.top - 1 && r.bottom <= band.bottom + 1 && (top === b || b.contains(top)), r: [Math.round(r.top), Math.round(r.bottom)], band: [Math.round(band.top), Math.round(band.bottom)] }; }, sel);
  for (const [w, h] of PRO ? [[1440, 900], [1280, 800]] : [[1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
    const rv = await reach('[data-mep-vert]'), rc = await reach('[data-mep-conn]');
    ok(rv.ok && rc.ok, 'with the boiler picked and Pipe on, Vertical and Connect ports are visible and clickable at ' + w + ' px' + (PRO ? ' (PRO)' : ''), JSON.stringify([rv, rc]));
    if (w === 1280) await shot('11b-bar-1280');
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(900);
  await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(900);
  try { await page.locator('[data-mep-conn]:visible').first().click({ timeout: 8000 }); } catch (e) {   // a real click on the button
    const d = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-mep-conn]')].filter((x) => x.getClientRects().length)[0]; if (!b) return 'none'; const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return JSON.stringify({ r: [r.left, r.top, r.width, r.height], over: t && (t.tagName + '.' + t.className + ' ' + (t.closest('[class]')?.className || '')).slice(0, 120), win: [innerWidth, innerHeight] }); });
    console.log('       click blocked: ' + d); throw e;
  }
  ok(await page.evaluate(() => window.bimcraftPipes3d.state.conn), 'a mouse click on Connect ports turns it on');
  await page.locator('[data-mep-conn]:visible').first().click();
  ok(await page.evaluate(() => !window.bimcraftPipes3d.state.conn), 'and the next click turns it off');
  await page.keyboard.press('c');
  const cdiag = await page.evaluate(() => ({ n: document.querySelectorAll('[data-mep-conn]').length, pressed: [...document.querySelectorAll('[data-mep-conn]')].map((b) => b.getAttribute('aria-pressed')), conn: window.bimcraftPipes3d.state.conn, tool: window.bimcraftMep.api.S.tool, pts: window.bimcraftMep.state.pts.length, ws: window.bimcraftMep.api.root.classList.contains('ws-active') }));
  ok(cdiag.conn && cdiag.pressed.every((x) => x === 'true'), 'C turns Connect ports on (the button shows it pressed)', JSON.stringify(cdiag));
  await click3(pa.at[0], pa.at[1], pa.at[2]);
  await move3(pbb.at[0], pbb.at[1], pbb.at[2]);
  await shot('11-connect-second');
  await click3(pbb.at[0], pbb.at[1], pbb.at[2]);
  await page.waitForTimeout(500);
  const found = await page.evaluate(() => ({ st: document.querySelector('[data-status]')?.textContent || '', plan: !!window.bimcraftPipes3d.state.plan, n: window.bimcraftPipes3d.state.plan?.points.length }));
  ok(found.plan && /Route proposed/.test(found.st), 'two clicks propose a route (' + found.n + ' points): ' + found.st.trim().slice(0, 70));
  const pr = await page.evaluate(() => { const p = window.bimcraftPipes3d.state.plan; return p && { lowest: p.lowest, highest: p.highest, clearance: p.clearance, within: p.within, zs: p.points.map((q) => Math.round(q[2])), len: Math.round(p.length), xs: p.points.map((q) => Math.round(q[0])) }; });
  ok(pr && pr.lowest >= pr.clearance - 0.5 && pr.highest <= 3000 - pr.clearance && pr.within === 'near-ports', 'the proposed route stays off the floor: its lowest point is ' + (pr && Math.round(pr.lowest)) + ' mm (body bottom at least 25 mm above the floor plane), highest ' + (pr && Math.round(pr.highest)) + ', heights ' + (pr && pr.zs.join(',')));
  ok(pr && Math.max(...pr.xs) < 10000, 'and it does not wander off: it is ' + (pr && pr.len) + ' mm long');
  await shot('12-connect-preview');
  const nr = (await runs()).length, nc0 = await nchanges();
  await page.keyboard.press('Enter'); await settled();
  const R9 = await runs();
  ok(nr === 1 && R9.length === 2 && (await nchanges()) === nc0 + 1, 'Enter draws it: a second run, ONE undo step');
  ok(R9[1] && R9[1].mat === 'copper' && R9[0].mat !== 'copper', 'the run started on that port takes its material (copper); the other run keeps the usual one (' + R9[0]?.mat + ')');
  ok(R9[1] && R9[1].ends[0]?.port === 'return' && R9[1].ends[1]?.port === 'return' && R9[1].points.length >= 4, 'fixed to both return ports, with its own corners: ' + JSON.stringify(R9[1]?.points.map((q) => q.map(Math.round))));
  await shot('13-connected');
  // a refused proposal draws nothing
  await page.keyboard.press('c');
  await page.keyboard.press('Escape');
  ok((await runs()).length === 2, 'Esc leaves the model as it was');
  const bad = problems.filter((p) => !/favicon|manifest|Failed to load resource|ERR_/.test(p));
  ok(bad.length === 0, 'no console errors', bad.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
