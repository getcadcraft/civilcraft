/* SPDX-License-Identifier: Apache-2.0 */
// FX.878 repro: time "Will it fit?" on the loft sample in the real lab page and dump the room, pieces, doors and windows as a fixture.
//   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/repro-fit-1207.mjs [--dump <file>]
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const di = process.argv.indexOf('--dump'), DUMP = di > 0 ? process.argv[di + 1] : null;
const L = await openLab({ tag: 'bimfit1207', units: 'mm', viewport: { width: 1600, height: 1000 } });
const { page } = L;
try {
  await page.evaluate(() => localStorage.setItem('cc-autofocus', 'off'));
  const t0 = Date.now();
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/showcase/bimcraft-loft-apartment.ifc'));
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  console.log('walls', await page.evaluate(() => window.bimcraftPlan.state.data.walls.length), 'levels', await page.evaluate(() => window.bimcraftPlan.state.data.levels.length));
  await L.settled();
  console.log('open', Date.now() - t0, 'ms');
  const info = await page.evaluate(async () => {
    const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor();
    const out = [];
    const levels = window.bimcraftPicture.ext.S.data.levels;
    for (const l of levels) { const rooms = FM.levelRooms(ed, l.guid); out.push({ guid: l.guid, name: l.name, rooms: rooms.map((r) => ({ i: r.index, area: r.area, n: r.poly.length })) }); }
    return out;
  });
  console.log(JSON.stringify(info));
  const lvl = info.find((l) => l.rooms.length);
  const res = await page.evaluate(async (lvl) => {
    const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), FC = await import('/assets/apps/bimcraft/dev/fit-check.js'), ed = window.bimcraftFitCheck.editor();
    const time = (f) => { const a = performance.now(); const r = f(); return [r, Math.round(performance.now() - a)]; };
    const [chk, ms1] = time(() => FM.fitCheckRoom(ed, { storey: lvl.guid, room: 0, walk: 800, clearances: {} }));
    const runs = [];
    let ans;
    for (let k = 0; k < 3; k++) { const [a, ms] = time(() => FM.fitWhatIf(ed, { storey: lvl.guid, room: 0, walk: 800, clearances: {}, w: 2000, d: 600, h: 2200, family: 'fam-wardrobe' })); ans = a; runs.push(ms); }
    const { rows, ok, place, miss, tried, passesDoor } = ans;
    return { check: { ms: ms1, rows: chk.rows.length, bad: chk.rows.filter((r) => !r.ok).length }, wif: { runs, ok, place, miss, tried, rows: rows.length, passesDoor },
      fixture: { room: { poly: chk.poly, holes: [] }, pieces: chk.pieces, doors: chk.doors, windows: chk.windows } };
  }, lvl);
  console.log(JSON.stringify({ check: res.check, wif: res.wif }, null, 1).slice(0, 2500));
  console.log('pieces', res.fixture.pieces.length, 'doors', res.fixture.doors.length, 'windows', res.fixture.windows.length, 'poly', res.fixture.room.poly.length);
  if (DUMP) fs.writeFileSync(DUMP, JSON.stringify(res.fixture));
} finally { await L.close(); }
