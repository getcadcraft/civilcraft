#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-family-script.mjs — MW.1030 in the real /lab page: connectors declared by a script (Lua and Python) and the sealed build.
 *   tools/gpu-remote/run.sh --session mw1030 --lab -- tools/bimcraft-test/browser-family-connectors.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = 'tmp/mw1030';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const screen = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await screen(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const els = () => page.evaluate(() => window.bimcraftFamilies.state.elements.map((e) => ({ id: e.id, guid: e.guid, typeId: e.typeId, x: e.x, y: e.y, values: e.values })));
const el = async (guid) => (await els()).find((e) => e.guid === guid);
const pick = async (guid) => { const e = await el(guid); await page.evaluate((id) => { window.bimcraftVis.pick([]); window.bimcraftVis.pick([window.bimcraftRes.api.kb() + id]); }, e.id); await page.waitForSelector('[data-mp-script="width"]', { timeout: 20000 }); };
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false);
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); localStorage.setItem('cc-addons:bimcraft', JSON.stringify({ off: {}, on: { python: true } })); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  const runnerUp = await page.waitForFunction(() => typeof window.ccScriptRun === 'function', null, { timeout: 90000 }).then(() => true, () => false);   // the add-ons load one after another
  ok(runnerUp, 'with the scripting add-on on, the app has its script runner', runnerUp ? '' : await page.evaluate(() => ({ loader: !!window.ccAddons, python: window.ccAddons?.list().find((x) => x.id === 'python'), n: window.ccAddons?.list().length })));
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Scripts'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);


  // what the page itself holds: the placed element's ports read straight from the model, and a family's kept builds
  const lib = async () => 1;
  const ports = (guid) => page.evaluate((g) => {
    const e = window.bimcraftRes.api.ed(), W = e.W, api = e.api, mid = e.mid;
    const get = (id) => api.GetLine(mid, id, false);
    const ids = (t) => { const v = api.GetLineIDsWithType(mid, t), o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); return o; };
    const prod = ids(W.IFCFURNITURE).concat(ids(W.IFCBUILDINGELEMENTPROXY), ids(W.IFCFURNISHINGELEMENT)).find((id) => get(id)?.GlobalId?.value === g);
    const port = new Set(ids(W.IFCDISTRIBUTIONPORT));
    const mine = [];
    for (const rid of ids(W.IFCRELNESTS)) { const r = get(rid); if (r?.RelatingObject?.value === prod) for (const h of r.RelatedObjects || []) if (port.has(h.value)) mine.push(h.value); }
    const out = [];
    for (const p of mine) {
      const line = get(p), pl = get(line.ObjectPlacement.value), loc = get(get(pl.RelativePlacement.value).Location.value);
      const rec = { at: loc.Coordinates.map((x) => Math.round(x.value * 1e4) / 1e4), name: line.Name?.value, flow: line.FlowDirection?.value };
      for (const rid of ids(W.IFCRELDEFINESBYPROPERTIES)) {
        const r = get(rid); if (!(r.RelatedObjects || []).some((o) => o.value === p)) continue;
        const ps = get(r.RelatingPropertyDefinition.value);
        for (const h of ps.HasProperties || []) { const pr = get(h.value); rec[pr.Name.value] = pr.NominalValue?.value; }
      }
      out.push(rec);
    }
    return out.sort((a, b) => (a.Key < b.Key ? -1 : 1));
  }, guid);
  const builtX = (key, values) => page.evaluate(([k]) => { const fam = window.bimcraftFamilies.state.fams.find((f) => f.key === k)?.fam; const b = fam?.script?.builds ? Object.values(fam.script.builds) : []; return b.map((x) => x.solids.map((s) => s.x1).join('/')).sort(); }, [key, values]);
  const newFamily = async (name, lang, text) => {
    await page.evaluate(() => window.bimcraftFamilies.api.openList());
    await page.click('[data-famlist-new]');
    await page.fill('[data-fam-newnm]', name);
    await page.selectOption('[data-fam-newkind]', 'furniture').catch(() => {});
    await page.click('[data-fam-newok]');
    await page.waitForSelector('[data-fam-editor]');
    const key = await page.getAttribute('[data-fam-editor]', 'data-fam-editor');
    await page.click('[data-fe-tab="script"]');
    await page.click(lang === 'lua' ? '[data-fe-scriptstart]' : '[data-fe-scriptstartpy]');
    await until(() => !!document.querySelector('[data-fe-script]'));
    await page.fill('[data-fe-script]', text);
    await page.click('[data-fe-scriptrun]');
    return key;
  };
  const builtOk = (n) => until((n) => /Built: \d+ parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || ''), n);
  const saveClose = async () => { await page.click('[data-fe-save]'); const r = await until(() => !document.querySelector('[data-fam-editor]')); await settled(); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); return r; };
  const place = async (key, x, y) => { await page.evaluate((k) => window.bimcraftFamilies.api.startPlace(k), key); await page.waitForTimeout(400); await planClick(x, y); await settled(); await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]').catch(() => {}); };
  await lib();

  const FAN = (c) => `${c}input width = 800 in 500..1500
${c}input depth = 400 in 300..700
${c}connector supply pipe chw at (0, depth / 2, 150) toward -x size 20 in "Supply"
${c}connector ret pipe chw at (0, depth / 2 + 200, 150) toward -x size 20 out
${c}handle width at (width, 0, 300) along x
`;
  const LUA_FAN = FAN('-- ') + 'box(0, 0, 0, width, depth, 600)\n', PY_FAN = FAN('# ') + 'box(0, 0, 0, width, depth, 600)\n';

  console.log('== 1. Lua fan coil with two connector lines');
  const key = await newFamily('Fan coil', 'lua', LUA_FAN);
  ok(await builtOk(), 'the script builds', await page.textContent('[data-fe-err]'));
  ok(await saveClose(), 'saved');
  await place(key, 2000, 1000);
  const f1 = (await els())[0];
  ok(!!f1, 'one fan coil placed');
  let pt = await ports(f1.guid);
  console.log('   ports', JSON.stringify(pt));
  ok(pt.length === 2 && pt[0].Key === 'ret' && pt[1].Key === 'supply', 'the placed element has two connectors (ports)', pt);
  const sup = () => pt.find((p) => p.Key === 'supply'), ret = () => pt.find((p) => p.Key === 'ret');
  ok(Number(sup().Size) > 0 && sup().System === 'chw' && sup().Flow === 'in' && ret().Flow === 'out' && ret().System === 'chw', 'size, system and flow as declared', pt);
  ok(sup().at[0] === 0 && sup().at[1] === 200 && sup().at[2] === 150 && ret().at[1] === 400, 'each is where the expressions say at depth 400', pt);

  console.log('== 2. depth in Properties, the width handle, one Undo each');
  await pick(f1.guid);
  await page.fill('[data-mp-script="depth"]', '500'); await page.press('[data-mp-script="depth"]', 'Tab');
  ok(await until((id) => window.bimcraftFamilies.state.elements.find((e) => e.guid === id)?.values.depth === 500, f1.guid), 'depth is 500');
  await settled();
  pt = await ports(f1.guid);
  ok(sup().at[1] === 250 && ret().at[1] === 450, 'the connectors moved with the depth', pt);
  await undo();
  pt = await ports(f1.guid);
  ok((await el(f1.guid)).values.depth === 400 && sup().at[1] === 200, 'one Undo puts the depth and the connectors back', pt);
  await pick(f1.guid);
  const [hx, hy] = await screen(f1.x + 800, f1.y), [tx, ty] = await screen(f1.x + 1200, f1.y);
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move((hx + tx) / 2, hy, { steps: 5 }); await page.mouse.move(tx, ty, { steps: 5 }); await page.mouse.up();
  ok(await until((g) => Math.abs((window.bimcraftFamilies.state.elements.find((e) => e.guid === g)?.values.width || 0) - 1200) < 40, f1.guid), 'dragging the width handle changes the width', (await el(f1.guid))?.values);
  await settled();
  pt = await ports(f1.guid);
  ok(pt.length === 2 && sup().at[1] === 200 && sup().at[0] === 0, 'the connectors are still where the expressions say', pt);
  await undo();
  ok((await el(f1.guid)).values.width === 800, 'one Undo restores the width');
  await shot('1-fan');

  console.log('== 3. a pipe run from the supply connector');
  try {
    await page.evaluate(() => window.bimcraftMep.api.setTool('pipe')); await page.waitForTimeout(500);
    let fix = await page.evaluate(() => window.bimcraftMep.state.fix.map((q) => ({ id: q.id, key: q.key, p: q.p, system: q.system, size: q.size, domain: q.domain, connected: q.connected })));
    console.log('   fixture ports', JSON.stringify(fix));
    const sp = fix.find((q) => q.key === 'supply' && Math.abs(q.p[1] - 200 - f1.y) < 2) || fix.find((q) => q.key === 'supply');
    ok(!!sp && Math.round(sp.size) === 20 && sp.system === 'chw', 'the app lists the supply connector with size 20 and its system', fix);
    const [px, py] = await screen(sp.p[0], sp.p[1]);
    await page.mouse.move(px + 3, py + 2, { steps: 3 }); await page.waitForTimeout(250);
    const hov = await page.evaluate(() => ({ snap: !!window.bimcraftMep.state.snapRun, kind: window.bimcraftMep.state.snapRun?.port?.key }));
    await page.mouse.click(px + 3, py + 2); await page.waitForTimeout(300);
    const took = await page.evaluate(() => ({ size: window.bimcraftMep.state.pipe.size, system: window.bimcraftMep.state.pipe.system, pts: window.bimcraftMep.state.pts.length, p0: window.bimcraftMep.state.pts[0] }));
    console.log('   hover', JSON.stringify(hov), 'took', JSON.stringify(took));
    ok(hov.snap && ['supply', 'ret'].includes(hov.kind), 'the pointer near a connector snaps to it (the plan fans the marks of one piece apart, so it may be the other one)', hov);
    ok(took.pts === 1 && took.system === 'chw' && fix.some((q) => q.key === hov.kind && Math.abs(took.p0[0] - q.p[0]) < 2 && Math.abs(took.p0[1] - q.p[1]) < 2), 'the run starts at the connector with its system (' + took.system + ') and the pipe size nearest 20 mm (' + took.size + ')', took);
    await shot('2-pipe');
  } catch (e) { ok(false, 'pipe run: ' + e.message.split('\n')[0]); }
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]').catch(() => {});

  console.log('== 4. bad lines: refused with the line, nothing placed');
  const base = LUA_FAN.split('\n').slice(0, 5).join('\n') + '\n';
  const bads = [['an unknown kind wire', '-- connector w1 wire s at (0,0,0) toward -x size 20'], ['toward up', '-- connector w1 pipe s at (0,0,0) toward up size 20'], ['a place naming a missing input', '-- connector w1 pipe s at (0,height,0) toward -x size 20']];
  bads.push(['a 25th connector', Array.from({ length: 23 }, (_, i) => '-- connector k' + i + ' pipe s at (0,0,0) toward +z size 20').join('\n') + '\n-- connector kz pipe s at (0,0,0) toward +z size 20']);
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-new]');
  await page.fill('[data-fam-newnm]', 'Bad lines');
  await page.click('[data-fam-newok]');
  await page.waitForSelector('[data-fam-editor]');
  await page.click('[data-fe-tab="script"]'); await page.click('[data-fe-scriptstart]');
  await until(() => !!document.querySelector('[data-fe-script]'));
  const before = (await els()).length;
  for (const [what, line] of bads) {
    await page.fill('[data-fe-script]', base + line + '\nbox(0,0,0,100,100,100)\n');
    await page.click('[data-fe-scriptrun]');
    const want = what === 'a 25th connector' ? 5 + 24 : 6;   // lines: 2 inputs + 2 connectors + handle = 5; the bad line is the next (the 25th counts the 2 above)
    const got = await until(() => /^Line \d+:/.test(document.querySelector('[data-fe-err]')?.textContent || ''));
    const txt = await page.textContent('[data-fe-err]');
    ok(got && (what !== 'a 25th connector' ? new RegExp('^Line ' + want + ':').test(txt) : /^Line \d+:/.test(txt)), 'refused with its line: ' + what + ' → ' + txt);
  }
  await page.click('[data-fe-cancel]');
  await settled();
  ok((await els()).length === before, 'nothing placed');

  console.log('== 5. the same two lines in Python');
  const pkey = await newFamily('Py fan coil', 'python', PY_FAN);
  ok(await page.waitForFunction(() => /Built: \d+ parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || ''), null, { timeout: 100000 }).then(() => true, () => false), 'the Python script builds', await page.textContent('[data-fe-err]'));
  ok(await saveClose(), 'saved');
  await place(pkey, 5000, 1000);
  const f2 = (await els()).find((e) => e.guid !== f1.guid);
  pt = await ports(f2.guid);
  ok(pt.length === 2 && sup().at[1] === 200 && ret().at[1] === 400 && sup().System === 'chw', 'the same connectors', pt);

  console.log('== 6. sealed Lua');
  const RAND_LUA = '-- input depth = 300 in 200..600\nbox(0, 0, 0, 600 + math.random(1, 300), depth, 100)\n';
  const rk = await newFamily('Random Lua', 'lua', RAND_LUA);
  ok(await builtOk(), 'the random-width script builds', await page.textContent('[data-fe-err]'));
  ok(await saveClose(), 'saved');
  const w1 = await builtX(rk, {});
  console.log('   widths', JSON.stringify(w1));
  ok(w1.length === 1 && w1[0] === '853', 'the width is the figure the Node test fixes (853)', w1);
  const t0 = await newFamily('Clock Lua', 'lua', 'local n = os.time()\nbox(0, 0, 0, 100, 100, 100)\n');
  ok(await until(() => /os\.time is not available here/.test(document.querySelector('[data-fe-err]')?.textContent || '')), 'os.time stops the build with its message', await page.textContent('[data-fe-err]'));
  ok(/Line 1:/.test(await page.textContent('[data-fe-err]')), 'and the line');
  await page.click('[data-fe-cancel]'); await settled();

  console.log('== 7. a panel-style run is not sealed');
  const live = await page.evaluate(async () => {
    const run = async () => { const r = await window.ccScriptRun({ lang: 'lua', source: 'print(os.time(), math.random())', file: 'x.lua', offset: 0, budget: 1e6, timeMs: 20000 }); return r.out; };
    const a = await run(), b = await run();
    return { a, b };
  });
  console.log('   live', JSON.stringify(live));
  ok(/^\d{10}\t/.test(live.a) && /^\d{10}\t/.test(live.b), 'os.time works in an unsealed run (the scripting panel path is the same engine)');

  console.log('== 8. reload: the same width, Python too');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.ccScriptRun === 'function', null, { timeout: 90000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Scripts2'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await lib();
  const rk2 = await newFamily('Random Lua', 'lua', RAND_LUA);
  ok(await builtOk(), 'run again after the reload');
  ok(await saveClose(), 'saved');
  const w3 = await builtX(rk2, {});
  ok(JSON.stringify(w3) === JSON.stringify(w1), 'the same width after the reload', [w1, w3]);
  const RAND_PY = '-- input depth = 300 in 200..600\n'.replace('--', '#') + 'import random, time\nbox(0, 0, 0, 600 + random.randint(1, 300) + (time.time() - 946684800), depth, 100)\n';
  const pk = await newFamily('Random Py', 'python', RAND_PY);
  ok(await page.waitForFunction(() => /Built: \d+ parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || ''), null, { timeout: 100000 }).then(() => true, () => false), 'the Python random script builds', await page.textContent('[data-fe-err]'));
  ok(await saveClose(), 'saved');
  const p1 = await builtX(pk, {});
  console.log('   python width', JSON.stringify(p1));
  ok(p1.length === 1 && Number.isInteger(Number(p1[0])), 'time.time() read the fixed instant (the width is a whole number)', p1);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.ccScriptRun === 'function', null, { timeout: 90000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Scripts3'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await lib();
  const pk2 = await newFamily('Random Py', 'python', RAND_PY);
  ok(await page.waitForFunction(() => /Built: \d+ parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || ''), null, { timeout: 100000 }).then(() => true, () => false), 'the Python script runs again after a reload');
  ok(await saveClose(), 'saved');
  const p2 = await builtX(pk2, {});
  ok(JSON.stringify(p1) === JSON.stringify(p2), 'Python: the same solids after the reload', [p1, p2]);
  console.log('machine: ' + await machine(page));
} catch (e) {
  ok(false, 'run stopped: ' + e.message.split('\n')[0]);
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 5));
await browser.close();
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
