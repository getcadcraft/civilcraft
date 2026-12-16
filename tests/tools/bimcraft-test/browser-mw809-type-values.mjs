#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.809: values a door or wall type works out (Properties › Type values), read by a schedule column and a
 * door tag line; refusals in words, one Undo a change, save / reopen, type pack save and open.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw809 --lab -- tools/bimcraft-test/browser-mw809-type-values.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const SHOTS = path.join(process.cwd(), 'tmp/shots/mw809'); fs.mkdirSync(SHOTS, { recursive: true });
const file = path.join(SHOTS, 'model.ifc'), packFile = path.join(SHOTS, 'values.cctypes.json');
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1900, height: 1300 }, acceptDownloads: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* none */ } });
  page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
}
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(250));
const commit = (fn, arg) => page.evaluate(async ([src, arg]) => {
  const base = [...document.scripts].map((s) => s.src).find((u) => /bimcraft\.js/.test(u)).replace(/bimcraft\.js.*$/, '');
  const OPS = await import(base + 'model-ops.js'), OD = await import(base + 'model-openings.js');
  const make = new Function('return (' + src + ')')();
  window.bimcraftComforts.api.commit(make({ OPS, OD }, arg), { label: 'test', verb: 'changed' });
}, [fn.toString(), arg]).then(settled);
const pick = async (key) => { await page.evaluate((k) => window.bimcraftComforts.api.host.select([k]), key); await page.waitForTimeout(350); };
const openAnno = async () => {
  if (!(await page.isVisible('[data-pb-anno]'))) { await page.click('section.bc-sec:has([data-pb-anno]) [data-af="closed"]'); await page.waitForSelector('[data-pb-anno]', { state: 'visible' }); }
  await page.click('[data-pb-anno]');
  await page.waitForSelector('dialog[data-anno-dialog][open]');
};
const doorFormula = async (expr) => {
  await openAnno(); await page.selectOption('[data-tag-second="door"]', '@formula'); await page.fill('[data-tag-formula="door"]', expr);
  const s = await page.textContent('[data-tag-formula-sample="door"]');
  await page.click('[data-anno-ok]'); await settled(); await page.waitForFunction(() => !document.querySelector('dialog[data-anno-dialog][open]'));
  return s;
};
/** The texts of the room's interior elevation (the door marks and their second lines). */
const elevTexts = async () => {
  const [kb, sp] = await page.evaluate(() => [window.bimcraftComforts.api.kb(), window.bimcraftPlan.state.data.derived.spaces[0]?.id]);
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
  await pick(kb + sp); await page.waitForSelector('[data-mp-intel]'); await page.click('[data-mp-intel]'); await page.waitForSelector('dialog[data-cf-ie][open]');
  const all = [];
  for (const b of [null, ...(await page.$$('dialog[data-cf-ie] [data-cf-ieside]'))]) { if (b) await b.click(); all.push(await page.$eval('[data-cf-iestage]', (x) => x.innerHTML)); }
  await shot('elevation');
  await page.click('[data-cf-ieclose]');
  return all.flatMap((svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]));
};
const newProject = async () => {
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view);
  await settled();
};
const openFile = async (f) => {
  await page.waitForSelector('[data-file]', { state: 'attached' });
  await page.setInputFiles('[data-file]', f);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length === 4, null, { timeout: 90000 });
  await settled();
};
const select = async (what, i) => {
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
  const k = await page.evaluate(([what, i]) => window.bimcraftComforts.api.kb() + window.bimcraftPlan.state.data[what][i].id, [what, i]);
  await pick(k);
};
const tvResult = (name) => page.textContent('[data-tv-result="' + name + '"]');
const addValue = async (name, expr) => { await page.fill('[data-tv-name]', name); await page.fill('[data-tv-expr]', expr); await page.click('[data-tv-add]'); await page.waitForTimeout(300); await settled(); };
const refused = async (name, expr) => { await addValue(name, expr); return (await page.isVisible('[data-tv-error]')) ? page.textContent('[data-tv-error]') : ''; };
const openSchedules = async () => {
  if (!(await page.isVisible('[data-msched-kind]'))) await page.click('[data-msched-sec] > h2', { position: { x: 20, y: 10 } });
  await page.selectOption('[data-msched-kind]', 'doors'); await page.waitForTimeout(400);
};
const column = async (name) => page.evaluate((name) => { const tb = document.querySelector('[data-msched] table'); if (!tb) return null; const h = [...tb.querySelectorAll('thead th')].map((x) => x.textContent); const j = h.indexOf(name); return j < 0 ? null : [...tb.querySelectorAll('tbody tr')].map((r) => r.children[j]?.textContent); }, name);
try {
  await fresh();
  await newProject();
  await commit(({ OPS }) => { const lv = window.bimcraftPlan.state.data.levels, P = [[0, 0], [8000, 0], [8000, 4000], [0, 4000]]; return OPS.drawWalls({ storey: lv[0].guid, segs: P.map((a, i) => ({ a, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: lv[1].guid }); });
  for (const d of [{ offset: 600, width: 900, height: 2100 }, { offset: 3000, width: 1000, height: 2400 }]) await commit(({ OPS, OD }, o) => { const wall = window.bimcraftPlan.state.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1).guid; return OPS.placeOpening({ wall, typeKey: OD.DOOR_TYPES[0].key, sill: 0, ...o }); }, d);
  // 1. a value on the door type
  await select('openings', 0);
  await page.waitForSelector('[data-tv="door"]');
  await addValue('clear area', 'width * height');
  await page.waitForSelector('[data-tv-result="clear area"]');
  const r0 = await tvResult('clear area'), note = await page.textContent('[data-tv-note]');
  ok(r0 === '1.89 m²' && /2 in this model/.test(note), 'door 900 x 2100: clear area 1.89 m², the note counts both doors', [r0, note]);
  await page.locator('[data-tv="door"]').scrollIntoViewIfNeeded(); await shot('01-panel');
  await select('openings', 1);
  const r1 = await tvResult('clear area');
  ok(r1 === '2.40 m²', 'door 1000 x 2400 works out its own: 2.40 m²', r1);
  // 3. refusals
  const e1 = await refused('bad', 'width *'), e2 = await refused('bad', 'width + width * height'), e3 = await refused('clear area', '[clear area] * 2');
  ok(/cannot be read/.test(e1), 'a bad formula is refused in words', e1);
  ok(/adds a length to an area/.test(e2), 'a unit mismatch is refused in words', e2);
  ok(/never itself/.test(e3), 'a self-reference is refused in words', e3);
  await shot('02-refused');
  ok((await page.$$('[data-tv-result]')).length === 1 && (await tvResult('clear area')) === '2.40 m²', 'nothing was changed by the refusals');
  // one Undo a change
  await addValue('clear area', 'width * height / 2');
  const half = await tvResult('clear area');
  await page.click('[data-act="undo"]'); await settled(); await select('openings', 1);
  const back = await tvResult('clear area');
  ok(half === '1.20 m²' && back === '2.40 m²', 'one Undo takes back one change', [half, back]);
  // a wall type keeps one too
  await select('walls', 0);
  await page.waitForSelector('[data-tv="wall"]');
  await addValue('face area', 'length * height');
  const wf = await tvResult('face area');
  ok(/m²$/.test(wf), 'a wall type value works out for the wall', wf);
  await shot('03-wall');
  // 1b. the schedule column picked by name
  await page.evaluate(() => window.bimcraftComforts.api.host.select([])); await page.waitForTimeout(300);
  await openSchedules();
  await page.fill('[data-sched-prop]', 'clear area'); await page.click('[data-sched-prop-add]'); await page.waitForTimeout(600);
  let col = await column('clear area');
  ok(col && col.join() === '1.89 m²,2.40 m²', 'door schedule column "clear area": each door its own result', col);
  await page.fill('[data-sched-name]', 'Door areas'); await page.click('[data-sched-save]'); await settled();
  await page.locator('[data-msched]').scrollIntoViewIfNeeded(); await shot('04-schedule');
  // 2. a door tag line uses the name
  await doorFormula('[clear area]');
  let tx = await elevTexts();
  ok(tx.includes('1.89 m²') && tx.includes('2.40 m²'), 'door tag lines read the value by name on the elevation', tx.filter((s) => /m²|^D\d/.test(s)));
  // 4. type pack: save the door values, open them in a new project
  const saved = await page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
  ok(/CadCraft_TypeValues/.test(saved), 'the values are in the IFC file');
  fs.writeFileSync(file, saved);
  await page.evaluate(() => document.querySelector('[data-typepack-open]').click()); await page.waitForSelector('dialog[data-tp][open]');
  const listedValues = await page.textContent('[data-tp-valuelist]');
  await shot('05-pack');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tp-save-json]')]);
  fs.copyFileSync(await dl.path(), packFile);
  const pack = JSON.parse(fs.readFileSync(packFile, 'utf8'));
  ok(/clear area/.test(listedValues) && pack.typeValues?.some((v) => v.kind === 'door' && v.values[0].expr === 'width * height'), 'the type pack holds the door type\'s value', pack.typeValues);
  await fresh();
  await newProject();
  await page.evaluate(() => document.querySelector('[data-typepack-open]').click()); await page.waitForSelector('dialog[data-tp][open]');
  await page.setInputFiles('[data-tp-file]', packFile); await page.waitForSelector('[data-tp-found-values]');
  await page.click('[data-tp-import]'); await page.waitForSelector('[data-tp-result]:not([hidden])');
  const did = await page.textContent('[data-tp-result]');
  await shot('06-import');
  await page.click('[data-tp-close]'); await settled();
  const has = () => page.evaluate(() => /clear area/.test(new TextDecoder().decode(window.bimcraftLive.editor.save())));
  const kept = await has();
  await page.click('[data-act="undo"]'); await settled();
  const still = await has();
  ok(/clear area/.test(did) && kept && !still, 'opening the pack adds the value, one Undo takes it away', [did, kept, still]);
  // 4b. save, reopen
  await fresh();
  await openFile(file);
  await select('openings', 0);
  const again = await tvResult('clear area');
  await openSchedules();
  await page.selectOption('[data-msched-kind]', await page.$eval('[data-msched-kind] option[data-sched-setup]', (o) => o.value)); await page.waitForTimeout(600);
  col = await column('clear area');
  tx = await elevTexts();
  ok(again === '1.89 m²' && col?.join() === '1.89 m²,2.40 m²' && tx.includes('2.40 m²'), 'reopened: the value, the saved schedule and the tag line are there', [again, col, tx.filter((s) => /m²/.test(s))]);
  await shot('07-reopened');
} catch (e) { ok(false, 'script error: ' + e.message.split('\n').slice(0, 3).join(' ')); await shot('99-error').catch(() => {}); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
console.log(`\n${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
