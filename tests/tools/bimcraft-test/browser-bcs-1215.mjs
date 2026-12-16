#!/usr/bin/env node
// lane: browser
// time-limit: 290
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bcs-1215.mjs: FX.1293 (bc-sheet-schedules) on the real /lab/bimcraft page. Four walls, a door and two windows, Sheets (made from the model),
 * A-401 Schedules at Letter, Tabloid, ARCH D and A3 (A1 with --all): no two texts of the sheet's tables overlap, and the tables fill the room.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bcs-1215.mjs [--tag before|after] [--all]     (as root)
 */
import fs from 'node:fs';
import { openLab } from '../shell-test/lab-page.mjs';

const OUT = '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1215-bcs/';
fs.mkdirSync(OUT, { recursive: true });
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const TAG = arg('tag', 'after');
const OLD = process.argv.includes('--old');   // serve the sheets module as it was before the fix (a copy kept at --oldfile), to take the 'before' pictures
const OLD_FILE = arg('oldfile', '');
const PAPERS = process.argv.includes('--all') ? ['letter', 'tabloid', 'archd', 'a3', 'a1'] : ['letter', 'tabloid', 'archd', 'a3'];
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) + ')' : '')); } };
const t0 = Date.now();
const lab = await openLab('bcs');
try {
  const { page } = await lab.page('bimcraft', { onPage: OLD ? (pg) => pg.route(/\/bimcraft\/dev\/res-sheets\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(OLD_FILE, 'utf8') })) : null, layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'bimcraft.model.units': 'ftin', 'cc-autofocus': 'off' }, prepare: true });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const settled = async () => { await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }); await page.waitForTimeout(400); };
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Small house'); await page.fill('[data-new-levels]', '1'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 90000 }); await settled();
  await page.evaluate(async () => { const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level);
    window.bimcraftRes.api.commit(O.drawWalls({ storey: lv.guid, typeKey: 'ext-2x6', segs: [[[0, 0], [8000, 0]], [[8000, 0], [8000, 5000]], [[8000, 5000], [0, 5000]], [[0, 5000], [0, 0]]].map(([a, b]) => ({ a, b })), height: 3000 }), { label: 'Walls', verb: 'Drew' }); });
  await settled();
  const walls = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
  ok(walls.length === 4, 'four walls', walls.length);
  const south = walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1), north = walls.find((w) => Math.abs(w.a[1] - 5000) < 1 && Math.abs(w.b[1] - 5000) < 1);
  for (const spec of [{ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }, { wall: south.guid, typeKey: 'win-single-hung', offset: 4000 }, { wall: north.guid, typeKey: 'win-single-hung', offset: 3000 }]) {
    await page.evaluate(async (s) => { const O = await import('/assets/apps/bimcraft/dev/model-ops.js'); window.bimcraftRes.api.commit(O.placeOpening(s), { label: 'Opening', verb: 'Placed' }); }, spec);
    await settled();
  }
  const ops = await page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => o.kind + ':' + (o.typeName || o.typeKey)));
  ok(ops.length === 3, 'a door and two windows', ops);
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-shview]');
  for (const paper of PAPERS) {
    console.log('-- ' + paper);
    await page.evaluate((p) => { const s = document.querySelector('[data-res-shpaper]'); s.value = p; s.dispatchEvent(new Event('change', { bubbles: true })); }, paper);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-res-shlist] button')].some((b) => b.textContent.startsWith('A-401')), null, { timeout: 90000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => [...document.querySelectorAll('[data-res-shlist] button')].find((b) => b.textContent.startsWith('A-401')).click());
    await page.waitForTimeout(400);
    // every text of the sheet inside the table region (above the title strip), measured as drawn
    const res = await page.evaluate(() => {
      const svg = document.querySelector('[data-res-shview] svg'), vb = svg.viewBox.baseVal;
      const ts = [...svg.querySelectorAll('text')].map((t) => { const b = t.getBBox(); return { s: t.textContent, x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height }; });
      const strip = vb.height - 10 - 18, tbl = ts.filter((t) => t.y1 < strip && t.y0 > 10);   // above the title strip
      const hits = [];
      for (let i = 0; i < tbl.length; i++) for (let j = i + 1; j < tbl.length; j++) { const a = tbl[i], b = tbl[j]; const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ox > 0.3 && oy > 0.5) hits.push(a.s + ' / ' + b.s); }
      const xs = tbl.flatMap((t) => [t.x0, t.x1]), ys = tbl.flatMap((t) => [t.y0, t.y1]);
      return { w: vb.width, h: vb.height, n: tbl.length, hits: hits.slice(0, 8), nhits: hits.length, spanX: Math.max(...xs) - Math.min(...xs), spanY: Math.max(...ys) - Math.min(...ys) };
    });
    console.log('        ' + JSON.stringify(res));
    ok(res.n > 20 && res.nhits === 0, paper + ': no text of A-401 runs over another', res.hits);
    ok(res.spanX > res.w * 0.5 || TAG === 'before', paper + ': the tables use the width of the sheet (' + res.spanX.toFixed(0) + ' of ' + res.w.toFixed(0) + ' mm)');
    ok(res.spanY > res.h * 0.25 || TAG === 'before', paper + ': the tables use some of the height (' + res.spanY.toFixed(0) + ' of ' + res.h.toFixed(0) + ' mm)');
    await page.locator('[data-res-shview]').screenshot({ path: OUT + TAG + '-A401-' + paper + '.png' });
  }
  ok(errs.length === 0, 'no page errors', errs);
} finally { await lab.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed  (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)');
process.exit(fail ? 1 : 0);
