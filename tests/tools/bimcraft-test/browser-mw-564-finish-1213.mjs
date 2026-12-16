#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.564, the finish (2026-12-13): a property in a door tag formula, a formula that cannot be worked out listed once,
 * the room tag line in the drawing set's PDF and DXF, the Formula choice for all room tags, save / reopen, an inch project, and the file in the 0.13 build.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw564 --lab -- tools/bimcraft-test/browser-mw-564-finish-1213.mjs */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const SHOTS = path.join(process.cwd(), 'tmp/shots/mw564'); fs.mkdirSync(SHOTS, { recursive: true });
let ctx = null, page = null;
async function fresh(units, url = '/lab/bimcraft') {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1900, height: 1300 }, acceptDownloads: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((u) => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', u); } catch { /* none */ } }, units);
  page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push(url + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(url + ' pageerror: ' + e.message));
  await page.goto(BASE + url, { waitUntil: 'load' });
}
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(250));
const commit = (fn, arg) => page.evaluate(async ([src, arg]) => {
  const base = [...document.scripts].map((s) => s.src).find((u) => /bimcraft\.js/.test(u)).replace(/bimcraft\.js.*$/, '');
  const OPS = await import(base + 'model-ops.js'), OD = await import(base + 'model-openings.js'), IU = await import(base + 'ifc-util.js');
  const make = new Function('return (' + src + ')')();
  window.bimcraftComforts.api.commit(make({ OPS, OD, IU }, arg), { label: 'test', verb: 'changed' });
}, [fn.toString(), arg]).then(settled);
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(100); };
const roomTag = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))).map((s) => s.texts.map((t) => t.text)));
const pick = async (key) => { await page.evaluate((k) => window.bimcraftComforts.api.host.select([k]), key); await page.waitForTimeout(250); };
const openAnno = async () => {
  if (!(await page.isVisible('[data-pb-anno]'))) { await page.click('section.bc-sec:has([data-pb-anno]) [data-af="closed"]'); await page.waitForSelector('[data-pb-anno]', { state: 'visible' }); }
  await page.click('[data-pb-anno]');
  await page.waitForSelector('dialog[data-anno-dialog][open]');
};
const saveAnno = async () => { await page.click('[data-anno-ok]'); await settled(); await page.waitForFunction(() => !document.querySelector('dialog[data-anno-dialog][open]')); };
const doorFormula = async (expr) => { await openAnno(); await page.selectOption('[data-tag-second="door"]', '@formula'); await page.fill('[data-tag-formula="door"]', expr); const s = await page.textContent('[data-tag-formula-sample="door"]'); await saveAnno(); return s; };
/** The texts of the room's interior elevation (the door marks and their second lines). */
const elevTexts = async () => {
  const [kb, sp] = await page.evaluate(() => [window.bimcraftComforts.api.kb(), window.bimcraftPlan.state.data.derived.spaces[0]?.id]);
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
  await pick(kb + sp); await page.waitForSelector('[data-mp-intel]'); await page.click('[data-mp-intel]'); await page.waitForSelector('dialog[data-cf-ie][open]');
  const all = [];
  for (const b of [null, ...(await page.$$('dialog[data-cf-ie] [data-cf-ieside]'))]) { if (b) await b.click(); all.push(await page.$eval('[data-cf-iestage]', (x) => x.innerHTML)); }
  await page.click('[data-cf-ieclose]');
  return all.flatMap((svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]));
};
const listed = async () => { await page.waitForTimeout(900); return page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.tagformula' }).map((p) => String(p.message ?? p.text ?? JSON.stringify(p)))); };
/** Every readable string of a PDF: its streams inflated where they are deflated. */
const pdfText = (buf) => {
  let out = buf.toString('latin1');
  for (let i = 0; (i = buf.indexOf('stream', i)) >= 0; i += 6) {
    let a = i + 6; if (buf[a] === 13) a++; if (buf[a] === 10) a++;
    const b = buf.indexOf('endstream', a); if (b < 0) break;
    try { out += zlib.inflateSync(buf.subarray(a, b)).toString('latin1'); } catch { /* not deflated */ }
  }
  return out;
};
const openFile = async (file) => {
  await page.waitForSelector('[data-file]', { state: 'attached' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length === 4, null, { timeout: 90000 });
  await settled();
};
const file = path.join(os.tmpdir(), 'mw564-finish.ifc');
try {
  await fresh('mm');
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view);
  await settled();
  const box = ({ OPS }, p) => { const lv = window.bimcraftPlan.state.data.levels, P = [[0, 0], [p[0], 0], [p[0], p[1]], [0, p[1]]]; return OPS.drawWalls({ storey: lv[0].guid, segs: P.map((a, i) => ({ a, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: lv[1].guid }); };
  await commit(box, [6000, 4000]);
  const t = await page.evaluate(() => window.bimcraftPlan.state.data.walls[0].t);
  await page.click('[data-act="undo"]'); await settled();
  await commit(box, [6000 + t, 4000 + t]);   // inside faces 6000 × 4000: a room of 24 m²
  for (const offset of [600, 3000]) await commit(({ OPS, OD }, o) => { const wall = window.bimcraftPlan.state.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1).guid, l = OD.DOOR_TYPES, key = Array.isArray(l) ? (l[0].key || l[0]) : Object.keys(l)[0]; return OPS.placeOpening({ wall, typeKey: key, offset: o, width: 900, height: 2100, sill: 0 }); }, offset);
  await commit(({ OPS, IU }) => OPS.op((w) => { const list = IU.ids(w.api, w.mid, 'IFCDOOR'); for (const id of list) w.upsertPset(id, 'Pset_DoorCommon', [['FireRating', 'IFCTEXT', 'EI30'], ['Panels', 'IFCREAL', 2]]); return { id: list[0], ids: [] }; }), null);
  // 0. acceptance 2: a length added to an area is refused in the door dialog, with the schedule's reason
  await openAnno(); await page.selectOption('[data-tag-second="door"]', '@formula'); await page.fill('[data-tag-formula="door"]', 'width + width * height');
  const no = await page.textContent('[data-tag-formula-sample="door"]');
  await page.click('[data-anno-ok]'); await page.waitForTimeout(400);
  ok(/adds a length to an area/.test(no) && await page.isVisible('dialog[data-anno-dialog][open]'), 'door dialog refuses width + width * height, and stays open', no);
  await shot('09-refused');
  await page.click('dialog[data-anno-dialog] [data-anno-cancel]').catch(() => page.keyboard.press('Escape'));
  await page.waitForFunction(() => !document.querySelector('dialog[data-anno-dialog][open]'));
  // 1. a property in a door tag formula
  const sample = await doorFormula('width * height * Panels');
  ok(/properties/.test(sample), 'the dialog says the value comes from the element\'s properties', sample);
  let tx = await elevTexts();
  ok(tx.filter((s) => s === '3.78 m²').length === 2, 'door tag line width * height * Panels (a property): 3.78 m² on both doors', tx.filter((s) => /m²|^D\d/.test(s)));
  ok((await listed()).length === 0, 'nothing in the problems list for a formula that works');
  // 2. a formula that cannot be worked out: listed once, not once per door
  await doorFormula('FireRating * 2');
  tx = await elevTexts();
  let pr = await listed();
  ok(!tx.some((s) => /m²/.test(s)) && tx.includes('D1'), 'FireRating is text: the doors keep the mark only', tx.filter((s) => /D\d|m²/.test(s)));
  ok(pr.length === 1 && /FireRating \* 2/.test(pr[0]) && /not a number/i.test(pr[0]), 'listed once in the problems list for two doors, with the reason', pr);
  await page.evaluate(() => window.ccProblems.open()); await page.waitForTimeout(700); await shot('10-problems'); await page.evaluate(() => window.ccProblems.close());
  await doorFormula('width * height');
  tx = await elevTexts();
  ok(tx.filter((s) => s === '1.89 m²').length === 2 && (await listed()).length === 0, 'width * height: 1.89 m², and the problem is gone', await listed());
  // 3. the room tag, from the Tag Room bar
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.7; pv.render(); });
  await page.evaluate(() => document.querySelector('[data-mtool="tagroom"]').click()); await page.waitForTimeout(400);
  await page.selectOption('[data-sp-tlines]', '@formula'); await page.fill('[data-sp-tformula]', 'area / 1.5'); await page.waitForTimeout(200);
  await planClick(3000, 2000); await settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  let r = await roomTag();
  ok(r.length === 1 && r[0][2] === '16.00 m²', 'a room of 24 m², room tag line area / 1.5: 16.00 m²', r);
  await shot('11-room-tag');
  // 4. the drawing set: PDF and DXF
  const pdfB64 = await page.evaluate(async () => { const [f] = await window.bimcraftExport.run('pdf', { paper: 'iso-a1' }); if (!f) return ''; const b = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  const pdf = pdfText(Buffer.from(pdfB64, 'base64'));
  ok(pdf.startsWith('%PDF') && /16\.00 m/.test(pdf), 'the room tag line 16.00 m² is in the PDF of the sheets', pdf.length);
  ok(/1\.89 m/.test(pdf), 'the door tag line 1.89 m² is in the PDF of the sheets');
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click()); await page.waitForSelector('[data-res-shcad]', { state: 'visible' });
  await shot('12-sheets');
  await page.click('[data-res-shcad]'); await page.waitForSelector('[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', await page.$$eval('[data-cad-format] option', (o) => o.map((x) => x.value).find((v) => /dxf/i.test(v))));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-cad-save]')]);
  const dxf = fs.readFileSync(await dl.path(), 'utf8');
  ok(/16\.00 m/.test(dxf), 'the room tag line is in the DXF', dl.suggestedFilename());
  ok(/1\.89 m/.test(dxf), 'the door tag line is in the DXF');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape');
  // 4b. the plan's own print
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  const got = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await page.click('[data-model-print]');
  if (await page.$('[data-ao-print-shown]')) await page.click('[data-ao-print-shown]').catch(() => {});
  const d2 = await got;
  ok(!!d2 && /16\.00 m/.test(pdfText(fs.readFileSync(await d2.path()))), 'the room tag line is in the plan\'s own PDF');
  // 5. the Formula choice for every room tag (tag style dialog), then back to each tag's own
  await openAnno();
  await page.selectOption('[data-tag-second="room"]', '@formula'); await page.fill('[data-tag-formula="room"]', 'perimeter + area');
  const bad = await page.textContent('[data-tag-formula-sample="room"]');
  await page.click('[data-anno-ok]'); await page.waitForTimeout(400);
  ok(/adds a length to an area/.test(bad) && await page.isVisible('dialog[data-anno-dialog][open]'), 'room tags, all at once: a length added to an area is refused', bad);
  await page.fill('[data-tag-formula="room"]', 'area / 2');
  ok(/12\.00 m²/.test(await page.textContent('[data-tag-formula-sample="room"]')), 'its sample reads 12.00 m² for a 24 m² room');
  await shot('13-style-room');
  await saveAnno();
  r = await roomTag();
  ok(r[0]?.[2] === '12.00 m²', 'every room tag follows: area / 2 → 12.00 m²', r);
  await openAnno(); await page.selectOption('[data-tag-second="room"]', ''); await saveAnno();
  r = await roomTag();
  ok(r[0]?.[2] === '16.00 m²', 'back to each tag\'s own: 16.00 m²', r);
  // 6. save, reopen
  const saved = await page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
  ok(/f:width \* height/.test(saved) && /f:area \/ 1\.5/.test(saved), 'both formulas are written in the file');
  fs.writeFileSync(file, saved);
  await fresh('mm');
  await openFile(file);
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(1500);
  r = await roomTag();
  tx = await elevTexts();
  ok(r[0]?.[2] === '16.00 m²' && tx.includes('1.89 m²'), 'reopened: room tag and door tag lines kept', [r, tx.filter((s) => /m²/.test(s))]);
  // 7. an inch project
  await fresh('ftin');
  await openFile(file);
  tx = await elevTexts();
  ok(tx.some((s) => /ft²$/.test(s)), 'in a feet and inches project the door tag line is in ft²', tx.filter((s) => /ft|D\d/.test(s)));
  // 8. the 0.13 build
  const before = problems.length;
  await fresh('mm', '/use/bimcraft/0.13');
  await openFile(file);
  ok(await page.evaluate(() => [...document.scripts].some((s) => /bimcraft\/0\.13\//.test(s.src))), 'the 0.13 build is the one that ran', await page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => /bimcraft\.js/.test(s))));
  await openAnno();
  const old = await page.evaluate(() => [document.querySelector('[data-tag-second="door"]')?.value, document.querySelector('[data-tag-shape="door"]')?.value]);
  ok(old[0] === '' && problems.length === before, '0.13 opens the file: the door second line is empty, no error', [old, problems.slice(before)]);
  await shot('14-v013');
} catch (e) { ok(false, 'script error: ' + e.message.split('\n').slice(0, 3).join(' ')); await shot('99-error').catch(() => {}); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
console.log(`\n${pass} ok, ${fail} failed`);
fs.rmSync(file, { force: true });
await browser.close();
process.exit(fail ? 1 : 0);
