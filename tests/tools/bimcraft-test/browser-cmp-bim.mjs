#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmp-bim.mjs — DC.123 (0.12 comparison build, lane bim): family categories and hosting, in the lab, headless, real clicks.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/bimcraft-test/browser-cmp-bim.mjs [--row DC.123] [--only a,b,c] [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session bimcat). Fails on any console error.
 *   a   categories: New family lists the built-in categories, a Lighting family is made, the family dialog and the browser show its category and IFC class,
 *       the families list filters by category, the family schedule is saved
 *   b   hosting at placement: Place family, the mode button and the H key cycle face / level / vertical / free, a lamp goes to the ceiling, an outlet
 *       onto a wall face, a desk onto the floor; Properties say what each is attached to
 *   c   a host that moves: the wall is moved, the outlet follows; Pick new host moves the desk from the floor to the wall face and back
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? process.argv[oi + 1].split(',') : null;
const ri = process.argv.indexOf('--row');
if (ri > 0 && !/^DC\.123$/i.test(process.argv[ri + 1] || '')) { console.log('no such row in this test: ' + process.argv[ri + 1]); process.exit(0); }
const want = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimcat'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 16).join(' | ')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
async function newBuilding(name, n = 1, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', String(n));
  await page.fill('[data-new-height]', h + ' mm');
  await page.click('[data-new-ok]');
  await waitStatus(new RegExp('^New building ' + name));
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const room = async (x0, y0, x1, y1) => { await page.click('[data-mtool="wall"]'); await planClick(x0, y0); await planClick(x1, y0); await planClick(x1, y1); await planClick(x0, y1); await planClick(x0, y0); await page.keyboard.press('Escape'); await settled(); };
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
const fams = () => page.evaluate(() => window.bimcraftFamilies.state.fams.map((f) => ({ key: f.key, name: f.name, source: f.source, count: f.count, sizes: f.sizes.map((z) => ({ name: z.name, guid: z.guid, count: z.count, values: z.values })), solids: f.fam?.solids?.length || 0, params: (f.fam?.params || []).map((p) => p.key) })));
const famBy = async (key) => (await fams()).find((f) => f.key === key);
const ops = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, id: o.id, family: o.family, typeId: o.typeId, w: Math.round(o.width) })));
const buildMenu = async () => { if (!(await page.$('[data-res-tools][open]'))) await page.click('[data-res-tools] > summary'); };
const pickKeys = async (ids) => page.evaluate((list) => { const kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick(list.map((i) => kb + i)); }, ids);
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); };

try {
  // ============================================================================================ a: categories
  if (want('a')) {
    console.log('== a: family categories');
    await fresh();
    await newBuilding('Categories');
    await room(0, 0, 8000, 6000);
    await page.evaluate(() => window.bimcraftFamilies.api.openNew());
    await page.waitForSelector('[data-fam-newdlg][open]');
    const opts = await page.$$eval('[data-fam-newkind] option', (o) => o.map((x) => x.value));
    ok(opts.length >= 20 && ['generic', 'door', 'window', 'furniture', 'lighting', 'electrical_fixture', 'structural_column', 'planting', 'signage'].every((k) => opts.includes(k)), 'New family offers the category list (' + opts.length + ')', opts.join());
    ok(/^Generic model$/.test(await page.$eval('[data-fam-newkind] option[value="generic"]', (o) => o.textContent)), 'its words come from the text keys');
    await page.fill('[data-fam-newnm]', 'Lamp');
    await page.selectOption('[data-fam-newkind]', 'lighting');
    await page.click('[data-fam-newok]');
    await page.waitForSelector('[data-fam-editor][open]', { timeout: 30000 });
    await page.click('[data-fe-cancel]');
    await settled();
    let f = (await fams()).find((x) => x.name === 'Lamp');
    ok(f, 'the Lighting family "Lamp" is made');
    const cat = await page.evaluate((k) => window.bimcraftFamilies.state.fams.find((x) => x.key === k)?.category, f.key);
    ok(cat === 'lighting', 'readFamilies says it is a Lighting family', String(cat));
    await page.evaluate((k) => window.bimcraftFamilies.api.openFamily(k), f.key);
    await page.waitForSelector('[data-fam-dialog][open]');
    const line = await page.textContent('[data-fam-cat]');
    ok(/Lighting fixtures/.test(line) && /IfcLightFixture/.test(line), 'the family dialog names its category and the IFC class it is written as', line);
    await shot(page, 'a-01-dialog');
    await page.click('[data-fam-dialog] button[value="close"]');
    // a second family in another category, then the list filter
    await page.evaluate(() => window.bimcraftFamilies.api.openNew());
    await page.waitForSelector('[data-fam-newdlg][open]');
    await page.fill('[data-fam-newnm]', 'Post');
    await page.selectOption('[data-fam-newkind]', 'structural_column');
    await page.click('[data-fam-newok]');
    await page.waitForSelector('[data-fam-editor][open]', { timeout: 30000 });
    await page.click('[data-fe-cancel]');
    await settled();
    await page.click('[data-pb-group="families"] > summary').catch(() => {});
    const heads = await page.$$eval('[data-pb-group="families"] [data-pb-cat]', (e) => e.map((x) => x.textContent));
    ok(heads.includes('Lighting fixtures') && heads.includes('Structural columns'), 'the project browser groups families by category', heads.join());
    await page.evaluate(() => window.bimcraftFamilies.api.openList());
    await page.waitForSelector('[data-famlist-dialog][open]');
    const rows0 = (await page.$$('[data-famlist-row]')).length;
    await page.selectOption('[data-famlist-catfilter]', 'lighting');
    await page.waitForFunction(() => document.querySelectorAll('[data-famlist-row]').length === 1);
    ok(rows0 >= 2, 'the families list filters by category: ' + rows0 + ' rows, then one');
    await page.selectOption('[data-famlist-catfilter]', '');
    await page.keyboard.press('Escape');
    // a placed one in the schedule
    await page.evaluate((k) => { window.bimcraftFamilies.api.startPlace(k); }, f.key);
    await page.waitForSelector('[data-mopts="family"]:not([hidden])');
    await planClick(2000, 2000); await settled();
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.bimcraftFamilies.api.openList());
    await page.waitForSelector('[data-famlist-sched]');
    const csv = await download('[data-famlist-sched]');
    const text = csv.bytes.toString('utf8');
    ok(/Category,Family,Size,Count/.test(text) && /"Lighting fixtures","Lamp"/.test(text), 'Save family schedule: a CSV counted per category, family and size', text.split('\n').slice(0, 3).join(' | '));
    await page.keyboard.press('Escape');
  }

  // ============================================================================================ b / c: hosting
  if (want('b') || want('c')) {
    console.log('== b: hosting at placement');
    await fresh();
    await newBuilding('Hosting');
    await room(0, 0, 8000, 6000);
    await page.click('[data-mtool="floor"]');
    await page.selectOption('[data-model-flmode="floor"]', 'building');
    await planClick(4000, 3000); await settled();
    await page.keyboard.press('Escape');
    for (const [name, cat] of [['Lamp', 'lighting'], ['Outlet', 'electrical_fixture'], ['Desk', 'furniture']]) {
      await page.evaluate(() => window.bimcraftFamilies.api.openNew());
      await page.waitForSelector('[data-fam-newdlg][open]');
      await page.fill('[data-fam-newnm]', name);
      await page.selectOption('[data-fam-newkind]', cat);
      await page.click('[data-fam-newok]');
      await page.waitForSelector('[data-fam-editor][open]', { timeout: 30000 });
      await page.click('[data-fe-cancel]');
      await settled();
    }
    const key = async (n) => (await fams()).find((x) => x.name === n).key;
    const els = () => page.evaluate(() => window.bimcraftFamilies.state.elements.map((e) => ({ id: e.id, guid: e.guid, family: e.family, x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z), host: e.host && { kind: e.host.kind, mode: e.host.mode } })));
    const mode = () => page.textContent('[data-fam-pmodename]');
    // the desk: furniture stands on the level by default; face mode puts it on the floor top
    await page.evaluate((k) => window.bimcraftFamilies.api.startPlace(k), await key('Desk'));
    await page.waitForSelector('[data-mopts="family"]:not([hidden])');
    ok(/^Level$/.test(await mode()), 'a furniture family starts in Level mode');
    ok(/H changes how it is hosted/.test(await page.textContent('[data-model-hint]')), 'the hint names the H key');
    await page.click('[data-fam-pmode]');
    ok(/^Vertical face$/.test(await mode()), 'the mode button cycles: Level, then Vertical face');
    await page.keyboard.press('h');
    ok(/^Free$/.test(await mode()), 'the H key cycles on: Free');
    await page.keyboard.press('h');
    ok(/^Face under the pointer$/.test(await mode()), 'and round to Face under the pointer');
    const [px, py] = await at(3000, 2000);
    await page.mouse.move(px, py, { steps: 3 });
    ok(/floor/.test(await page.textContent('[data-fam-hostlabel]')), 'the label says what is under the pointer: the floor', await page.textContent('[data-fam-hostlabel]'));
    await page.mouse.click(px, py); await settled();
    const deskKey = await key('Desk'), lampKey = await key('Lamp');
    let list = await els(), desk = list.find((e) => e.family === deskKey);
    ok(desk && desk.host?.kind === 'floor' && desk.z >= 0 && desk.z < 400, 'the desk is on the top of the floor made under the building, and attached to it', JSON.stringify(desk));
    // the lamp: ceiling first
    await page.selectOption('[data-fam-pfam]', lampKey);
    const m2 = await mode();
    ok(/^Face under the pointer$/.test(m2), 'a Lighting family starts in Face mode (its category\'s default)', m2);
    await planClick(5000, 2500); await settled();
    list = await els();
    const lamp = list.find((e) => e.family === lampKey);
    ok(lamp && lamp.z >= 2900 && lamp.z <= 3100, 'the lamp goes up to the ceiling (about 3000 mm)', JSON.stringify(lamp));
    // the outlet on the wall: Vertical face near the north wall (y 6000)
    await page.selectOption('[data-fam-pfam]', await key('Outlet'));
    ok(/^Vertical face$/.test(await mode()), 'an Electrical fixtures family starts in Vertical face mode');
    const [wx, wy] = await at(4000, 5700);
    await page.mouse.move(wx, wy, { steps: 3 });
    ok(/wall face/.test(await page.textContent('[data-fam-hostlabel]')), 'near a wall the label says: wall face', await page.textContent('[data-fam-hostlabel]'));
    await page.mouse.click(wx, wy); await settled();
    list = await els();
    const outlet = list.find((e) => e.host?.kind === 'wall');
    ok(outlet && outlet.z === 400 && outlet.y > 5700, 'the outlet is on the wall face at its category height (400) and attached to the wall', JSON.stringify(outlet));
    await shot(page, 'b-01-placed');
    await page.keyboard.press('Escape');
    await page.click('[data-mtool="select"]');
    await pickKeys([outlet.id]);
    await page.waitForSelector('[data-mp-famhost]');
    ok(/Attached to its wall face/.test(await page.textContent('[data-mp-famhost]')), 'Properties say it is attached to its wall face');

    if (want('c')) {
      console.log('== c: a host that moves; Pick new host');
      const before = outlet.y;
      const moved = await page.evaluate(async () => {
        const m = await import('/assets/apps/bimcraft/dev/model-ops.js');
        const walls = window.bimcraftPlan.state.data.walls || [];
        const w = walls.find((x) => Math.abs(x.a[1] - 6000) < 1 && Math.abs(x.b[1] - 6000) < 1);
        if (!w) return 'no wall: ' + JSON.stringify(walls.map((x) => [x.a, x.b]));
        window.bimcraftRes.api.commit(m.changeWalls([w.guid], { a: [w.a[0], 6500], b: [w.b[0], 6500] }), { label: 'Move wall' });
        return 'ok';
      });
      await settled();
      ok(moved === 'ok', 'a wall moved 500 mm in the page', moved);
      list = await els();
      const o2 = list.find((e) => e.guid === outlet.guid);
      ok(o2 && Math.abs(o2.y - (before + 500)) < 2, 'the outlet followed the wall (y ' + before + ' to ' + (o2 && o2.y) + ')');
      await pickKeys([desk.id]);
      await page.waitForSelector('[data-mp-famrehost]');
      ok(/floor/.test(await page.textContent('[data-mp-famhost]')), 'the desk says it is attached to the floor');
      await page.click('[data-mp-famrehost]');
      await page.waitForSelector('[data-mopts="family"]:not([hidden])');
      ok(/Click the surface/.test(await page.textContent('[data-status]')), 'Pick new host asks for a click');
      await page.keyboard.press('h');   // face -> level -> vertical
      await page.keyboard.press('h');
      ok(/^Vertical face$/.test(await mode()), 'H picks the mode for the new host: Vertical face');
      const [vx, vy] = await at(4000, 6200);
      await page.mouse.move(vx, vy, { steps: 3 });
      await page.mouse.click(vx, vy); await settled();
      list = await els();
      const d2 = list.find((e) => e.guid === desk.guid);
      ok(d2 && d2.host?.kind === 'wall' && d2.y > 6000, 're-hosted: the desk is on the wall face now and attached to the wall', JSON.stringify(d2));
      await undo();
      list = await els();
      const d3 = list.find((e) => e.guid === desk.guid);
      ok(d3 && d3.host?.kind === 'floor', 'Undo puts it back on the floor');
    }
  }
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message || e));
  if (page) await shot(page, 'zz-failure').catch(() => {});
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down', 'bimcat']); } catch (e) { /* the session ends anyway */ }
}
const real = problems.filter((p) => !/favicon|ResizeObserver loop/.test(p));
ok(!real.length, 'no console errors', real.slice(0, 3).join(' | '));
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
