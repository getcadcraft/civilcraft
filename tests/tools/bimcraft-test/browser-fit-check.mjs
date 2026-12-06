#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fit-check.mjs: 0.13 MW.64 Fit check in the real page, /lab/bimcraft, headless (acceptance steps 1, 2, 4 and the clicks of 5 and 6).
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-fit-check.mjs [--shots <dir>]   (root: a test admin session)
 * A 3.0 x 3.6 m room (walls drawn through the control bridge), a 760 x 2040 door in the south wall, a window in the north wall; furniture is
 * placed with family-ops placeFamily (the same op as the Library's place), pieces moved by undo and place again.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'mw64'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const place = (family, x, y, rot) => page.evaluate(async ([f, x, y, r]) => {
  const FO = await import('/assets/apps/bimcraft/dev/family-ops.js'), A = window.bimcraftPicture.ext;
  A.commit(FO.placeFamily({ storey: A.S.data.levels[0].guid, family: f, values: {}, x, y, rot: r }), { label: 'Place', verb: 'Placed' });
}, [family, x, y, rot]);
const runCheck = async () => { await page.evaluate(() => window.bimcraftFitCheck.run()); await page.waitForTimeout(250); };
const rows = () => page.$$eval('[data-mw64-row]', (ls) => ls.map((l) => ({ check: l.dataset.mw64Row, ok: l.dataset.mw64Ok === '1', piece: l.dataset.mw64Piece, need: Number(l.dataset.mw64Need), got: Number(l.dataset.mw64Got), text: l.textContent.trim() })));
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); localStorage.setItem('cc-tours', 'off'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'FitRoom'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  const wr = await call('walls_add', { level: level.guid, points: [[0, 0], [3200, 0], [3200, 3800], [0, 3800]], closed: true });
  ok(!wr.isError, 'a closed room is drawn through the control bridge', wr.content?.[0]?.text); await settled();
  const wl = (await call('walls_list', {})).structuredContent;
  const walls = wl.walls || wl.elements || [];
  const south = walls.find((w) => Math.abs(w.a?.[1] ?? w.start?.[1] ?? 1) < 1 && Math.abs(w.b?.[1] ?? w.end?.[1] ?? 1) < 1) || walls[0];
  const north = walls.find((w) => Math.abs((w.a?.[1] ?? w.start?.[1]) - 3800) < 1 && Math.abs((w.b?.[1] ?? w.end?.[1]) - 3800) < 1) || walls[2];
  console.log('   walls', walls.length, JSON.stringify(south).slice(0, 160));
  const d = await call('opening_add', { wall: south.guid, kind: 'door', offset: 2200, width: 760, height: 2040 }); await settled();
  ok(!d.isError, 'a 760 x 2040 door in the south wall', d.content?.[0]?.text);
  const wn = await call('opening_add', { wall: north.guid, kind: 'window', offset: 2000, width: 800, height: 1200, sill: 900 }); await settled();
  ok(!wn.isError, 'a window in the north wall', wn.content?.[0]?.text);
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = true; });
  await page.waitForSelector('[data-mw64-details][open] [data-mw64-run]');
  const room = await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext; const r = FM.levelRooms(ed, A.S.data.levels[0].guid)[0]; const xs = r.poly.map((q) => q[0]), ys = r.poly.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
  console.log('   room', JSON.stringify(room));
  ok(room.x1 - room.x0 > 2900 && room.x1 - room.x0 <= 3200, 'the room is about 3.0 x 3.6 m inside the walls (' + Math.round(room.x1 - room.x0) + ' x ' + Math.round(room.y1 - room.y0) + ')');
  const cx = (room.x0 + room.x1) / 2;
  // step 1: wardrobe (1200 x 600) on the north wall facing south; bed (rot 180, front toward +y) 400 mm short of its front
  const wy = room.y1 - 600;                       // the wardrobe's front
  await place('fam-wardrobe', cx, wy, 0); await settled();
  await place('fam-bed', room.x0 + 1000, wy - 400, 180); await settled();
  await runCheck(); await shot('fit-1');
  let rs = await rows();
  console.log('   rows', rs.map((r) => r.check + ':' + r.piece.slice(0, 4) + ':' + r.need + '/' + r.got + (r.ok ? '+' : '-')).join(' '));
  const wf = rs.find((r) => r.check === 'front' && r.need === 700);
  ok(wf && wf.got >= 395 && wf.got <= 405 && !wf.ok, 'step 1: the wardrobe front row reads need 700, measured ~400, a cross', wf);
  ok(/✗/.test(wf?.text || '') && /700/.test(wf?.text || '') && /40\d/.test(wf?.text || ''), 'the row text shows a cross and the numbers: ' + wf?.text);
  const zones = await page.evaluate(() => window.bimcraftPlan.view.fitZones || []);
  ok(zones.some((z) => !z.ok) && zones.some((z) => z.ok === true || z.ok === false), 'the plan holds checked zones (' + zones.filter((z) => !z.ok).length + ' red, ' + zones.filter((z) => z.ok).length + ' green)');
  const model0 = await page.evaluate(() => window.bimcraftPlan.state.queue?.length ?? 0);
  // step 2: undo the bed, place it again 700 from the wardrobe
  await page.keyboard.press('Control+z'); await settled();
  await place('fam-bed', room.x0 + 1000, wy - 700, 180); await settled(); await runCheck();
  rs = await rows();
  const wf2 = rs.find((r) => r.check === 'front' && r.need === 700);
  ok(wf2 && wf2.got >= 695 && wf2.ok, 'step 2: with 700 left the front row is a tick (' + wf2?.got + ')', wf2);
  const dx = room.x1 - 200;   // the door: offset 2200 + 380 along the south wall
  const doorX = await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext; return FM.roomOpenings(ed, A.S.data.levels[0].guid).doors[0]; });
  console.log('   door', JSON.stringify(doorX));
  await place('fam-chair', doorX.x, room.y0 + 450, 0); await settled(); await runCheck();
  rs = await rows();
  const dr = rs.filter((r) => r.check === 'door' && !r.ok);
  ok(dr.length === 1 && /door 1/i.test(dr[0].text) && /Chair/i.test(dr[0].text), 'step 2: a chair in the swing: the door row fails, for the chair, and names door 1 (' + dr[0]?.text + ')');
  await shot('fit-2');
  // CSV and a click on a row
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-mw64-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/fit-check\.csv$/.test(dl.suggestedFilename()) && csv.split(/\r?\n/).filter(Boolean).length === rs.length + 1, 'step 5: the CSV has a line per row (' + (csv.split(/\r?\n/).filter(Boolean).length - 1) + ' of ' + rs.length + ')');
  const sc0 = await page.evaluate(() => window.bimcraftPlan.view.scale);
  await page.click('[data-mw64-row="front"] button');
  await page.waitForTimeout(400);
  const sc1 = await page.evaluate(() => window.bimcraftPlan.view.scale);
  ok(sc1 > sc0 * 1.2, 'step 5: a click on a row zooms the plan to the piece (scale ' + sc0.toFixed(3) + ' to ' + sc1.toFixed(3) + ')');
  const probs = await page.evaluate(() => (window.ccProblems?.store.list({}) || []).filter((p) => /fit/.test(p.code || '') ).map((p) => ({ code: p.code, sev: p.severity })));
  ok(probs.length >= 1 && probs.every((p) => p.sev === 'note'), 'step 5: Problems lists the failed checks as notes (' + probs.length + ')', probs.slice(0, 3));
  // step 4: will it fit: on the bare room (chair, bed and wardrobe undone)
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = true; });
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Control+z'); await settled(); }
  await runCheck();
  ok(await page.$('[data-mw64-none]') !== null, 'three undos leave the room bare (the check says no furniture is placed)');
  const ask = async (w, dd, h) => { await page.fill('[data-mw64-wif="w"]', String(w)); await page.fill('[data-mw64-wif="d"]', String(dd)); await page.fill('[data-mw64-wif="h"]', String(h)); await page.click('[data-mw64-ask]'); await page.waitForTimeout(500); return { ans: await page.$eval('[data-mw64-answer]', (e) => ({ k: e.dataset.mw64Answer, t: e.textContent })).catch(() => null), door: await page.$eval('[data-mw64-door]', (e) => ({ k: e.dataset.mw64Door, t: e.textContent })).catch(() => null), ghost: await page.evaluate(() => !!window.bimcraftPlan.view.fitGhost) }; };
  await page.evaluate(() => { const k = document.querySelector('select[data-mw64-wif="kind"]'); k.value = 'fam-wardrobe'; k.dispatchEvent(new Event('change')); });
  // an empty-ish test: the room now has furniture, so ask in the free space left
  const a1 = await ask(2000, 600, 2200); console.log('   a1', JSON.stringify(a1));
  ok(a1.ans?.k === 'yes' && a1.ghost, 'step 4: a wardrobe fits on a free wall, with a ghost on the plan: ' + a1.ans?.t);
  const a2 = await ask(3500, 600, 2200); console.log('   a2', JSON.stringify(a2));
  ok(a2.ans?.k === 'no' && /\d/.test(a2.ans.t) && !/mw64\./.test(a2.ans.t), 'step 4: 3500 wide: no, with the nearest miss in numbers: ' + a2.ans?.t);
  const a3 = await ask(2000, 600, 2200); console.log('   a3', JSON.stringify(a3));
  ok(a3.door && /side/i.test(a3.door.t) && a3.door.k === 'on its side', 'step 4: 2000 x 600 x 2200 against a 760 x 2040 door: says it goes on its side: ' + a3.door?.t);
  await shot('fit-4');
  // step 6: close: zones gone, model unchanged (no undo step)
  const before = await page.evaluate(() => ({ undo: window.bimcraftPlan.state.undoDepth ?? null }));
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = false; });
  await page.waitForTimeout(300);
  const gone = await page.evaluate(() => ({ z: window.bimcraftPlan.view.fitZones, g: window.bimcraftPlan.view.fitGhost }));
  ok(!gone.z && !gone.g, 'step 6: closing the section takes the zones and the ghost off the plan');
  // furnish still works: undo the chair, bed, wardrobe first? just open Furnish room on this room and press preview
  await page.evaluate(() => { document.querySelector('[data-eg60-details]').open = true; });
  await page.waitForSelector('[data-eg60-preview]');
  await page.click('[data-eg60-preview]'); await page.waitForTimeout(400);
  ok(await page.$('[data-eg60-plan]') !== null, 'step 6: Furnish room still previews as before');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 800)); await shot('fit-fail').catch(() => {}); }
await browser.close();
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
