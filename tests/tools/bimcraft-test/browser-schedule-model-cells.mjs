/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-schedule-model-cells.mjs — materials and sizes typed in the Schedules window, and the furniture schedule (MW.860), in the
 * real /lab page on the sample house. Runs on the workstation or here:
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw860 --lab --timeout 900 -- tools/bimcraft-test/browser-schedule-model-cells.mjs
 * Screenshots go to tmp/mw860-shots/.
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

fs.mkdirSync('tmp/mw860-shots', { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? ' ' + JSON.stringify(d) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
// English whatever the shared test account was last left in: the language cookie wins over the account's and over ?lang=
await ctx.addCookies([{ name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/', secure: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
const shot = (n) => page.screenshot({ path: 'tmp/mw860-shots/' + n + '.png' }).catch(() => {});
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 120000 });
const settled = async () => { await page.waitForTimeout(300); await quiet(); await page.waitForTimeout(500); await quiet(); };
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(600); await settled(); };

try {
  await page.goto(BASE + '/lab/bimcraft?lang=en&workspace=standard', { waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(5000);
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(5000);
  await page.locator('[data-sample-open]').first().click();
  await page.waitForTimeout(8000);   // the sample opens with Draw off
  await page.evaluate(() => { if (!window.bimcraftPlan?.state?.on) document.querySelector('[data-model-toggle]')?.click(); });
  await page.waitForFunction(() => (window.bimcraftPlan?.state?.data?.openings || []).length > 0, null, { timeout: 90000 });
  await settled();
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
  await page.waitForTimeout(500);
  const pick = async (kind) => { await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(600); };
  const grid = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent),
    rows: [...document.querySelectorAll('[data-msched] tbody tr[data-msched-row]')].map((tr) => [...tr.children].map((td) => ({ text: td.textContent, cell: td.dataset.cell || '', edit: td.dataset.edit || '', why: td.dataset.why || '', several: td.dataset.several || '', title: td.getAttribute('data-bs-original-title') || td.getAttribute('title') || '' }))) }));
  const data = () => page.evaluate(() => { const S = window.bimcraftPlan.state; return { openings: S.data.openings.map((o) => ({ id: o.id, guid: o.guid, kind: o.kind, w: o.width, mark: o.mark })), walls: S.data.walls.map((w) => ({ id: w.id, guid: w.guid, t: w.t, typeKey: w.typeKey })) }; });
  const cellAt = (cell) => `[data-msched] td[data-cell="${cell}"]`;
  // Double-click is how a person starts. If it opens nothing, say what was under the pointer, then try F2 so the rest is still seen.
  const typeIn = async (cell, value) => {
    const where = () => page.evaluate((sel) => { const td = document.querySelector(sel); if (!td) return { gone: true }; const r = td.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { x: Math.round(r.x), y: Math.round(r.y), edit: td.dataset.edit || '', why: td.dataset.why || '', hit: (hit?.tagName || '') + ' ' + (hit?.textContent || '').slice(0, 30) }; }, cellAt(cell));
    await page.locator(cellAt(cell)).scrollIntoViewIfNeeded();
    const was = await where();
    await page.dblclick(cellAt(cell));
    const opened = await page.waitForSelector('[data-cell-input]', { timeout: 8000 }).then(() => true, () => false);
    ok(opened, 'double-click opens the typing box', opened ? undefined : { before: was, after: await where() });
    if (!opened) { await page.focus(cellAt(cell)); await page.keyboard.press('F2'); await page.waitForSelector('[data-cell-input]', { timeout: 8000 }); }
    await page.fill('[data-cell-input]', value); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  };
  /** Find, Table of one class: { headings, rows } as shown. */
  const findTable = async (cls, cols) => {
    await page.evaluate((c) => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: c }], 'all'), cls);
    await page.waitForTimeout(800);
    await page.click('button[data-find-table]');
    await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
    await page.click('[data-ftb-cols]');
    for (const c of cols) { await page.fill('[data-ftb-colsearch]', c.split('.').pop()); await page.check(`[data-ftb-col="${c}"]`).catch(() => {}); }
    await page.click('[data-ftb-cols]');
    const out = await page.evaluate(() => ({ head: [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.textContent.trim()), rows: [...document.querySelectorAll('tr[data-ftb-row]')].map((tr) => ({ guid: tr.dataset.ftbRow, cells: [...tr.querySelectorAll('td')].map((td) => td.textContent) })) }));
    await shot('find-table-' + cls);
    await page.evaluate(() => { document.querySelector('[data-ftb-close]')?.click(); });
    await page.waitForTimeout(400);
    return out;
  };

  const section = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e)); await shot('stopped-' + name[0]); await page.keyboard.press('Escape').catch(() => {}); await page.evaluate(() => { for (const d of document.querySelectorAll('[data-sched-ask][open], [data-sh-dialog][open]')) d.close(); }).catch(() => {}); } };
  await section('1. a door width typed in the door schedule', async () => {
  const D0 = await data();
  ok(D0.openings.filter((o) => o.kind === 'door').length >= 2 && D0.openings.some((o) => o.kind === 'window'), 'the sample has doors and windows', D0.openings.length);
  await pick('doors');
  let G = await grid();
  const wi = G.head.findIndex((h) => /^Width/.test(h)), mi = G.head.indexOf('Material');
  ok(wi >= 0 && mi >= 0, 'the door schedule has Width and Material', G.head);
  if (wi < 0 || mi < 0 || !G.rows.length) throw new Error('no ' + (wi < 0 ? 'Width' : mi < 0 ? 'Material' : 'row') + ' column in the door schedule: ' + JSON.stringify(G.head));
  const target = G.rows[0][wi].cell;
  const doorId = Number(target.split('|')[0]);
  const old = D0.openings.find((o) => o.id === doorId).w;
  const next = old === 1000 ? 950 : 1000;
  await shot('1-doors-before');
  await typeIn(target, String(next)); await settled();
  const D1 = await data();
  ok(D1.openings.find((o) => o.id === doorId).w === next, `the door is ${next} wide in the model (was ${old})`, D1.openings.find((o) => o.id === doorId));
  G = await grid();
  ok(G.rows.some((r) => r[wi].cell === target && Number(r[wi].text) === next), 'the schedule shows it', G.rows.map((r) => r[wi].text));
  await shot('1-doors-after');
  const guid = D1.openings.find((o) => o.id === doorId).guid;
  let T = await findTable('IfcDoor', ['Size.Width', 'Material']);
  const fw = T.head.findIndex((h) => /width/i.test(h));
  const fr = T.rows.find((r) => r.guid === guid);
  ok(!!fr && fw >= 0 && Number(fr.cells[fw].replace(/[^0-9.]/g, '')) === next, 'Find, Table shows the same width', { head: T.head, row: fr });
  await undo();
  ok((await data()).openings.find((o) => o.id === doorId).w === old, 'one Undo puts the width back');

  });
  await section('2. a material typed in the wall schedule', async () => {
  await pick('walls');
  let G = await grid();
  const wm = G.head.indexOf('Material');
  ok(wm >= 0, 'the wall schedule has Material', G.head);
  if (wm < 0) throw new Error('no Material column in the wall schedule: ' + JSON.stringify(G.head));
  console.log('  walls: ' + JSON.stringify(G.rows.map((r) => [r[0].text, r[2].text, r[wm].text, r[wm].why || r[wm].edit, r[wm].several])));
  let row = G.rows.find((r) => r[wm].edit === 'model' && Number(r[wm].several) > 1);
  if (!row) {
    await page.evaluate(async () => {
      const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api, S = window.bimcraftPlan.state;
      const C = [[30000, 0], [34000, 0], [34000, 3000], [30000, 3000]];
      A.commit(O.drawWalls({ storey: S.data.levels[0].guid, typeKey: 'concrete-200', height: 2700, segs: C.map((p, i) => ({ a: p, b: C[(i + 1) % 4] })) }), { label: 'concrete walls' });
    });
    await settled();
    await pick('walls');
    G = await grid();
    row = G.rows.find((r) => r[wm].edit === 'model' && Number(r[wm].several) > 1);
    console.log('  (four concrete walls drawn beside the house)');
  }
  ok(!!row, 'a wall type of one material has a typeable Material cell', G.rows.map((r) => [r[0].text, r[wm].why]));
  const n = Number(row[wm].several), cell = row[wm].cell, ids = cell.split('|')[0].split(',').map(Number), was = row[wm].text;
  ok(row[wm].title.includes(String(n)), 'the cell says on hover how many elements it changes', row[wm].title);
  await typeIn(cell, 'Rammed earth');
  await page.waitForSelector('[data-sched-ask]', { timeout: 8000 });
  const asked = await page.locator('[data-sched-ask]').innerText();
  ok(asked.includes(String(n)), 'it says the number first', asked);
  await shot('2-walls-ask');
  await page.click('[data-sched-ask-type]'); await settled();
  G = await grid();
  ok(G.rows.some((r) => r[wm].text === 'Rammed earth' && r[0].text && r[2].text === String(n)), 'the wall schedule shows the material on that line', G.rows.map((r) => [r[0].text, r[2].text, r[wm].text]));
  const walls = (await data()).walls.filter((w) => ids.includes(w.id));
  const T = await findTable('IfcWall', ['Material']);
  const fm = T.head.indexOf('Material');
  ok(walls.length === n && walls.every((w) => T.rows.find((r) => r.guid === w.guid)?.cells[fm] === 'Rammed earth'), `Find, Table: all ${n} walls are Rammed earth`, { head: T.head, got: walls.map((w) => T.rows.find((r) => r.guid === w.guid)?.cells[fm]) });
  await shot('2-walls-after');
  await undo(); await pick('walls');
  G = await grid();
  ok(!G.rows.some((r) => r[wm].text === 'Rammed earth') && G.rows.some((r) => r[wm].text === was), 'one Undo puts the material back', G.rows.map((r) => r[wm].text));

  });
  await section('3. a gray cell', async () => {
  await pick('walls');
  const G = await grid();
  const gray = G.rows.flatMap((r) => r).find((c) => c.why === 'layers' || c.why === 'layertype');
  ok(!!gray && /layer/i.test(gray.title), 'a layered wall has a gray Material cell that says why', gray);
  await page.dblclick(cellAt(gray.cell)); await page.waitForTimeout(500);
  ok(await page.locator('[data-cell-input]').count() === 0, 'it cannot be typed in');
  await page.hover(cellAt(gray.cell)); await page.waitForTimeout(1200);
  // the shell's tooltip engine shows the words in a bubble or keeps them in data-bs-title: read whichever is there
  const tip = await page.evaluate((sel) => document.querySelector('.tooltip, .cc-tip')?.textContent || document.querySelector(sel)?.getAttribute('data-bs-title') || document.querySelector(sel)?.getAttribute('title') || '', cellAt(gray.cell));
  ok(/layer/i.test(tip), 'the reason shows on hover', tip);
  await shot('3-gray');

  });
  await section('4. the furniture schedule', async () => {
  await page.evaluate(async () => {
    const F = await import('/assets/apps/bimcraft/dev/family-ops.js'), A = window.bimcraftRes.api, S = window.bimcraftPlan.state;
    const storey = S.data.levels[0].guid;
    A.commit(F.placeFamilies([{ storey, family: 'fam-desk', x: 1500, y: 1500 }, { storey, family: 'fam-desk', x: 3200, y: 1500 }, { storey, family: 'fam-chair', x: 2000, y: 2600 }]), { label: 'two desks and a chair' });
  });
  await settled();
  await pick('furniture');
  let G = await grid();
  const col = (name) => G.head.findIndex((h) => h.startsWith(name));
  ok(['Name', 'Type', 'Level', 'Width', 'Depth', 'Height', 'Material', 'Count'].every((h) => col(h) >= 0), 'furniture: name, type, level, width, depth, height, material, count', G.head);
  console.log('  furniture: ' + JSON.stringify(G.rows.map((r) => r.map((c) => c.text))));
  const desks = G.rows.find((r) => r[col('Count')].text === '2');
  ok(!!desks && G.rows.length >= 2, 'the two desks are one line with a count of 2; the chair another', G.rows.length);
  await shot('4-furniture');
  const sheetText = async () => {
    await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click());
    await page.waitForSelector('[data-sh-dialog][open]');
    console.log('  sheet sources: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-sh-add]')].map((b) => b.dataset.shAdd + ' | ' + b.closest('li')?.textContent.slice(0, 40)))));
    await page.click('[data-sh-src] li:has-text("urniture") [data-sh-add]'); await page.waitForTimeout(1200);   // the Furniture schedule in the list of what a sheet can take
    const text = await page.evaluate(() => [...document.querySelectorAll('[data-sh-stage] svg text')].map((x) => x.textContent));
    await shot('4-sheet');
    await page.click('[data-sh-save]'); await page.waitForTimeout(1200);   // the sheet is kept, so it can be opened again after the edit
    await page.evaluate(() => document.querySelector('[data-sh-dialog][open]')?.close()); await page.waitForTimeout(500);
    return text;
  };
  const before = await sheetText();
  const oldW = desks[col('Width')].text;
  ok(before.includes(oldW), 'the furniture schedule goes on a sheet', before.slice(0, 30));
  await pick('furniture');
  await typeIn(desks[col('Width')].cell, '1550');
  await page.waitForSelector('[data-sched-ask]', { timeout: 8000 });
  ok((await page.locator('[data-sched-ask]').innerText()).includes('2'), 'the two desks are said before they change');
  await page.click('[data-sched-ask-type]'); await settled();
  G = await grid();
  ok(G.rows.some((r) => r[col('Width')].text === '1550' && r[col('Count')].text === '2'), 'both desks are 1550 wide', G.rows.map((r) => r.map((c) => c.text)));
  const sheetsNow = await page.evaluate(() => [...document.querySelectorAll('[data-pb-sheet]')].length);
  await page.evaluate(() => { const r = document.querySelector('[data-pb-sheet]'); (r?.matches('button, a') ? r : r?.querySelector('button, a') || r)?.click(); });
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => [...document.querySelectorAll('[data-sh-stage] svg text')].map((x) => x.textContent));
  ok(sheetsNow >= 1 && after.includes('1550') && !after.includes(oldW), 'the cells on the sheet follow the edit', after.slice(0, 40));
  await shot('4-sheet-after');
  await page.evaluate(() => document.querySelector('[data-sh-dialog][open]')?.close()); await page.waitForTimeout(500);
  await pick('furniture');
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await page.click('[data-msched-csv]');
  const file = await dl, p = 'tmp/mw860-shots/furniture.csv';
  await file.saveAs(p);
  const csv = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  ok(/furniture\.csv$/i.test(file.suggestedFilename()) && csv[0].startsWith('Name,Type,Level,Width') && csv.some((l) => /1550/.test(l)), 'Download CSV exports the furniture schedule', [file.suggestedFilename(), csv.slice(0, 3)]);
  await undo(); await pick('furniture');
  G = await grid();
  ok(G.rows.some((r) => r[col('Width')].text === oldW && r[col('Count')].text === '2'), 'Undo puts the desks back');
  });
  ok(!problems.length, 'no page errors', problems.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  await shot('stopped');
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
